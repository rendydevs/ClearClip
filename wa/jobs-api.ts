import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import {
  classifyMedia,
  extensionForImage,
  extensionForVideo,
  formatDuration,
  formatWait,
  normalizeWhatsAppPhone,
  phoneToJid,
} from "../lib/whatsapp";
import { directClientIp, hashClientIp, internalClientIp } from "./client-ip";
import { config } from "./config";
import { UserFacingError, errorMessage } from "./errors";
import type { JobRecord, JobStore } from "./job-store";
import { probeVideo } from "./processor";
import { probeImage } from "./image-processor";
import type {
  RecipientStore,
  VerifiedRecipientIdentity,
  VerifiedUploadDecision,
} from "./recipient-store";
import {
  checkHermesGroupMembership,
  HermesBridgeError,
} from "./hermes-bridge";
import { verifyUploadTicket } from "../lib/upload-ticket";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const usedUploadTickets = new Map<string, number>();

function consumeUploadTicket(ticket: string, phone: string): void {
  const secret = config.internalToken;
  if (!secret) {
    throw new HttpError(503, "Token API internal bot belum dikonfigurasi.");
  }
  const now = Date.now();
  for (const [nonce, expiresAt] of usedUploadTickets) {
    if (expiresAt <= now) usedUploadTickets.delete(nonce);
  }
  const check = verifyUploadTicket({ ticket, phone, secret, now });
  if (!check.valid) {
    throw new HttpError(
      401,
      check.reason === "expired"
        ? "Tiket upload sudah kedaluwarsa. Muat ulang halaman lalu coba lagi."
        : "Tiket upload tidak valid. Muat ulang halaman lalu coba lagi.",
    );
  }
  if (usedUploadTickets.has(check.nonce)) {
    throw new HttpError(401, "Tiket upload sudah dipakai.");
  }
  usedUploadTickets.set(check.nonce, check.expiresAt);
}

function sendJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}

function sameSecret(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function isAuthorized(request: IncomingMessage): boolean {
  const expected = config.internalToken;
  if (!expected || expected.length < 16) return false;
  const header = request.headers["x-clearclip-token"];
  const token = Array.isArray(header) ? header[0] : header;
  return typeof token === "string" && token.length > 0
    ? sameSecret(token, expected)
    : false;
}

async function readBody(
  request: IncomingMessage,
  maxBytes: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const rawChunk of request) {
    const chunk = Buffer.isBuffer(rawChunk)
      ? rawChunk
      : Buffer.from(rawChunk as Uint8Array);
    total += chunk.length;
    if (total > maxBytes) {
      throw new HttpError(413, "Ukuran upload melebihi batas server.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function sanitizeFileName(value: string): string {
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "_")
    .trim()
    .slice(0, 160);
  return cleaned || "video.mp4";
}

function jobDirectory(id: string): string {
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    throw new HttpError(400, "ID job tidak valid.");
  }
  return path.join(config.storageDir, "jobs", id);
}

function quotaMessage(decision: VerifiedUploadDecision): string {
  const wait = formatWait(decision.retryAfterSeconds ?? 60);
  switch (decision.reason) {
    case "upload_limit":
      return `Batas ${config.uploadLimitPerVerification} unggahan untuk verifikasi ini sudah tercapai. Tunggu ${wait} sampai masa verifikasi berakhir, lalu minta kode baru.`;
    case "global_limit":
      return `Server sedang mencapai batas unggahan harian. Coba lagi dalam ${wait}.`;
    case "expired":
      return "Masa verifikasi nomor dan koneksi sudah habis. Minta kode verifikasi baru.";
    case "not_verified":
      return config.groupMode
        ? "Kode verifikasi belum dikonfirmasi lewat WhatsApp Licita."
        : "Kode verifikasi belum dikonfirmasi di halaman unggah.";
    case "ip_mismatch":
      return "Verifikasi terikat ke koneksi lain. Minta kode baru dari koneksi ini.";
    default:
      return "Verifikasi nomor tidak valid. Minta kode verifikasi baru.";
  }
}

function assertRecipientVerified({
  recipientStore,
  phone,
  verificationToken,
  ipHash,
}: {
  recipientStore: RecipientStore;
  phone: string;
  verificationToken: string;
  ipHash: string;
}): VerifiedRecipientIdentity | null {
  if (!verificationToken || verificationToken.length > 512) {
    throw new HttpError(
      403,
      config.groupMode
        ? "Verifikasi nomor WhatsApp diperlukan. Minta kode di halaman unggah, lalu kirim kode itu ke WhatsApp Licita."
        : "Verifikasi nomor WhatsApp diperlukan. Minta kode di halaman unggah, lalu masukkan kode yang dikirim bot ke WhatsApp Anda.",
      "RECIPIENT_VERIFICATION_REQUIRED",
    );
  }
  if (recipientStore.isBlockedPhone(phone)) {
    throw new HttpError(
      403,
      "Nomor ini sudah berhenti menerima pesan ClearClip. Balas MULAI ke bot untuk mengaktifkan kembali.",
      "RECIPIENT_OPTED_OUT",
    );
  }
  const result = recipientStore.verificationStatus({
    phone,
    token: verificationToken,
    now: Date.now(),
    ipHash,
    uploadLimit: config.uploadLimitPerVerification,
  });
  if (result.status === "verified") {
    if (!config.groupMode) return null;
    if (
      !result.identity ||
      !config.groupJid ||
      result.identity.groupJid !== config.groupJid
    ) {
      throw new HttpError(
        403,
        "Verifikasi grup belum lengkap. Minta kode baru dan kirim dari WhatsApp yang sama.",
        "GROUP_VERIFICATION_REQUIRED",
      );
    }
    return result.identity;
  }
  if (result.status === "pending") {
    throw new HttpError(
      403,
      config.groupMode
        ? "Kode verifikasi belum dikonfirmasi lewat WhatsApp Licita."
        : "Kode verifikasi belum dikonfirmasi di halaman unggah.",
      "RECIPIENT_VERIFICATION_REQUIRED",
    );
  }
  throw new HttpError(
    403,
    result.status === "expired"
      ? "Masa verifikasi nomor dan koneksi (10 menit) sudah habis. Minta kode verifikasi baru."
      : "Verifikasi tidak valid untuk nomor dan koneksi ini. Minta kode verifikasi baru.",
    "RECIPIENT_VERIFICATION_REQUIRED",
  );
}

async function assertStillInClearClipGroup(
  identity: VerifiedRecipientIdentity,
  phone: string,
): Promise<void> {
  try {
    const membership = await checkHermesGroupMembership({
      phone,
      jid: identity.jid,
    });
    if (!membership.member) {
      throw new HttpError(
        403,
        "Nomor ini sudah tidak berada di grup ClearClip. Masuk lagi lewat link undangan sebelum mengunggah.",
        "GROUP_MEMBERSHIP_REQUIRED",
        config.groupInviteUrl
          ? { groupInviteUrl: config.groupInviteUrl }
          : undefined,
      );
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error instanceof HermesBridgeError) {
      throw new HttpError(
        503,
        "Keanggotaan grup belum bisa diperiksa lewat Hermes. Coba lagi beberapa saat lagi.",
        "HERMES_BRIDGE_UNAVAILABLE",
      );
    }
    throw error;
  }
}

function publicJob(job: JobRecord) {
  const group = config.groupMode;
  const deleteWindow =
    config.groupDeleteSeconds % 60 === 0
      ? `${config.groupDeleteSeconds / 60} menit`
      : `${config.groupDeleteSeconds} detik`;
  const messages: Record<string, string> = {
    receiving: "Media sedang diunggah ke server.",
    queued: "Media masuk antrean pemrosesan.",
    processing: "Media sedang diproses.",
    ready: group
      ? "Media selesai diproses, menunggu dikirim ke grup ClearClip."
      : "Media selesai diproses, menunggu dikirim ke WhatsApp.",
    sending: group
      ? "Hasil sedang dikirim ke grup ClearClip lewat Hermes."
      : "Hasil sedang dikirim ke WhatsApp Anda.",
    completed: group
      ? `Media sudah dikirim ke grup ClearClip lewat Hermes dan akan dihapus otomatis dalam ${deleteWindow}.`
      : "Media sudah dikirim ke WhatsApp Anda dan file di server sudah dihapus otomatis.",
    failed: "Media gagal diproses. Silakan unggah ulang.",
  };
  return {
    id: job.id,
    status: job.status,
    mediaType: job.mediaType,
    parts: job.parts,
    durationSeconds: job.durationSeconds,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    message: messages[job.status] ?? "Status tidak diketahui.",
  };
}

async function handleUpload({
  request,
  response,
  store,
  recipientStore,
  direct,
}: {
  request: IncomingMessage;
  response: ServerResponse;
  store: JobStore;
  recipientStore: RecipientStore;
  direct: boolean;
}): Promise<void> {
  const contentType = request.headers["content-type"];
  if (!contentType?.toLowerCase().startsWith("multipart/form-data")) {
    throw new HttpError(415, "Gunakan multipart/form-data.");
  }
  const declared = Number(request.headers["content-length"]);
  const maxBodyBytes =
    Math.max(config.maxInputBytes, config.maxImageBytes) + 2_000_000;
  if (
    Number.isFinite(declared) &&
    declared > maxBodyBytes
  ) {
    throw new HttpError(413, "Ukuran upload melebihi batas server.");
  }
  if (recipientStore.isSendingPaused(config.pauseSendsByDefault)) {
    throw new HttpError(
      503,
      "Pengiriman sedang dijeda oleh admin. Coba lagi nanti.",
      "SENDING_PAUSED",
    );
  }

  const body = await readBody(request, maxBodyBytes);
  let form: FormData;
  try {
    form = await new Request("http://127.0.0.1/api/jobs", {
      method: "POST",
      headers: { "content-type": contentType },
      body: new Blob([Uint8Array.from(body)]),
    }).formData();
  } catch {
    throw new HttpError(400, "Format upload tidak valid.");
  }

  const phoneRaw = form.get("phone");
  const phone = normalizeWhatsAppPhone(
    typeof phoneRaw === "string" ? phoneRaw : "",
  );
  if (!phone) {
    throw new HttpError(
      400,
      "Nomor WhatsApp tidak valid. Contoh: 08123456789 atau +628123456789.",
    );
  }
  const clientIp = direct
    ? directClientIp(request)
    : internalClientIp(request);
  const ipHash = hashClientIp(clientIp);
  if (!ipHash) {
    throw new HttpError(
      400,
      "Alamat koneksi tidak dapat dikenali untuk verifikasi. Muat ulang halaman lalu coba lagi.",
      "CLIENT_IP_REQUIRED",
    );
  }
  const verificationTokenRaw = form.get("verificationToken");
  const verificationToken =
    typeof verificationTokenRaw === "string" ? verificationTokenRaw : "";
  const recipientIdentity = assertRecipientVerified({
    recipientStore,
    phone,
    verificationToken,
    ipHash,
  });
  if (config.groupMode) {
    if (
      !config.groupJid ||
      !config.hermesBridgeToken ||
      !recipientIdentity
    ) {
      throw new HttpError(
        503,
        "Mode grup ClearClip belum dikonfigurasi lengkap di server bot.",
        "GROUP_MODE_NOT_CONFIGURED",
      );
    }
    await assertStillInClearClipGroup(recipientIdentity, phone);
  }

  if (direct) {
    const ticket = form.get("ticket");
    if (typeof ticket !== "string" || ticket.length === 0) {
      throw new HttpError(401, "Tiket upload diperlukan.");
    }
    consumeUploadTicket(ticket, phone);
  }

  const videoEntry = form.get("file") ?? form.get("video");
  if (
    !videoEntry ||
    typeof videoEntry === "string" ||
    typeof (videoEntry as File).arrayBuffer !== "function"
  ) {
    throw new HttpError(400, "Pilih file video atau gambar terlebih dahulu.");
  }
  const file = videoEntry as File;
  const originalName = sanitizeFileName(file.name || "video.mp4");
  const mediaKind = classifyMedia(file.type, originalName);
  if (!mediaKind) {
    throw new HttpError(
      415,
      "Format harus video (MP4, MOV, 3GP, WebM) atau gambar (JPG, PNG, WebP, HEIC).",
    );
  }
  if (file.size <= 0) {
    throw new HttpError(400, "File kosong.");
  }
  const sizeLimit =
    mediaKind === "image" ? config.maxImageBytes : config.maxInputBytes;
  if (file.size > sizeLimit) {
    throw new HttpError(
      413,
      `Ukuran ${mediaKind === "image" ? "gambar" : "video"} melebihi batas ${Math.round(sizeLimit / 1024 / 1024)} MB.`,
    );
  }

  const jobId = randomUUID();
  const jobDir = jobDirectory(jobId);
  await mkdir(jobDir, { recursive: true });
  const inputPath = path.join(
    jobDir,
    `input${
      mediaKind === "image"
        ? extensionForImage(file.type, originalName)
        : extensionForVideo(file.type, originalName)
    }`,
  );

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(inputPath, buffer, { mode: 0o600 });
    const chatJid = phoneToJid(phone);
    const baseMime =
      file.type ||
      (mediaKind === "image" ? "image/jpeg" : "video/mp4");
    let durationSeconds: number | null = null;
    let parts = 1;
    let splitConsent = false;
    let mediaInfo = "";

    if (mediaKind === "image") {
      const probe = await probeImage(inputPath);
      mediaInfo = `${probe.width}x${probe.height}`;
    } else {
      const probe = await probeVideo(inputPath);
      durationSeconds = probe.durationSeconds;
      mediaInfo = `${probe.displayWidth}x${probe.displayHeight}, ${probe.durationSeconds.toFixed(1)} dtk`;
      if (probe.durationSeconds < 0.2) {
        throw new HttpError(400, "Video terlalu pendek untuk diproses.");
      }
      if (
        probe.durationSeconds >
        config.maxVideoDurationSeconds + 0.25
      ) {
        throw new HttpError(
          400,
          `Durasi video ${formatDuration(probe.durationSeconds)} melebihi batas ${config.maxVideoDurationSeconds} detik (maksimal ${config.maxVideoParts} bagian Status).`,
        );
      }
      parts =
        probe.durationSeconds > config.statusSegmentSeconds + 0.25
          ? Math.min(
              config.maxVideoParts,
              Math.ceil(probe.durationSeconds / config.statusSegmentSeconds),
            )
          : 1;
      if (parts > config.maxVideoParts) {
        throw new HttpError(
          400,
          `Video membutuhkan lebih dari ${config.maxVideoParts} bagian Status.`,
        );
      }
      splitConsent = form.get("splitConsent") === "true";
      if (parts > 1 && !splitConsent) {
        throw new HttpError(
          422,
          `Video ${formatDuration(probe.durationSeconds)} lebih dari ${config.statusSegmentSeconds} detik dan akan dibagi menjadi ${parts} bagian. Minta persetujuan pengguna sebelum memproses.`,
          "SPLIT_CONSENT_REQUIRED",
        );
      }
    }

    if (recipientStore.isSendingPaused(config.pauseSendsByDefault)) {
      throw new HttpError(
        503,
        "Pengiriman sedang dijeda oleh admin. Coba lagi nanti.",
        "SENDING_PAUSED",
      );
    }
    const quota = recipientStore.consumeVerifiedUpload({
      phone,
      token: verificationToken,
      ipHash,
      jobId,
      now: Date.now(),
      limit: config.uploadLimitPerVerification,
      globalPerDay: config.uploadLimitPerDayGlobal,
    });
    if (!quota.allowed) {
      const rejectedByGlobal = quota.reason === "global_limit";
      const rejectedByLimit = quota.reason === "upload_limit";
      throw new HttpError(
        rejectedByGlobal || rejectedByLimit ? 429 : 403,
        quotaMessage(quota),
        rejectedByGlobal
          ? "UPLOAD_QUOTA_EXCEEDED"
          : rejectedByLimit
            ? "VERIFICATION_UPLOAD_LIMIT"
            : "RECIPIENT_VERIFICATION_REQUIRED",
        {
          ...(quota.expiresAt ? { expiresAt: quota.expiresAt } : {}),
          ...(quota.remainingUploads !== undefined
            ? { remainingUploads: quota.remainingUploads }
            : {}),
          ...(quota.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: quota.retryAfterSeconds }
            : {}),
        },
      );
    }

    store.createReceivingJob({
      id: jobId,
      messageId: `web:${jobId}`,
      chatJid: config.groupMode ? config.groupJid! : chatJid,
      senderJid: config.groupMode
        ? recipientIdentity!.jid
        : chatJid,
      senderName: config.groupMode
        ? recipientIdentity!.displayName
        : null,
      recipientPhone: config.groupMode ? phone : null,
      mimeType: baseMime,
      source: "web",
      originalName: null,
      mediaType: mediaKind,
      parts,
      splitConsent,
    });
    store.markQueued(
      jobId,
      path.relative(config.storageDir, inputPath),
      baseMime,
      buffer.length,
      durationSeconds,
    );
    console.log(
      `[web] upload ${jobId}: ${mediaKind}, ${mediaInfo}, ${(buffer.length / 1e6).toFixed(1)} MB${parts > 1 ? `, ${parts} bagian` : ""}`,
    );
    sendJson(response, 202, {
      jobId,
      status: "queued",
      mediaType: mediaKind,
      parts,
      verification: {
        expiresAt: quota.expiresAt,
        remainingUploads: quota.remainingUploads,
        limit: config.uploadLimitPerVerification,
      },
    });
  } catch (error) {
    await rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

export async function handleJobsApi({
  request,
  response,
  url,
  store,
  recipientStore,
}: {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  store: JobStore;
  recipientStore: RecipientStore;
}): Promise<boolean> {
  const pathname = url.pathname;
  const isJobs = pathname === "/api/jobs" || pathname.startsWith("/api/jobs/");
  const isAdminUsage = pathname === "/api/admin/usage";
  if (!isJobs && !isAdminUsage) return false;
  const method = request.method ?? "GET";

  try {
    if (!config.internalToken || config.internalToken.length < 16) {
      throw new HttpError(503, "Token API internal bot belum dikonfigurasi.");
    }
    const isDirectUpload =
      method === "POST" && pathname === "/api/jobs/direct";
    if (!isDirectUpload && !isAuthorized(request)) {
      throw new HttpError(401, "Token API internal tidak valid.");
    }

    if (method === "POST" && (pathname === "/api/jobs" || isDirectUpload)) {
      await handleUpload({
        request,
        response,
        store,
        recipientStore,
        direct: isDirectUpload,
      });
      return true;
    }

    const publicMatch = /^\/api\/jobs\/([A-Za-z0-9-]+)$/.exec(pathname);
    if (method === "GET" && publicMatch) {
      const job = store.getJob(publicMatch[1]);
      if (!job || job.source !== "web") {
        throw new HttpError(404, "Job tidak ditemukan.");
      }
      sendJson(response, 200, publicJob(job));
      return true;
    }

    if (method === "GET" && isAdminUsage) {
      sendJson(response, 200, store.getUsageStats());
      return true;
    }

    throw new HttpError(404, "Endpoint tidak ditemukan.");
  } catch (error) {
    if (response.headersSent) {
      response.destroy();
      return true;
    }
    if (error instanceof HttpError) {
      sendJson(response, error.status, {
        error: error.message,
        ...(error.code ? { code: error.code } : {}),
        ...(error.details ?? {}),
      });
    } else if (error instanceof UserFacingError) {
      sendJson(response, 400, { error: error.message });
    } else {
      console.error(`[jobs-api] ${errorMessage(error)}`);
      sendJson(response, 500, { error: "Terjadi kesalahan di server." });
    }
    return true;
  }
}
