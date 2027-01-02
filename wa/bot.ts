import { chmodSync, mkdirSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import makeWASocket, {
  Browsers,
  DisconnectReason,
  getContentType,
  normalizeMessageContent,
  useSqliteAuthState as openSqliteAuthState,
  type WAMessage,
  type WASocket,
} from "baileys";
import pino from "pino";
import {
  ACK_TEXT,
  HELP_TEXT,
  buildImageMasterCaption,
  buildImagePreviewCaption,
  buildMasterCaption,
  buildPreviewCaption,
  extensionForVideo,
  formatDuration,
  isAllowedSender,
  isDirectChatJid,
  isVideoLike,
  normalizeWhatsAppPhone,
  parseRecipientCommand,
  phoneCandidatesFromJids,
  phoneToJid,
  senderNumber,
} from "../lib/whatsapp";
import {
  applyWhatsAppBranding,
  type BrandingResult,
} from "./branding";
import { config } from "./config";
import { UserFacingError, errorMessage } from "./errors";
import { deliverJobToGroup } from "./group-delivery";
import { getHermesGroupHealth } from "./hermes-bridge";
import { JobStore, type JobRecord } from "./job-store";
import { finalizeJobMedia, sweepMediaRetention } from "./media-retention";
import {
  PAIRING_READY_TIMEOUT_MS,
  PairingRequestGate,
} from "./pairing";
import { startPanel, type PanelHandle } from "./panel";
import { checkFfmpeg, probeVideo, processVideo } from "./processor";
import { processImage } from "./image-processor";
import { RecipientStore } from "./recipient-store";
import type { BotState } from "./state";

// Keep the linked-device session, user media, and job database private to this OS user.
process.umask(0o077);

type NormalizedMessage = NonNullable<
  ReturnType<typeof normalizeMessageContent>
>;

type IncomingKind =
  | {
      kind: "video";
      mimeType: string;
      fileName: string | null;
      isDocument: boolean;
    }
  | { kind: "text" }
  | { kind: "media-help" }
  | { kind: "ignore" };

const logger = pino({ level: process.env.WA_LOG_LEVEL || "warn" });
const store = new JobStore(path.join(config.storageDir, "jobs.sqlite"));
const recipientStore = new RecipientStore(config.recipientDbPath);

const STOP_TEXT =
  "Nomor Anda sudah dihentikan dari ClearClip. Balas MULAI jika ingin mengaktifkan kembali.";
const RESUME_TEXT =
  "ClearClip diaktifkan kembali untuk nomor ini. Silakan verifikasi nomor lagi di halaman unggah.";
const SENDING_PAUSED_TEXT =
  "Pengiriman hasil sedang dijeda sementara. Coba lagi nanti.";

const state: BotState = {
  status: "starting",
  qr: null,
  qrUpdatedAt: null,
  selfName: null,
  selfNumber: null,
  connectedAt: null,
  lastError: null,
  lastMessageAt: null,
  pairing: null,
  branding: {
    status: "idle",
    profilePicture: false,
    bio: false,
    appliedAt: null,
    error: null,
  },
};

let socket: WASocket | null = null;
let authClose: (() => void) | null = null;
let panel: PanelHandle | null = null;
let generation = 0;
let reconnectAttempt = 0;
let reconnectTimer: NodeJS.Timeout | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let retentionTimer: NodeJS.Timeout | null = null;
let draining = false;
let stopping = false;
let connectionActionRunning = false;
let brandedNumber: string | null = null;
let brandingInFlight: string | null = null;
interface PendingPairing {
  phone: string;
  started: boolean;
  timer: NodeJS.Timeout;
  resolve: () => void;
  reject: (error: Error) => void;
}

let pendingPairing: PendingPairing | null = null;

const helpCooldown = new Map<string, number>();

function setState(patch: Partial<BotState>): void {
  Object.assign(state, patch);
}

function sendingPaused(): boolean {
  return recipientStore.isSendingPaused(config.pauseSendsByDefault);
}

function isJobRecipientBlocked(job: JobRecord): boolean {
  const jids = [job.chatJid, job.senderJid];
  return (
    phoneCandidatesFromJids(jids).some((phone) =>
      recipientStore.isBlockedPhone(phone),
    ) || jids.some((jid) => recipientStore.isBlockedJid(jid))
  );
}

async function markJobCompleted(jobId: string): Promise<void> {
  store.markCompleted(jobId);
  await finalizeJobMedia(store, config.storageDir, jobId);
}

async function markJobFailed(jobId: string, error: string): Promise<void> {
  store.markFailed(jobId, error);
  await finalizeJobMedia(store, config.storageDir, jobId);
}

function extractMessageText(normalized: NormalizedMessage): string | null {
  if (typeof normalized.conversation === "string") {
    return normalized.conversation;
  }
  return normalized.extendedTextMessage?.text ?? null;
}

function classifyMessage(normalized: NormalizedMessage): IncomingKind {
  const type = getContentType(normalized);

  if (type === "conversation" || type === "extendedTextMessage") {
    return { kind: "text" };
  }
  if (type === "videoMessage") {
    const video = normalized.videoMessage;
    if (!video) return { kind: "ignore" };
    return {
      kind: "video",
      mimeType: video.mimetype ?? "video/mp4",
      fileName: null,
      isDocument: false,
    };
  }
  if (type === "documentMessage") {
    const document = normalized.documentMessage;
    if (document && isVideoLike(document.mimetype, document.fileName)) {
      return {
        kind: "video",
        mimeType: document.mimetype ?? "video/mp4",
        fileName: document.fileName ?? null,
        isDocument: true,
      };
    }
    return { kind: "media-help" };
  }
  if (
    type === "imageMessage" ||
    type === "audioMessage" ||
    type === "stickerMessage"
  ) {
    return { kind: "media-help" };
  }
  return { kind: "ignore" };
}

async function sendText(jid: string, text: string): Promise<void> {
  const current = socket;
  if (!current || state.status !== "open") {
    throw new Error("WhatsApp belum terhubung.");
  }
  await current.sendMessage(jid, { text });
}

async function safeSendText(jid: string, text: string): Promise<void> {
  if (config.groupMode) {
    // In group mode failures are reported on the website/job record. Never
    // spill error text into the admin-only ClearClip group.
    console.warn(`[wa] pesan teks mode grup tidak dikirim (${jid.slice(-8)}): ${text.slice(0, 120)}`);
    return;
  }
  try {
    await sendText(jid, text);
  } catch (error) {
    console.error(`[wa] gagal mengirim teks: ${errorMessage(error)}`);
  }
}

async function sendVerificationCode(
  phone: string,
  code: string,
  ttlMinutes: number,
): Promise<void> {
  await sendText(
    phoneToJid(phone),
    [
      `Kode verifikasi ClearClip: *${code}*`,
      "",
      `Masukkan kode ini di halaman unggah ClearClip. Kode berlaku ${ttlMinutes} menit.`,
      "Jangan bagikan kode ini kepada siapa pun.",
    ].join("\n"),
  );
}

async function maybeSendHelp(jid: string): Promise<void> {
  const now = Date.now();
  const last = helpCooldown.get(jid) ?? 0;
  if (now - last < 20_000) return;
  helpCooldown.set(jid, now);
  await safeSendText(jid, HELP_TEXT);
}

async function sendReadyResult(job: JobRecord): Promise<void> {
  if (config.groupMode) {
    await deliverJobToGroup(job);
    return;
  }
  const current = socket;
  if (!current || state.status !== "open") {
    throw new Error("WhatsApp belum terhubung.");
  }
  if (!job.outputPath) throw new Error("File hasil tidak ditemukan.");

  if (job.mediaType === "image") {
    const outputPath = path.join(config.storageDir, job.outputPath);
    const buffer = await readFile(outputPath);
    const png = outputPath.toLowerCase().endsWith(".png");
    await current.sendMessage(job.chatJid, {
      document: buffer,
      mimetype: png ? "image/png" : "image/jpeg",
      fileName: `ClearClip-HD-${job.id.slice(0, 8)}.${png ? "png" : "jpg"}`,
      caption: buildImageMasterCaption(),
    });
    try {
      await current.sendMessage(job.chatJid, {
        image: buffer,
        caption: buildImagePreviewCaption(),
      });
    } catch (error) {
      console.warn(
        `[wa] dokumen HD ${job.id} terkirim, tetapi preview gambar gagal: ${errorMessage(error)}`,
      );
    }
    return;
  }

  const parts = parseOutputParts(job);
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const outputPath = path.join(config.storageDir, part.outputPath);
    const master = await readFile(outputPath);
    const partInfo =
      parts.length > 1 ? { index: index + 1, total: parts.length } : undefined;
    const suffix = parts.length > 1 ? `-${index + 1}` : "";

    // Send the master first: a document preserves the exact file (no chat re-encode).
    await current.sendMessage(job.chatJid, {
      document: master,
      mimetype: "video/mp4",
      fileName: `ClearClip-HD-${job.id.slice(0, 8)}${suffix}.mp4`,
      caption: buildMasterCaption(part.durationSeconds, partInfo),
    });

    // The video message is convenient for quick viewing / forwarding to Status.
    try {
      const sendFile = path.join(config.storageDir, part.sendPath);
      const video =
        part.sendPath === part.outputPath ? master : await readFile(sendFile);
      await current.sendMessage(job.chatJid, {
        video,
        caption: buildPreviewCaption(part.durationSeconds, partInfo),
        seconds: Math.max(1, Math.round(part.durationSeconds)),
        width: config.targetWidth,
        height: config.targetHeight,
      });
    } catch (error) {
      console.warn(
        `[wa] dokumen HD ${job.id}${suffix} terkirim, tetapi preview video gagal: ${errorMessage(error)}`,
      );
    }
  }
}

interface OutputPart {
  outputPath: string;
  outputBytes: number;
  sendPath: string;
  sendBytes: number;
  durationSeconds: number;
}

function isOutputPart(value: unknown): value is OutputPart {
  if (!value || typeof value !== "object") return false;
  const part = value as Record<string, unknown>;
  return (
    typeof part.outputPath === "string" &&
    typeof part.sendPath === "string" &&
    typeof part.outputBytes === "number" &&
    typeof part.sendBytes === "number" &&
    typeof part.durationSeconds === "number"
  );
}

function parseOutputParts(job: JobRecord): OutputPart[] {
  if (job.partsJson) {
    try {
      const parsed: unknown = JSON.parse(job.partsJson);
      if (Array.isArray(parsed)) {
        const parts = parsed.filter(isOutputPart);
        if (parts.length > 0) return parts;
      }
    } catch {
      // Fall back to the single output below.
    }
  }
  if (!job.outputPath) return [];
  return [
    {
      outputPath: job.outputPath,
      outputBytes: job.outputBytes ?? 0,
      sendPath: job.sendPath ?? job.outputPath,
      sendBytes: job.outputBytes ?? 0,
      durationSeconds: job.durationSeconds ?? 0,
    },
  ];
}

async function processQueuedJob(job: JobRecord): Promise<void> {
  try {
    if (!job.inputPath) throw new Error("input_path kosong.");
    const inputPath = path.join(config.storageDir, job.inputPath);
    const jobDir = path.join(config.storageDir, "jobs", job.id);

    console.log(`[wa] mulai memproses ${job.id} (${job.mediaType})`);

    if (job.mediaType === "image") {
      const result = await processImage({ inputPath, workDir: jobDir });
      const outputRelative = path.relative(config.storageDir, result.outputPath);
      store.markReady(
        job.id,
        outputRelative,
        result.outputBytes,
        null,
        outputRelative,
      );
      console.log(
        `[wa] selesai gambar ${job.id}: ${(result.outputBytes / 1e6).toFixed(2)} MB, ${result.width}x${result.height}, ${result.elapsedMs} ms`,
      );
      return;
    }

    const totalDuration = job.durationSeconds;
    if (!totalDuration || totalDuration <= 0) {
      throw new Error("Durasi video tidak tersedia.");
    }
    const parts =
      totalDuration > config.statusSegmentSeconds + 0.25
        ? Math.min(
            config.maxVideoParts,
            Math.ceil(totalDuration / config.statusSegmentSeconds),
          )
        : 1;
    const segmentDuration = totalDuration / parts;
    const outputs: OutputPart[] = [];

    for (let index = 0; index < parts; index += 1) {
      const startSeconds = index * segmentDuration;
      const partDuration =
        index === parts - 1
          ? totalDuration - startSeconds
          : segmentDuration;
      const workDir =
        parts > 1 ? path.join(jobDir, `part-${index + 1}`) : jobDir;
      const masterName =
        parts > 1 ? `enhanced-${index + 1}.mp4` : "enhanced.mp4";
      const outputPath = path.join(jobDir, masterName);
      const result = await processVideo({
        inputPath,
        workDir,
        outputPath,
        startSeconds,
        segmentDurationSeconds: partDuration,
      });
      outputs.push({
        outputPath: path.relative(config.storageDir, result.outputPath),
        outputBytes: result.outputBytes,
        sendPath: path.relative(config.storageDir, result.sendPath),
        sendBytes: result.sendBytes,
        durationSeconds: result.durationSeconds,
      });
      console.log(
        `[wa] ${job.id} bagian ${index + 1}/${parts}: master ${(result.outputBytes / 1e6).toFixed(2)} MB, preview ${(result.sendBytes / 1e6).toFixed(2)} MB, AI=${result.aiUpscaled ? "ya" : "tidak"}, ${(result.elapsedMs / 1000).toFixed(1)} dtk`,
      );
    }

    const first = outputs[0];
    const totalOutputBytes = outputs.reduce(
      (sum, output) => sum + output.outputBytes,
      0,
    );
    store.markReady(
      job.id,
      first.outputPath,
      totalOutputBytes,
      totalDuration,
      first.sendPath,
      parts > 1 ? JSON.stringify(outputs) : null,
    );
    console.log(
      `[wa] selesai ${job.id}: ${parts} bagian, total master ${(totalOutputBytes / 1e6).toFixed(2)} MB`,
    );
  } catch (error) {
    await markJobFailed(job.id, errorMessage(error));
    console.error(`[wa] gagal memproses ${job.id}: ${errorMessage(error)}`);
    const message =
      error instanceof UserFacingError
        ? error.message
        : "Maaf, media gagal diproses. Coba kirim media lain atau ulangi beberapa saat lagi.";
    await safeSendText(job.chatJid, message);
  }
}

async function drainReadyJobs(): Promise<void> {
  for (;;) {
    if (
      (!socket && !config.groupMode) ||
      state.status !== "open" ||
      sendingPaused()
    ) {
      return;
    }
    const job = store.claimNextReady();
    if (!job) return;
    if (isJobRecipientBlocked(job)) {
      await markJobFailed(
        job.id,
        "Dibatalkan: nomor tujuan memilih berhenti menerima pesan.",
      );
      console.warn(`[wa] ${job.id} dibatalkan karena nomor tujuan memilih berhenti`);
      continue;
    }

    try {
      if (config.testSkipSend) {
        await markJobCompleted(job.id);
        console.warn(
          `[wa] MODE UJI: ${job.id} ditandai selesai TANPA dikirim ke WhatsApp.`,
        );
        continue;
      }
      await sendReadyResult(job);
      await markJobCompleted(job.id);
      console.log(`[wa] terkirim ${job.id}`);
    } catch (error) {
      const reason = errorMessage(error);
      await markJobFailed(job.id, `Gagal mengirim hasil: ${reason}`);
      console.error(`[wa] gagal mengirim ${job.id}: ${reason}`);
      await safeSendText(
        job.chatJid,
        "Media sudah selesai diproses, tetapi gagal dikirim. Coba kirim ulang beberapa saat lagi.",
      );
    }
  }
}

async function drain(): Promise<void> {
  if (draining || stopping) return;
  draining = true;
  try {
    for (;;) {
      if (sendingPaused()) break;
      const job = store.claimNextQueued();
      if (!job) break;
      if (isJobRecipientBlocked(job)) {
        await markJobFailed(
          job.id,
          "Dibatalkan: nomor tujuan memilih berhenti menerima pesan.",
        );
        console.warn(`[wa] ${job.id} dibatalkan karena nomor tujuan memilih berhenti`);
        continue;
      }
      await processQueuedJob(job);
    }
    await drainReadyJobs();
  } finally {
    draining = false;
  }
}

function kickDrain(): void {
  void drain().catch((error: unknown) => {
    console.error(`[wa] antrean error: ${errorMessage(error)}`);
  });
}

async function ingestReceivedVideo({
  jobId,
  message,
  videoKind,
  chatJid,
  sourceSocket,
}: {
  jobId: string;
  message: WAMessage;
  videoKind: Extract<IncomingKind, { kind: "video" }>;
  chatJid: string;
  sourceSocket: WASocket;
}): Promise<void> {
  const jobDir = path.join(config.storageDir, "jobs", jobId);
  await mkdir(jobDir, { recursive: true });
  await safeSendText(chatJid, ACK_TEXT);

  try {
    const buffer = await sourceSocket.downloadMediaMessage(
      message,
      "buffer",
      {},
    );
    if (buffer.length > config.maxInputBytes) {
      throw new UserFacingError(
        `Ukuran video melebihi batas ${Math.round(config.maxInputBytes / 1024 / 1024)} MB.`,
      );
    }

    const extension = extensionForVideo(
      videoKind.mimeType,
      videoKind.fileName,
    );
    const inputPath = path.join(jobDir, `input${extension}`);
    await writeFile(inputPath, buffer);

    const probe = await probeVideo(inputPath);
    if (probe.durationSeconds > config.statusSegmentSeconds + 0.25) {
      throw new UserFacingError(
        `Video ${formatDuration(probe.durationSeconds)} lebih dari ${config.statusSegmentSeconds} detik. Unggah lewat halaman web ClearClip agar bisa dibagi menjadi dua bagian.`,
      );
    }

    store.markQueued(
      jobId,
      path.relative(config.storageDir, inputPath),
      videoKind.mimeType,
      buffer.length,
      probe.durationSeconds,
    );
    console.log(
      `[wa] video masuk ${jobId}: ${probe.width}x${probe.height}, ${probe.durationSeconds.toFixed(1)} dtk, ${(buffer.length / 1e6).toFixed(1)} MB${videoKind.isDocument ? " (dokumen)" : ""}`,
    );
    kickDrain();
  } catch (error) {
    const messageText =
      error instanceof UserFacingError
        ? error.message
        : "Maaf, video gagal diterima. Coba kirim ulang beberapa saat lagi.";
    await markJobFailed(jobId, errorMessage(error));
    console.error(`[wa] gagal menerima ${jobId}: ${errorMessage(error)}`);
    await safeSendText(chatJid, messageText);
  }
}

async function handleMessage(
  message: WAMessage,
  sourceSocket: WASocket,
): Promise<void> {
  if (!message.message || !message.key) return;
  if (message.key.fromMe) return;

  const chatJid = message.key.remoteJid;
  if (!chatJid || !isDirectChatJid(chatJid)) return;

  const senderCandidates = [
    message.key.participant,
    message.key.participantAlt,
    chatJid,
    message.key.remoteJidAlt,
  ].filter((value): value is string => Boolean(value));
  if (
    config.allowlist.length > 0 &&
    !senderCandidates.some((candidate) =>
      isAllowedSender(candidate, config.allowlist),
    )
  ) {
    return;
  }

  const normalized = normalizeMessageContent(message.message);
  if (!normalized) return;

  state.lastMessageAt = new Date().toISOString();
  const text = extractMessageText(normalized);
  const command = parseRecipientCommand(text);
  const senderPhones = phoneCandidatesFromJids(senderCandidates);
  const senderPhone = senderPhones[0] ?? null;
  const senderBlocked =
    senderPhones.some((phone) => recipientStore.isBlockedPhone(phone)) ||
    senderCandidates.some((jid) => recipientStore.isBlockedJid(jid));

  if (senderBlocked) {
    if (command?.kind === "resume") {
      recipientStore.unblockRecipient({
        phone: senderPhone,
        jids: senderCandidates,
      });
      await safeSendText(chatJid, RESUME_TEXT);
    }
    return;
  }

  if (command?.kind === "stop") {
    recipientStore.blockRecipient({
      phone: senderPhone,
      jids: senderCandidates,
      now: Date.now(),
      reason: "STOP WhatsApp",
    });
    await safeSendText(chatJid, STOP_TEXT);
    return;
  }

  if (command?.kind === "resume") return;

  const kind = classifyMessage(normalized);

  if (kind.kind === "ignore") return;
  if (kind.kind === "text" || kind.kind === "media-help") {
    await maybeSendHelp(chatJid);
    return;
  }
  if (sendingPaused()) {
    await safeSendText(chatJid, SENDING_PAUSED_TEXT);
    return;
  }

  const jobId = randomUUID();
  const messageId = `${chatJid}|${message.key.id ?? jobId}`;
  const created = store.createReceivingJob({
    id: jobId,
    messageId,
    chatJid,
    senderJid: senderCandidates[0] ?? chatJid,
    senderName: message.pushName ?? null,
    mimeType: kind.mimeType,
  });
  if (!created) return;

  void sourceSocket
    .readMessages([message.key])
    .catch(() => undefined);

  await ingestReceivedVideo({
    jobId,
    message,
    videoKind: kind,
    chatJid,
    sourceSocket,
  });
}

function clearReconnectTimer(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(baseDelayMs: number): void {
  if (stopping || reconnectTimer) return;
  reconnectAttempt += 1;
  const exponent = Math.min(reconnectAttempt - 1, 4);
  const delay = Math.min(30_000, baseDelayMs * 2 ** exponent);
  console.log(
    `[wa] menyambung ulang dalam ${(delay / 1000).toFixed(0)} dtk (percobaan ${reconnectAttempt})`,
  );
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startSocket();
  }, delay);
}

async function removeAuthFiles(): Promise<void> {
  for (const suffix of ["", "-wal", "-shm"]) {
    await rm(`${config.authDbPath}${suffix}`, { force: true }).catch(
      () => undefined,
    );
  }
}

function restrictAuthFilePermissions(): void {
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      chmodSync(`${config.authDbPath}${suffix}`, 0o600);
    } catch {
      // The WAL files may not exist yet.
    }
  }
}

function finishPendingPairing(): void {
  const pending = pendingPairing;
  if (!pending) return;
  pendingPairing = null;
  clearTimeout(pending.timer);
  pending.resolve();
}

function failPendingPairing(error: Error): void {
  const pending = pendingPairing;
  if (!pending) return;
  pendingPairing = null;
  clearTimeout(pending.timer);
  pending.reject(error);
}

function rejectPendingPairing(error: Error): void {
  if (!pendingPairing) return;
  failPendingPairing(error);
  setState({ pairing: null, lastError: error.message });
}

async function ensureWhatsAppBranding(
  currentSocket: WASocket,
  number: string | null,
  currentGeneration: number,
): Promise<void> {
  if (!number) return;
  if (brandedNumber === number || brandingInFlight === number) return;
  brandingInFlight = number;
  setState({
    branding: {
      status: "pending",
      profilePicture: false,
      bio: false,
      appliedAt: null,
      error: null,
    },
  });
  try {
    const image = await readFile(config.whatsappProfileImage);
    const result: BrandingResult = await applyWhatsAppBranding(
      currentSocket,
      image,
    );
    if (currentGeneration !== generation) return;
    if (result.profilePicture && result.bio) {
      brandedNumber = number;
      setState({
        branding: {
          status: "applied",
          profilePicture: true,
          bio: true,
          appliedAt: new Date().toISOString(),
          error: null,
        },
      });
      console.log(
        `[wa] foto profil dan bio ClearClip diterapkan ke ${number}.`,
      );
      return;
    }
    setState({
      branding: {
        status: "failed",
        profilePicture: result.profilePicture,
        bio: result.bio,
        appliedAt: null,
        error: result.error ?? "WhatsApp menolak perubahan profil.",
      },
    });
    console.warn(
      `[wa] branding WhatsApp belum lengkap untuk ${number}: ${result.error ?? "tidak diketahui"}`,
    );
  } catch (error) {
    if (currentGeneration !== generation) return;
    setState({
      branding: {
        status: "failed",
        profilePicture: false,
        bio: false,
        appliedAt: null,
        error: errorMessage(error),
      },
    });
    console.warn(
      `[wa] gagal menerapkan branding WhatsApp: ${errorMessage(error)}`,
    );
  } finally {
    if (currentGeneration === generation && brandingInFlight === number) {
      brandingInFlight = null;
    }
  }
}

async function detachCurrentSession(reason: string): Promise<void> {
  reconnectAttempt = 0;
  clearReconnectTimer();
  generation += 1;
  rejectPendingPairing(new Error(reason));
  const current = socket;
  socket = null;
  if (current) {
    try {
      await Promise.race([
        current.logout(),
        new Promise<void>((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch (error) {
      console.warn(
        `[wa] logout sesi gagal, lanjut hapus sesi lokal: ${errorMessage(error)}`,
      );
    }
  }
  try {
    await current?.destroy();
  } catch {
    // ignore
  }
  if (authClose) {
    try {
      authClose();
    } catch {
      // ignore
    }
    authClose = null;
  }
  await removeAuthFiles();
  brandedNumber = null;
  brandingInFlight = null;
  setState({
    status: "waiting_qr",
    qr: null,
    qrUpdatedAt: null,
    selfName: null,
    selfNumber: null,
    connectedAt: null,
    lastError: reason,
    pairing: null,
    branding: {
      status: "idle",
      profilePicture: false,
      bio: false,
      appliedAt: null,
      error: null,
    },
  });
}

async function handleConnectionClosed({
  code,
  message,
}: {
  code: number | undefined;
  message: string;
}): Promise<void> {
  socket = null;
  if (authClose) {
    try {
      authClose();
    } catch {
      // ignore
    }
    authClose = null;
  }
  rejectPendingPairing(
    new Error("Koneksi WhatsApp ditutup sebelum kode pairing selesai."),
  );

  setState({
    status: "reconnecting",
    qr: null,
    qrUpdatedAt: null,
    connectedAt: null,
    lastError: message,
    pairing: null,
  });

  if (code === DisconnectReason.loggedOut) {
    console.warn("[wa] sesi keluar; kredensial lokal dihapus, QR baru akan dibuat.");
    await removeAuthFiles();
    brandedNumber = null;
    brandingInFlight = null;
    setState({
      status: "waiting_qr",
      lastError: "Sesi keluar. QR baru sedang disiapkan.",
      branding: {
        status: "idle",
        profilePicture: false,
        bio: false,
        appliedAt: null,
        error: null,
      },
    });
    reconnectAttempt = 0;
    scheduleReconnect(1000);
    return;
  }

  if (code === DisconnectReason.connectionReplaced) {
    setState({
      status: "replaced",
      lastError:
        "Sesi ini diganti perangkat WhatsApp lain. Buka panel admin lalu pilih Putuskan tautan & QR baru.",
    });
    console.warn("[wa] koneksi diganti perangkat lain; reconnect dihentikan.");
    return;
  }

  scheduleReconnect(code === DisconnectReason.restartRequired ? 1000 : 2000);
}

async function startSocket(): Promise<void> {
  if (stopping) return;
  clearReconnectTimer();

  if (authClose) {
    try {
      authClose();
    } catch {
      // ignore
    }
    authClose = null;
  }

  const currentGeneration = ++generation;
  setState({
    status: "starting",
    qr: null,
    qrUpdatedAt: null,
    connectedAt: null,
    lastError: null,
  });

  let authHandle: Awaited<ReturnType<typeof openSqliteAuthState>>;
  try {
    mkdirSync(path.dirname(config.authDbPath), {
      recursive: true,
      mode: 0o700,
    });
    try {
      chmodSync(path.dirname(config.authDbPath), 0o700);
    } catch {
      // Best effort.
    }
    authHandle = await openSqliteAuthState({
      dbPath: config.authDbPath,
      driver: "node:sqlite",
    });
    restrictAuthFilePermissions();
  } catch (error) {
    console.error(`[wa] gagal membuka sesi SQLite: ${errorMessage(error)}`);
    setState({
      status: "reconnecting",
      lastError: "Gagal membuka sesi lokal.",
    });
    scheduleReconnect(3000);
    return;
  }

  if (stopping || currentGeneration !== generation) {
    authHandle.close();
    return;
  }
  authClose = () => authHandle.close();

  let currentSocket: WASocket;
  try {
    currentSocket = makeWASocket({
      auth: authHandle.state,
      logger,
      browser: Browsers.macOS("Chrome"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
  } catch (error) {
    console.error(`[wa] gagal membuat socket: ${errorMessage(error)}`);
    try {
      authHandle.close();
    } catch {
      // ignore
    }
    authClose = null;
    setState({ status: "reconnecting", lastError: "Gagal memulai koneksi WhatsApp." });
    scheduleReconnect(3000);
    return;
  }

  socket = currentSocket;
  currentSocket.ev.on("creds.update", () => {
    void authHandle.saveCreds().catch((error: unknown) => {
      console.error(`[wa] gagal menyimpan kredensial: ${errorMessage(error)}`);
    });
  });

  currentSocket.ev.on("connection.update", (update) => {
    if (currentGeneration !== generation) return;
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      reconnectAttempt = 0;
      setState({
        status:
          state.pairing || pendingPairing ? "waiting_pairing" : "waiting_qr",
        qr,
        qrUpdatedAt: Date.now(),
        lastError: null,
      });
      console.log(
        `[wa] QR baru tersedia — buka ${panel?.url ?? "panel lokal"} untuk memindai.`,
      );
      const pending = pendingPairing;
      if (pending && !pending.started) {
        const gate = new PairingRequestGate(currentSocket, pending.phone);
        const request = gate.requestIfQr(Boolean(qr));
        pending.started = true;
        if (request) {
          void request
            .then((code) => {
              if (
                currentGeneration !== generation ||
                pendingPairing !== pending
              ) {
                return;
              }
              finishPendingPairing();
              setState({
                pairing: {
                  phone: pending.phone,
                  code,
                  createdAt: Date.now(),
                },
                status:
                  state.status === "open" ? "open" : "waiting_pairing",
                lastError: null,
              });
              console.log(
                `[wa] kode pairing dibuat untuk nomor ${pending.phone}.`,
              );
            })
            .catch((error: unknown) => {
              if (
                currentGeneration !== generation ||
                pendingPairing !== pending
              ) {
                return;
              }
              const message = `Gagal membuat kode pairing: ${errorMessage(error)}`;
              failPendingPairing(new Error(message));
              setState({
                lastError: message,
                status: state.qr ? "waiting_qr" : "reconnecting",
              });
            });
        }
      }
    }

    if (connection === "connecting" && !state.qr) {
      setState({ status: "connecting" });
    }

    if (connection === "open") {
      reconnectAttempt = 0;
      finishPendingPairing();
      const user = currentSocket.user;
      const selfName = user?.name ?? user?.verifiedName ?? null;
      const selfNumber = senderNumber(
        user?.phoneNumber ?? user?.id ?? "",
      ) || null;
      setState({
        status: "open",
        qr: null,
        qrUpdatedAt: null,
        selfName,
        selfNumber,
        connectedAt: new Date().toISOString(),
        lastError: null,
        pairing: null,
      });
      console.log(
        `[wa] terhubung sebagai ${selfName ?? selfNumber ?? "WhatsApp"}`,
      );
      void ensureWhatsAppBranding(
        currentSocket,
        selfNumber,
        currentGeneration,
      );
      kickDrain();
    }

    if (connection === "close") {
      const disconnectError = lastDisconnect?.error;
      const code =
        typeof disconnectError === "object" &&
        disconnectError !== null &&
        "output" in disconnectError
          ? (disconnectError as { output?: { statusCode?: number } }).output
              ?.statusCode
          : undefined;
      const message = disconnectError?.message ?? "Koneksi ditutup.";
      void handleConnectionClosed({ code, message });
    }
  });

  currentSocket.ev.on("messages.upsert", (event) => {
    if (currentGeneration !== generation) return;
    if (event.type !== "notify") return;
    for (const message of event.messages) {
      void handleMessage(message, currentSocket).catch((error: unknown) => {
        console.error(
          `[wa] error memproses pesan: ${errorMessage(error)}`,
        );
      });
    }
  });
}

/**
 * Soft reconnect: close the current socket without unlinking the saved
 * session, then open a new socket with the existing credentials.
 */
async function restartConnection(): Promise<void> {
  if (stopping) throw new Error("Bot sedang berhenti.");
  if (connectionActionRunning || pendingPairing || state.pairing) {
    throw new Error("Aksi koneksi sedang berjalan.");
  }
  connectionActionRunning = true;
  try {
    reconnectAttempt = 0;
    clearReconnectTimer();
    generation += 1;
    const current = socket;
    socket = null;
    setState({
      status: "reconnecting",
      qr: null,
      qrUpdatedAt: null,
      lastError: null,
    });
    try {
      await current?.destroy();
    } catch {
      // ignore
    }
    if (authClose) {
      try {
        authClose();
      } catch {
        // ignore
      }
      authClose = null;
    }
    await startSocket();
    console.log("[wa] koneksi WhatsApp dimulai ulang dari panel admin.");
  } finally {
    connectionActionRunning = false;
  }
}

/**
 * Hard relink: log out the linked device (best effort), remove the local
 * session, then start a fresh socket so WhatsApp emits a new QR code.
 */
async function resetConnection(): Promise<void> {
  if (stopping) throw new Error("Bot sedang berhenti.");
  if (connectionActionRunning) {
    throw new Error("Aksi koneksi sedang berjalan.");
  }
  connectionActionRunning = true;
  try {
    await detachCurrentSession(
      "Sesi diputuskan dari panel admin. QR baru sedang disiapkan.",
    );
    await startSocket();
    console.log("[wa] sesi WhatsApp diputuskan dari panel admin; QR baru diminta.");
  } finally {
    connectionActionRunning = false;
  }
}

/**
 * Replace the linked number using WhatsApp's pairing-code flow. The old
 * device is logged out, local credentials are removed, and the code is
 * requested only after the fresh socket emits its first QR event (Baileys
 * requires that readiness signal).
 */
async function pairConnection(phoneRaw: string): Promise<void> {
  if (stopping) throw new Error("Bot sedang berhenti.");
  if (connectionActionRunning) {
    throw new Error("Aksi koneksi sedang berjalan.");
  }
  const phone = normalizeWhatsAppPhone(phoneRaw);
  if (!phone) {
    throw new UserFacingError(
      "Nomor WhatsApp tidak valid. Contoh: 08123456789 atau +628123456789.",
    );
  }
  connectionActionRunning = true;
  try {
    await detachCurrentSession(
      "Sesi lama diputuskan. Menyiapkan kode pairing untuk nomor baru.",
    );
    const completion = new Promise<void>((resolve, reject) => {
      const pending: PendingPairing = {
        phone,
        started: false,
        resolve,
        reject,
        timer: setTimeout(() => {
          if (pendingPairing !== pending) return;
          failPendingPairing(
            new Error(
              "Waktu permintaan kode pairing habis. Coba lagi atau gunakan metode QR.",
            ),
          );
          setState({
            lastError:
              "Waktu permintaan kode pairing habis. Coba lagi atau pindai QR.",
          });
        }, PAIRING_READY_TIMEOUT_MS),
      };
      pendingPairing = pending;
    });
    try {
      await startSocket();
    } catch (error) {
      failPendingPairing(
        error instanceof Error ? error : new Error(errorMessage(error)),
      );
      throw error;
    }
    await completion;
    console.log(
      `[wa] permintaan pairing untuk nomor ${phone} selesai diproses.`,
    );
  } finally {
    connectionActionRunning = false;
  }
}

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`[wa] ${signal} diterima, menutup bot…`);
  generation += 1;
  clearReconnectTimer();
  rejectPendingPairing(new Error("Bot sedang berhenti."));
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (retentionTimer) {
    clearInterval(retentionTimer);
    retentionTimer = null;
  }

  const current = socket;
  socket = null;
  try {
    await current?.destroy();
  } catch {
    // ignore
  }

  if (authClose) {
    try {
      authClose();
    } catch {
      // ignore
    }
    authClose = null;
  }
  try {
    await panel?.close();
  } catch {
    // ignore
  }
  try {
    store.close();
  } catch {
    // ignore
  }
  try {
    recipientStore.close();
  } catch {
    // ignore
  }
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

async function managedConnectionError(): Promise<never> {
  throw new UserFacingError(
    "Koneksi WhatsApp ClearClip dikelola oleh Hermes. Atur lewat chat Hermes, bukan panel bot.",
  );
}

async function refreshGroupBridgeHealth(): Promise<boolean> {
  const previous = state.status;
  try {
    const health = await getHermesGroupHealth();
    if (
      !health.connected ||
      !health.groupConfigured ||
      health.groupJid !== config.groupJid
    ) {
      throw new Error("Hermes belum terhubung ke grup ClearClip yang dikonfigurasi.");
    }
    if (previous !== "open") {
      console.log(
        `[wa] mode grup siap: Hermes terhubung; hasil dikirim lewat Hermes (${config.groupJid}).`,
      );
    }
    setState({
      status: "open",
      selfName: "Hermes (Licita)",
      selfNumber: config.botNumber,
      connectedAt: state.connectedAt ?? new Date().toISOString(),
      lastError: null,
      qr: null,
      qrUpdatedAt: null,
    });
    return true;
  } catch (error) {
    if (previous !== "reconnecting") {
      console.warn(
        `[wa] menunggu Hermes siap untuk mode grup: ${errorMessage(error)}`,
      );
    }
    setState({
      status: "reconnecting",
      connectedAt: null,
      lastError: "Menunggu Hermes dan grup ClearClip siap.",
      qr: null,
      qrUpdatedAt: null,
    });
    return false;
  }
}

function startRetentionTimer(): void {
  retentionTimer = setInterval(() => {
    void sweepMediaRetention(store, config.storageDir)
      .then((sweep) => {
        if (sweep.clearedJobs > 0 || sweep.removedOrphans > 0) {
          console.log(
            `[privasi] ${sweep.clearedJobs} job dibersihkan, ${sweep.removedOrphans} folder yatim dihapus.`,
          );
        }
      })
      .catch((error: unknown) => {
        console.error(
          `[privasi] sapuan berkala gagal: ${errorMessage(error)}`,
        );
      });
  }, 60_000);
}

async function main(): Promise<void> {
  await checkFfmpeg();
  if (
    config.groupMode &&
    (!config.groupJid ||
      !config.hermesBridgeToken ||
      !config.groupInviteUrl ||
      !config.botNumber)
  ) {
    throw new Error(
      "Mode grup membutuhkan CLEARCLIP_GROUP_JID, CLEARCLIP_GROUP_INVITE_URL, CLEARCLIP_BOT_NUMBER, dan HERMES_BRIDGE_TOKEN.",
    );
  }
  mkdirSync(config.storageDir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(config.storageDir, 0o700);
  } catch {
    // Best effort.
  }
  if (!config.groupMode) {
    mkdirSync(path.dirname(config.authDbPath), {
      recursive: true,
      mode: 0o700,
    });
  }
  store.resetStaleJobs();
  try {
    const startupSweep = await sweepMediaRetention(store, config.storageDir);
    if (
      startupSweep.clearedJobs > 0 ||
      startupSweep.removedOrphans > 0 ||
      startupSweep.failed > 0
    ) {
      console.log(
        `[privasi] startup: ${startupSweep.clearedJobs} job dibersihkan, ${startupSweep.removedOrphans} folder yatim dihapus, ${(startupSweep.reclaimedBytes / 1e6).toFixed(1)} MB dibebaskan${startupSweep.failed > 0 ? `, ${startupSweep.failed} gagal` : ""}.`,
      );
    }
  } catch (error) {
    console.error(`[privasi] sapuan awal gagal: ${errorMessage(error)}`);
  }

  panel = await startPanel({
    getState: () => state,
    store,
    recipientStore,
    restartConnection: config.groupMode
      ? managedConnectionError
      : restartConnection,
    resetConnection: config.groupMode ? managedConnectionError : resetConnection,
    pairConnection: config.groupMode ? managedConnectionError : pairConnection,
    sendVerificationCode: config.groupMode
      ? managedConnectionError
      : sendVerificationCode,
  });
  console.log(`[wa] panel lokal: ${panel.url}`);
  console.log(`[wa] hasil disimpan di: ${config.storageDir}`);
  console.log(
    `[wa] batas: ${config.statusSegmentSeconds} dtk/bagian, total ${config.maxVideoDurationSeconds} dtk (maks. ${config.maxVideoParts} bagian), target preview ${(config.targetSizeBytes / 1e6).toFixed(1)} MB, ${config.targetWidth}x${config.targetHeight}@${config.targetFps}`,
  );
  if (config.testSkipSend) {
    console.warn(
      "[wa] WA_TEST_SKIP_SEND=1 aktif — pengiriman WhatsApp DINONAKTIFKAN (hanya untuk uji lokal).",
    );
  }

  if (config.groupMode) {
    if (!config.hermesBridgeToken) {
      throw new Error("HERMES_BRIDGE_TOKEN belum dikonfigurasi.");
    }
    console.log(
      `[wa] MODE GRUP aktif — tidak ada koneksi WhatsApp kedua. Hasil diproses lalu dikirim lewat Hermes ke grup ClearClip.`,
    );
    await refreshGroupBridgeHealth();
    pollTimer = setInterval(() => {
      void refreshGroupBridgeHealth().then((ready) => {
        if (ready) kickDrain();
      });
    }, 3000);
    startRetentionTimer();
    return;
  }

  await startSocket();
  pollTimer = setInterval(() => {
    if (state.status === "open") kickDrain();
  }, 2500);
  startRetentionTimer();
}

main().catch((error: unknown) => {
  console.error(`[wa] fatal: ${errorMessage(error)}`);
  try {
    store.close();
  } catch {
    // ignore
  }
  try {
    recipientStore.close();
  } catch {
    // ignore
  }
  process.exit(1);
});
