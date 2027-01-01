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
  buildMasterCaption,
  buildPreviewCaption,
  extensionForVideo,
  formatDuration,
  isAllowedSender,
  isDirectChatJid,
  isVideoLike,
  senderNumber,
} from "../lib/whatsapp";
import { config } from "./config";
import { UserFacingError, errorMessage } from "./errors";
import { JobStore, type JobRecord } from "./job-store";
import { startPanel, type PanelHandle } from "./panel";
import { checkFfmpeg, probeVideo, processVideo } from "./processor";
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

const state: BotState = {
  status: "starting",
  qr: null,
  qrUpdatedAt: null,
  selfName: null,
  selfNumber: null,
  connectedAt: null,
  lastError: null,
  lastMessageAt: null,
};

let socket: WASocket | null = null;
let authClose: (() => void) | null = null;
let panel: PanelHandle | null = null;
let generation = 0;
let reconnectAttempt = 0;
let reconnectTimer: NodeJS.Timeout | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let draining = false;
let stopping = false;

const helpCooldown = new Map<string, number>();

function setState(patch: Partial<BotState>): void {
  Object.assign(state, patch);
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
  try {
    await sendText(jid, text);
  } catch (error) {
    console.error(`[wa] gagal mengirim teks: ${errorMessage(error)}`);
  }
}

async function maybeSendHelp(jid: string): Promise<void> {
  const now = Date.now();
  const last = helpCooldown.get(jid) ?? 0;
  if (now - last < 20_000) return;
  helpCooldown.set(jid, now);
  await safeSendText(jid, HELP_TEXT);
}

async function sendReadyResult(job: JobRecord): Promise<void> {
  const current = socket;
  if (!current || state.status !== "open") {
    throw new Error("WhatsApp belum terhubung.");
  }
  if (!job.outputPath) throw new Error("File hasil tidak ditemukan.");

  const outputPath = path.join(config.storageDir, job.outputPath);
  const master = await readFile(outputPath);
  const durationSeconds = Math.max(1, Math.round(job.durationSeconds ?? 0));

  // Send the master first: a document preserves the exact file (no chat re-encode).
  await current.sendMessage(job.chatJid, {
    document: master,
    mimetype: "video/mp4",
    fileName: `ClearClip-HD-${job.id.slice(0, 8)}.mp4`,
    caption: buildMasterCaption(job.durationSeconds ?? 0),
  });

  // The video message is convenient for quick viewing / forwarding to Status.
  try {
    const sendRelative = job.sendPath ?? job.outputPath;
    const sendFile = path.join(config.storageDir, sendRelative);
    const video =
      sendRelative === job.outputPath ? master : await readFile(sendFile);
    await current.sendMessage(job.chatJid, {
      video,
      caption: buildPreviewCaption(job.durationSeconds ?? 0),
      seconds: durationSeconds,
      width: config.targetWidth,
      height: config.targetHeight,
    });
  } catch (error) {
    console.warn(
      `[wa] dokumen HD ${job.id} terkirim, tetapi preview video gagal: ${errorMessage(error)}`,
    );
  }
}

async function processQueuedJob(job: JobRecord): Promise<void> {
  try {
    if (!job.inputPath) throw new Error("input_path kosong.");
    const inputPath = path.join(config.storageDir, job.inputPath);
    const workDir = path.join(config.storageDir, "jobs", job.id);
    const outputRelative = path.join("jobs", job.id, "enhanced.mp4");
    const outputPath = path.join(config.storageDir, outputRelative);

    console.log(`[wa] mulai memproses ${job.id}`);
    const result = await processVideo({ inputPath, workDir, outputPath });
    const sendRelative = path.relative(config.storageDir, result.sendPath);
    store.markReady(
      job.id,
      outputRelative,
      result.outputBytes,
      result.durationSeconds,
      sendRelative,
    );
    console.log(
      `[wa] selesai ${job.id}: master ${(result.outputBytes / 1e6).toFixed(2)} MB, preview ${(result.sendBytes / 1e6).toFixed(2)} MB, AI=${result.aiUpscaled ? "ya" : "tidak"}, ${(result.elapsedMs / 1000).toFixed(1)} dtk`,
    );
  } catch (error) {
    store.markFailed(job.id, errorMessage(error));
    console.error(`[wa] gagal memproses ${job.id}: ${errorMessage(error)}`);
    const message =
      error instanceof UserFacingError
        ? error.message
        : "Maaf, video gagal diproses. Coba kirim video lain atau ulangi beberapa saat lagi.";
    await safeSendText(job.chatJid, message);
  }
}

async function drainReadyJobs(): Promise<void> {
  for (;;) {
    if (!socket || state.status !== "open") return;
    const job = store.claimNextReady();
    if (!job) return;

    try {
      if (config.testSkipSend) {
        store.markCompleted(job.id);
        console.warn(
          `[wa] MODE UJI: ${job.id} ditandai selesai TANPA dikirim ke WhatsApp.`,
        );
        continue;
      }
      await sendReadyResult(job);
      store.markCompleted(job.id);
      console.log(`[wa] terkirim ${job.id}`);
    } catch (error) {
      const reason = errorMessage(error);
      store.markFailed(job.id, `Gagal mengirim hasil: ${reason}`);
      console.error(`[wa] gagal mengirim ${job.id}: ${reason}`);
      await safeSendText(
        job.chatJid,
        "Video sudah selesai diproses, tetapi gagal dikirim. Coba kirim ulang videonya beberapa saat lagi.",
      );
    }
  }
}

async function drain(): Promise<void> {
  if (draining || stopping) return;
  draining = true;
  try {
    for (;;) {
      const job = store.claimNextQueued();
      if (!job) break;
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
    if (probe.durationSeconds > config.maxDurationSeconds + 0.25) {
      throw new UserFacingError(
        `Durasi video ${formatDuration(probe.durationSeconds)} melebihi batas ${config.maxDurationSeconds} detik. Potong dulu videonya lalu kirim ulang.`,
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
    store.markFailed(jobId, errorMessage(error));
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
  const kind = classifyMessage(normalized);

  if (kind.kind === "ignore") return;
  if (kind.kind === "text" || kind.kind === "media-help") {
    await maybeSendHelp(chatJid);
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

  setState({
    status: "reconnecting",
    qr: null,
    qrUpdatedAt: null,
    connectedAt: null,
    lastError: message,
  });

  if (code === DisconnectReason.loggedOut) {
    console.warn("[wa] sesi keluar; kredensial lokal dihapus, QR baru akan dibuat.");
    await removeAuthFiles();
    setState({
      status: "waiting_qr",
      lastError: "Sesi keluar. QR baru sedang disiapkan.",
    });
    reconnectAttempt = 0;
    scheduleReconnect(1000);
    return;
  }

  if (code === DisconnectReason.connectionReplaced) {
    setState({
      status: "replaced",
      lastError:
        "Sesi ini diganti perangkat WhatsApp lain. Mulai ulang bot untuk menautkan ulang.",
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
        status: "waiting_qr",
        qr,
        qrUpdatedAt: Date.now(),
        lastError: null,
      });
      console.log(
        `[wa] QR baru tersedia — buka ${panel?.url ?? "panel lokal"} untuk memindai.`,
      );
    }

    if (connection === "connecting" && !state.qr) {
      setState({ status: "connecting" });
    }

    if (connection === "open") {
      reconnectAttempt = 0;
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
      });
      console.log(
        `[wa] terhubung sebagai ${selfName ?? selfNumber ?? "WhatsApp"}`,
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

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  console.log(`[wa] ${signal} diterima, menutup bot…`);
  generation += 1;
  clearReconnectTimer();
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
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
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

async function main(): Promise<void> {
  await checkFfmpeg();
  mkdirSync(config.storageDir, { recursive: true, mode: 0o700 });
  try {
    chmodSync(config.storageDir, 0o700);
  } catch {
    // Best effort.
  }
  mkdirSync(path.dirname(config.authDbPath), {
    recursive: true,
    mode: 0o700,
  });
  store.resetStaleJobs();

  panel = await startPanel({ getState: () => state, store });
  console.log(`[wa] panel lokal: ${panel.url}`);
  console.log(`[wa] hasil disimpan di: ${config.storageDir}`);
  console.log(
    `[wa] batas: ${config.maxDurationSeconds} dtk, target ${(config.targetSizeBytes / 1e6).toFixed(1)} MB, ${config.targetWidth}x${config.targetHeight}@${config.targetFps}`,
  );
  if (config.testSkipSend) {
    console.warn(
      "[wa] WA_TEST_SKIP_SEND=1 aktif — pengiriman WhatsApp DINONAKTIFKAN (hanya untuk uji lokal).",
    );
  }

  await startSocket();
  pollTimer = setInterval(() => {
    if (state.status === "open") kickDrain();
  }, 2500);
}

main().catch((error: unknown) => {
  console.error(`[wa] fatal: ${errorMessage(error)}`);
  try {
    store.close();
  } catch {
    // ignore
  }
  process.exit(1);
});
