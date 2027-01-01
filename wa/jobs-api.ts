import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import {
  extensionForVideo,
  formatDuration,
  isVideoLike,
  normalizeWhatsAppPhone,
  phoneToJid,
} from "../lib/whatsapp";
import { config } from "./config";
import { UserFacingError, errorMessage } from "./errors";
import type { JobRecord, JobStore } from "./job-store";
import { probeVideo } from "./processor";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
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

function publicJob(job: JobRecord) {
  const messages: Record<string, string> = {
    receiving: "Video sedang diunggah ke server.",
    queued: "Video masuk antrean pemrosesan.",
    processing: "Video sedang diproses.",
    ready: "Video selesai diproses, menunggu dikirim ke WhatsApp.",
    sending: "Hasil sedang dikirim ke WhatsApp Anda.",
    completed: "Video sudah dikirim ke WhatsApp Anda.",
    failed: "Video gagal diproses. Silakan unggah ulang.",
  };
  return {
    id: job.id,
    status: job.status,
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
}: {
  request: IncomingMessage;
  response: ServerResponse;
  store: JobStore;
}): Promise<void> {
  const contentType = request.headers["content-type"];
  if (!contentType?.toLowerCase().startsWith("multipart/form-data")) {
    throw new HttpError(415, "Gunakan multipart/form-data.");
  }
  const declared = Number(request.headers["content-length"]);
  if (
    Number.isFinite(declared) &&
    declared > config.maxInputBytes + 2_000_000
  ) {
    throw new HttpError(413, "Ukuran upload melebihi batas server.");
  }

  const body = await readBody(request, config.maxInputBytes + 2_000_000);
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

  const videoEntry = form.get("video");
  if (
    !videoEntry ||
    typeof videoEntry === "string" ||
    typeof (videoEntry as File).arrayBuffer !== "function"
  ) {
    throw new HttpError(400, "Pilih file video terlebih dahulu.");
  }
  const file = videoEntry as File;
  const originalName = sanitizeFileName(file.name || "video.mp4");
  if (!isVideoLike(file.type, originalName)) {
    throw new HttpError(415, "Format video harus MP4, MOV, 3GP, atau WebM.");
  }
  if (file.size <= 0) {
    throw new HttpError(400, "File video kosong.");
  }
  if (file.size > config.maxInputBytes) {
    throw new HttpError(
      413,
      `Ukuran video melebihi batas ${Math.round(config.maxInputBytes / 1024 / 1024)} MB.`,
    );
  }

  const jobId = randomUUID();
  const jobDir = jobDirectory(jobId);
  await mkdir(jobDir, { recursive: true });
  const inputPath = path.join(
    jobDir,
    `input${extensionForVideo(file.type, originalName)}`,
  );

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(inputPath, buffer, { mode: 0o600 });
    const probe = await probeVideo(inputPath);
    if (probe.durationSeconds < 0.2) {
      throw new HttpError(400, "Video terlalu pendek untuk diproses.");
    }
    if (probe.durationSeconds > config.maxDurationSeconds + 0.25) {
      throw new HttpError(
        400,
        `Durasi video ${formatDuration(probe.durationSeconds)} melebihi batas ${config.maxDurationSeconds} detik.`,
      );
    }

    const chatJid = phoneToJid(phone);
    store.createReceivingJob({
      id: jobId,
      messageId: `web:${jobId}`,
      chatJid,
      senderJid: chatJid,
      senderName: null,
      mimeType: file.type || "video/mp4",
      source: "web",
      originalName,
    });
    store.markQueued(
      jobId,
      path.relative(config.storageDir, inputPath),
      file.type || "video/mp4",
      buffer.length,
      probe.durationSeconds,
    );
    console.log(
      `[web] upload ${jobId}: ${probe.displayWidth}x${probe.displayHeight}, ${probe.durationSeconds.toFixed(1)} dtk, ${(buffer.length / 1e6).toFixed(1)} MB`,
    );
    sendJson(response, 202, { jobId, status: "queued" });
  } catch (error) {
    await rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

async function serveAdminVideo(
  response: ServerResponse,
  id: string,
  store: JobStore,
): Promise<void> {
  const job = store.getJob(id);
  if (!job || !job.outputPath) {
    throw new HttpError(404, "Video tidak ditemukan.");
  }
  const resolved = path.resolve(config.storageDir, job.outputPath);
  const jobsRoot = path.resolve(config.storageDir, "jobs") + path.sep;
  if (!resolved.startsWith(jobsRoot)) {
    throw new HttpError(400, "Path video tidak valid.");
  }
  let info;
  try {
    info = await stat(resolved);
  } catch {
    throw new HttpError(404, "File video tidak ditemukan di server.");
  }
  response.writeHead(200, {
    "Content-Type": "video/mp4",
    "Content-Length": info.size,
    "Content-Disposition": `inline; filename="clearclip-${job.id.slice(0, 8)}.mp4"`,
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
}: {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  store: JobStore;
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
    if (!isAuthorized(request)) {
      throw new HttpError(401, "Token API internal tidak valid.");
    }

    if (method === "POST" && pathname === "/api/jobs") {
      await handleUpload({ request, response, store });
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

    const adminVideoMatch =
      /^\/api\/admin\/jobs\/([A-Za-z0-9-]+)\/video$/.exec(pathname);
    if (method === "GET" && adminVideoMatch) {
      await serveAdminVideo(response, adminVideoMatch[1], store);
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
      sendJson(response, error.status, { error: error.message });
    } else if (error instanceof UserFacingError) {
      sendJson(response, 400, { error: error.message });
    } else {
      console.error(`[jobs-api] ${errorMessage(error)}`);
      sendJson(response, 500, { error: "Terjadi kesalahan di server." });
    }
    return true;
  }
}
