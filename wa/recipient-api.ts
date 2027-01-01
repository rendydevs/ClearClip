import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { formatWait, normalizeWhatsAppPhone } from "../lib/whatsapp";
import { hashClientIp, internalClientIp } from "./client-ip";
import { config } from "./config";
import { errorMessage } from "./errors";
import type { RecipientStore } from "./recipient-store";
import type { BotState } from "./state";

const JSON_BODY_LIMIT = 8 * 1024;
const VERIFY_IP_LIMIT = 5;
const VERIFY_IP_WINDOW_MS = 15 * 60_000;
const VERIFY_GLOBAL_LIMIT = 200;
const VERIFY_GLOBAL_WINDOW_MS = 60 * 60_000;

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

async function readJsonBody(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const rawChunk of request) {
    const chunk = Buffer.isBuffer(rawChunk)
      ? rawChunk
      : Buffer.from(rawChunk as Uint8Array);
    total += chunk.length;
    if (total > JSON_BODY_LIMIT) {
      throw new HttpError(413, "Body permintaan terlalu besar.");
    }
    chunks.push(chunk);
  }
  try {
    const payload: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("not an object");
    }
    return payload as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Body JSON tidak valid.");
  }
}

function sendingState(recipientStore: RecipientStore) {
  return {
    sendingPaused: recipientStore.isSendingPaused(config.pauseSendsByDefault),
    forcedByEnv: config.pauseSendsByDefault,
  };
}

export function isRecipientApiPath(pathname: string): boolean {
  return (
    pathname === "/api/recipient/verifications" ||
    pathname === "/api/recipient/verifications/status" ||
    pathname === "/api/admin/sending"
  );
}

export async function handleRecipientApi({
  request,
  response,
  url,
  getState,
  recipientStore,
}: {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  getState: () => BotState;
  recipientStore: RecipientStore;
}): Promise<boolean> {
  const pathname = url.pathname;
  if (!isRecipientApiPath(pathname)) return false;
  const method = request.method ?? "GET";

  try {
    if (!config.internalToken || config.internalToken.length < 16) {
      throw new HttpError(503, "Token API internal bot belum dikonfigurasi.");
    }
    if (!isAuthorized(request)) {
      throw new HttpError(401, "Token API internal tidak valid.");
    }

    if (pathname === "/api/recipient/verifications") {
      if (method !== "POST") {
        throw new HttpError(405, "Metode tidak didukung.");
      }
      const body = await readJsonBody(request);
      const phone = normalizeWhatsAppPhone(
        typeof body.phone === "string" ? body.phone : "",
      );
      if (!phone) {
        throw new HttpError(
          400,
          "Nomor WhatsApp tidak valid. Contoh: 08123456789 atau +628123456789.",
        );
      }
      const state = getState();
      if (state.status !== "open" || !state.selfNumber) {
        throw new HttpError(
          503,
          "Bot WhatsApp belum terhubung. Coba lagi beberapa saat lagi.",
        );
      }
      if (recipientStore.isBlockedPhone(phone)) {
        throw new HttpError(
          403,
          "Nomor ini sudah berhenti menerima pesan ClearClip. Balas MULAI ke bot untuk mengaktifkan kembali.",
        );
      }
      if (recipientStore.isSendingPaused(config.pauseSendsByDefault)) {
        throw new HttpError(
          503,
          "Pengiriman sedang dijeda oleh admin. Coba lagi nanti.",
        );
      }

      const now = Date.now();
      const ipHash = hashClientIp(internalClientIp(request));
      if (ipHash) {
        const ipQuota = recipientStore.consumeRateLimit({
          bucket: "verify-ip",
          subject: ipHash,
          limit: VERIFY_IP_LIMIT,
          windowMs: VERIFY_IP_WINDOW_MS,
          now,
        });
        if (!ipQuota.allowed) {
          throw new HttpError(
            429,
            `Terlalu banyak permintaan verifikasi dari koneksi ini. Coba lagi dalam ${formatWait(ipQuota.retryAfterSeconds ?? 60)}.`,
            "VERIFY_RATE_LIMITED",
          );
        }
      }
      const globalQuota = recipientStore.consumeRateLimit({
        bucket: "verify-global",
        subject: "all",
        limit: VERIFY_GLOBAL_LIMIT,
        windowMs: VERIFY_GLOBAL_WINDOW_MS,
        now,
      });
      if (!globalQuota.allowed) {
        throw new HttpError(
          429,
          "Server sedang membatasi permintaan verifikasi. Coba lagi beberapa saat lagi.",
          "VERIFY_RATE_LIMITED",
        );
      }

      const session = recipientStore.createVerification({
        phone,
        now,
        codeTtlMs: config.recipientCodeTtlMs,
      });
      const waMeUrl = `https://wa.me/${state.selfNumber}?text=${encodeURIComponent(
        `VERIFIKASI ${session.code}`,
      )}`;
      sendJson(response, 200, {
        verificationToken: session.token,
        code: session.code,
        expiresAt: session.codeExpiresAt,
        botNumber: state.selfNumber,
        waMeUrl,
      });
      return true;
    }

    if (pathname === "/api/recipient/verifications/status") {
      if (method !== "POST") {
        throw new HttpError(405, "Metode tidak didukung.");
      }
      const body = await readJsonBody(request);
      const phone = normalizeWhatsAppPhone(
        typeof body.phone === "string" ? body.phone : "",
      );
      const verificationToken =
        typeof body.verificationToken === "string"
          ? body.verificationToken
          : "";
      if (!phone || !verificationToken) {
        throw new HttpError(400, "Nomor atau token verifikasi tidak valid.");
      }
      sendJson(
        response,
        200,
        recipientStore.verificationStatus({
          phone,
          token: verificationToken,
          now: Date.now(),
        }),
      );
      return true;
    }

    if (pathname === "/api/admin/sending") {
      if (method === "GET") {
        sendJson(response, 200, sendingState(recipientStore));
        return true;
      }
      if (method !== "POST") {
        throw new HttpError(405, "Metode tidak didukung.");
      }
      const body = await readJsonBody(request);
      if (typeof body.paused !== "boolean") {
        throw new HttpError(400, "Nilai paused harus boolean.");
      }
      if (body.paused === false && config.pauseSendsByDefault) {
        throw new HttpError(
          409,
          "CLEARCLIP_PAUSE_SENDS aktif di environment. Hapus variabel itu dan restart bot untuk melanjutkan pengiriman.",
        );
      }
      recipientStore.setSendingPaused(body.paused, Date.now());
      console.log(
        `[recipient] pengiriman hasil ${body.paused ? "dijeda" : "dilanjutkan"}`,
      );
      sendJson(response, 200, sendingState(recipientStore));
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
    } else {
      console.error(`[recipient-api] ${errorMessage(error)}`);
      sendJson(response, 500, { error: "Terjadi kesalahan di server." });
    }
    return true;
  }
}
