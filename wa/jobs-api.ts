import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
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
import type { QuotaDecision, RecipientStore } from "./recipient-store";
import { verifyUploadTicket } from "../lib/upload-ticket";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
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

function quotaMessage(decision: QuotaDecision): string {
  const wait = formatWait(decision.retryAfterSeconds ?? 60);
  switch (decision.reason) {
    case "cooldown":
      return `Nomor ini baru saja mengunggah. Tunggu ${wait} sebelum mengunggah lagi.`;
    case "phone_limit":
      return `Batas unggahan harian untuk nomor ini sudah tercapai. Coba lagi dalam ${wait}.`;
    case "ip_limit":
      return `Batas unggahan harian dari koneksi ini sudah tercapai. Coba lagi dalam ${wait}.`;
    case "global_limit":
      return `Server sedang mencapai batas unggahan harian. Coba lagi dalam ${wait}.`;
    default:
      return "Batas unggahan sementara tercapai. Coba lagi nanti.";
  }
}

function assertRecipientVerified({
  recipientStore,
  phone,
  verificationToken,
}: {
  recipientStore: RecipientStore;
  phone: string;
  verificationToken: string;
}): void {
  if (!verificationToken || verificationToken.length > 512) {
    throw new HttpError(
      403,
      "Verifikasi nomor WhatsApp diperlukan. Minta kode verifikasi lalu kirim dari nomor tujuan ke bot ClearClip.",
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
  });
  if (result.status === "verified") return;
  if (result.status === "pending") {
    throw new HttpError(
      403,
      "Verifikasi nomor belum selesai. Kirim kode verifikasi dari WhatsApp nomor tujuan ke bot ClearClip.",
      "RECIPIENT_VERIFICATION_REQUIRED",
    );
  }
  throw new HttpError(
    403,
    result.status === "expired"
      ? "Verifikasi nomor sudah kedaluwarsa. Minta kode baru lalu kirim ulang dari WhatsApp nomor tujuan."
      : "Verifikasi nomor tidak valid. Minta kode baru lalu kirim dari WhatsApp nomor tujuan.",
    "RECIPIENT_VERIFICATION_REQUIRED",
  );
}

function publicJob(job: JobRecord) {
  const messages: Record<string, string> = {
    receiving: "Media sedang diunggah ke server.",
    queued: "Media masuk antrean pemrosesan.",
    processing: "Media sedang diproses.",
    ready: "Media selesai diproses, menunggu dikirim ke WhatsApp.",
    sending: "Hasil sedang dikirim ke WhatsApp Anda.",
    completed: "Media sudah dikirim ke WhatsApp Anda.",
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
  const verificationTokenRaw = form.get("verificationToken");
  assertRecipientVerified({
    recipientStore,
    phone,
    verificationToken:
      typeof verificationTokenRaw === "string" ? verificationTokenRaw : "",
  });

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
    const quota = recipientStore.consumeJobQuota({
      phone,
      ipHash: hashClientIp(
        direct
          ? directClientIp(request)
          : internalClientIp(request),
      ),
      jobId,
      now: Date.now(),
      limits: {
        cooldownMs: config.uploadCooldownSeconds * 1000,
        phonePerDay: config.uploadLimitPerDayPhone,
        ipPerDay: config.uploadLimitPerDayIp,
        globalPerDay: config.uploadLimitPerDayGlobal,
      },
    });
    if (!quota.allowed) {
      throw new HttpError(429, quotaMessage(quota), "UPLOAD_QUOTA_EXCEEDED");
    }

    store.createReceivingJob({
      id: jobId,
      messageId: `web:${jobId}`,
      chatJid,
      senderJid: chatJid,
      senderName: null,
      mimeType: baseMime,
      source: "web",
      originalName,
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
    sendJson(response, 202, { jobId, status: "queued", mediaType: mediaKind, parts });
  } catch (error) {
    await rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

function outputForPart(job: JobRecord, part: number): string | null {
  if (!job.outputPath) return null;
  if (part === 1) return job.outputPath;
  if (!job.partsJson) return null;
  try {
    const parsed: unknown = JSON.parse(job.partsJson);
    if (!Array.isArray(parsed)) return null;
    const item = parsed[part - 1] as { outputPath?: unknown } | undefined;
    return item && typeof item.outputPath === "string"
      ? item.outputPath
      : null;
  } catch {
    return null;
  }
}

async function serveAdminFile(
  response: ServerResponse,
  id: string,
  store: JobStore,
  partParam: string | null,
): Promise<void> {
  const job = store.getJob(id);
  if (!job) {
    throw new HttpError(404, "Media tidak ditemukan.");
  }
  const part = Number(partParam ?? "1");
  if (
    !Number.isInteger(part) ||
    part < 1 ||
    part > Math.max(1, job.parts)
  ) {
    throw new HttpError(400, "Nomor bagian tidak valid.");
  }
  const outputRelative = outputForPart(job, part);
  if (!outputRelative) {
    throw new HttpError(404, "File hasil tidak ditemukan.");
  }
  const resolved = path.resolve(config.storageDir, outputRelative);
  const jobsRoot = path.resolve(config.storageDir, "jobs") + path.sep;
  if (!resolved.startsWith(jobsRoot)) {
    throw new HttpError(400, "Path file tidak valid.");
  }
  let info;
  try {
    info = await stat(resolved);
  } catch {
    throw new HttpError(404, "File hasil tidak ditemukan di server.");
  }
  const extension = path.extname(resolved).toLowerCase();
  const mimeType =
    extension === ".png"
      ? "image/png"
      : extension === ".jpg" || extension === ".jpeg"
        ? "image/jpeg"
        : "video/mp4";
  response.writeHead(200, {
    "Content-Type": mimeType,
    "Content-Length": info.size,
    "Content-Disposition": `inline; filename="clearclip-${job.id.slice(0, 8)}-${part}${extension || ".mp4"}"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  createReadStream(resolved)
    .on("error", () => response.destroy())
    .pipe(response);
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
  const isAdmin = pathname.startsWith("/api/admin/jobs");
  if (!isJobs && !isAdmin) return false;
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

    if (method === "GET" && pathname === "/api/admin/jobs") {
      sendJson(response, 200, {
        jobs: store.listRecent(300).map((job) => ({
          ...job,
          canDelete: job.status === "completed" || job.status === "failed",
          hasOutput: Boolean(job.outputPath),
        })),
      });
      return true;
    }

    if (method === "POST" && pathname === "/api/admin/jobs/cleanup") {
      const jobs = store
        .listRecent(500)
        .filter((job) => job.status === "completed" || job.status === "failed");
      let deleted = 0;
      let freedBytes = 0;
      for (const job of jobs) {
        await rm(jobDirectory(job.id), { recursive: true, force: true });
        if (store.deleteJob(job.id)) {
          deleted += 1;
          freedBytes += (job.inputBytes ?? 0) + (job.outputBytes ?? 0);
        }
      }
      sendJson(response, 200, { deleted, freedBytes });
      return true;
    }

    const adminFileMatch =
      /^\/api\/admin\/jobs\/([A-Za-z0-9-]+)\/file$/.exec(pathname);
    if (method === "GET" && adminFileMatch) {
      await serveAdminFile(
        response,
        adminFileMatch[1],
        store,
        url.searchParams.get("part"),
      );
      return true;
    }

    const adminJobMatch = /^\/api\/admin\/jobs\/([A-Za-z0-9-]+)$/.exec(
      pathname,
    );
    if (method === "DELETE" && adminJobMatch) {
      const job = store.getJob(adminJobMatch[1]);
      if (!job) throw new HttpError(404, "Job tidak ditemukan.");
      if (job.status !== "completed" && job.status !== "failed") {
        throw new HttpError(
          409,
          "Job masih antre atau sedang diproses. Tunggu selesai sebelum menghapus.",
        );
      }
      await rm(jobDirectory(job.id), { recursive: true, force: true });
      store.deleteJob(job.id);
      console.log(`[web] job dihapus admin: ${job.id}`);
      sendJson(response, 200, {
        deleted: true,
        id: job.id,
        freedBytes: (job.inputBytes ?? 0) + (job.outputBytes ?? 0),
      });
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
