import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  formatWait,
  normalizeJid,
  normalizeWhatsAppPhone,
} from "../lib/whatsapp";
import { hashClientIp, internalClientIp } from "./client-ip";
import { config } from "./config";
import { errorMessage } from "./errors";
import {
  checkHermesGroupMembership,
  HermesBridgeError,
} from "./hermes-bridge";
import type { RecipientStore } from "./recipient-store";
import type { BotState } from "./state";

const JSON_BODY_LIMIT = 8 * 1024;
const VERIFY_IP_LIMIT = 5;
const VERIFY_IP_WINDOW_MS = 15 * 60_000;
const VERIFY_PHONE_COOLDOWN_MS = 60_000;
const VERIFY_PHONE_LIMIT = 5;
const VERIFY_PHONE_WINDOW_MS = 15 * 60_000;
const VERIFY_GLOBAL_LIMIT = 200;
const VERIFY_GLOBAL_WINDOW_MS = 60 * 60_000;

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

function requireClientIpHash(request: IncomingMessage): string {
  const ipHash = hashClientIp(internalClientIp(request));
  if (!ipHash) {
    throw new HttpError(
      400,
      "Alamat koneksi tidak dapat dikenali. Muat ulang halaman lalu coba lagi.",
      "CLIENT_IP_REQUIRED",
    );
  }
  return ipHash;
}

export function isRecipientApiPath(pathname: string): boolean {
  return (
    pathname === "/api/recipient/verifications" ||
    pathname === "/api/recipient/verifications/confirm" ||
    pathname === "/api/recipient/verifications/inbound" ||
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
  sendVerificationCode,
}: {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  getState: () => BotState;
  recipientStore: RecipientStore;
  sendVerificationCode: (
    phone: string,
    code: string,
    ttlMinutes: number,
  ) => Promise<void>;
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
      if (config.groupMode) {
        if (!config.groupJid || !config.hermesBridgeToken) {
          throw new HttpError(
            503,
            "Mode grup ClearClip belum dikonfigurasi lengkap di server bot.",
            "GROUP_MODE_NOT_CONFIGURED",
          );
        }
        let membership: Awaited<
          ReturnType<typeof checkHermesGroupMembership>
        >;
        try {
          membership = await checkHermesGroupMembership({ phone });
        } catch (error) {
          if (error instanceof HermesBridgeError) {
            throw new HttpError(
              error.status === 409 ? 403 : 503,
              "Grup ClearClip belum bisa diperiksa lewat Hermes. Coba lagi beberapa saat lagi.",
              error.code ?? "HERMES_BRIDGE_UNAVAILABLE",
            );
          }
          throw error;
        }
        if (!membership.member) {
          throw new HttpError(
            403,
            "Nomor ini belum tergabung di grup ClearClip. Masuk lewat link undangan terlebih dahulu, lalu coba lagi.",
            "GROUP_MEMBERSHIP_REQUIRED",
            {
              ...(config.groupInviteUrl
                ? { groupInviteUrl: config.groupInviteUrl }
                : {}),
            },
          );
        }
      }
      const now = Date.now();
      const ipHash = requireClientIpHash(request);
      const activeExpiry = recipientStore.activeVerifiedExpiry({
        phone,
        ipHash,
        now,
      });
      if (activeExpiry) {
        throw new HttpError(
          409,
          "Nomor dan koneksi ini masih terverifikasi. Gunakan kode yang sudah ada, atau tunggu masa verifikasinya habis sebelum meminta kode baru.",
          "VERIFICATION_ACTIVE",
          {
            expiresAt: activeExpiry,
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((activeExpiry - now) / 1000),
            ),
          },
        );
      }

      const phoneCooldown = recipientStore.consumeRateLimit({
        bucket: "verify-phone-cooldown",
        subject: phone,
        limit: 1,
        windowMs: VERIFY_PHONE_COOLDOWN_MS,
        now,
      });
      if (!phoneCooldown.allowed) {
        throw new HttpError(
          429,
          `Kode baru baru saja dibuat untuk nomor ini. Tunggu ${formatWait(phoneCooldown.retryAfterSeconds ?? 60)} sebelum meminta lagi.`,
          "VERIFY_RATE_LIMITED",
          {
            retryAfterSeconds: phoneCooldown.retryAfterSeconds ?? 60,
          },
        );
      }
      const phoneQuota = recipientStore.consumeRateLimit({
        bucket: "verify-phone",
        subject: phone,
        limit: VERIFY_PHONE_LIMIT,
        windowMs: VERIFY_PHONE_WINDOW_MS,
        now,
      });
      if (!phoneQuota.allowed) {
        throw new HttpError(
          429,
          `Terlalu banyak kode diminta untuk nomor ini. Coba lagi dalam ${formatWait(phoneQuota.retryAfterSeconds ?? 60)}.`,
          "VERIFY_RATE_LIMITED",
          {
            retryAfterSeconds: phoneQuota.retryAfterSeconds ?? 60,
          },
        );
      }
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
          {
            retryAfterSeconds: ipQuota.retryAfterSeconds ?? 60,
          },
        );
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
        ipHash,
        now,
        codeTtlMs: config.recipientCodeTtlMs,
        codeStyle: config.groupMode ? "inbound" : "digits",
      });
      if (!config.groupMode) {
        try {
          await sendVerificationCode(
            phone,
            session.code,
            Math.max(1, Math.round(config.recipientCodeTtlMs / 60_000)),
          );
        } catch (error) {
          recipientStore.revokeVerification(session.token);
          console.error(
            `[recipient] gagal mengirim kode verifikasi ke nomor berakhiran ${phone.slice(-4)}: ${errorMessage(error)}`,
          );
          throw new HttpError(
            503,
            "Kode verifikasi gagal dikirim lewat WhatsApp. Coba lagi beberapa saat lagi.",
            "VERIFICATION_SEND_FAILED",
          );
        }
      }
      sendJson(response, 200, {
        verificationToken: session.token,
        expiresAt: session.codeExpiresAt,
        codeTtlSeconds: Math.round(config.recipientCodeTtlMs / 1000),
        resendAfterSeconds: Math.round(VERIFY_PHONE_COOLDOWN_MS / 1000),
        uploadLimit: config.uploadLimitPerVerification,
        deliveryMode: config.deliveryMode,
        ...(config.groupMode
          ? {
              verificationCode: session.code,
              verificationCommand: `VERIFIKASI ${session.code}`,
              waMeUrl: config.botNumber
                ? `https://wa.me/${config.botNumber}?text=${encodeURIComponent(`VERIFIKASI ${session.code}`)}`
                : null,
              botNumber: config.botNumber,
              groupInviteUrl: config.groupInviteUrl,
              deleteAfterSeconds: config.groupDeleteSeconds,
            }
          : {}),
      });
      return true;
    }

    if (pathname === "/api/recipient/verifications/confirm") {
      if (method !== "POST") {
        throw new HttpError(405, "Metode tidak didukung.");
      }
      if (config.groupMode) {
        throw new HttpError(
          410,
          "Verifikasi dilakukan dengan mengirim kode ke WhatsApp Licita, bukan mengetiknya di website.",
          "INBOUND_VERIFICATION_REQUIRED",
        );
      }
      const body = await readJsonBody(request);
      const phone = normalizeWhatsAppPhone(
        typeof body.phone === "string" ? body.phone : "",
      );
      const verificationToken =
        typeof body.verificationToken === "string"
          ? body.verificationToken
          : "";
      const code =
        typeof body.code === "string"
          ? body.code.replace(/\D/g, "")
          : "";
      if (!phone || !verificationToken || verificationToken.length > 512) {
        throw new HttpError(400, "Nomor atau token verifikasi tidak valid.");
      }
      if (!/^\d{6}$/.test(code)) {
        throw new HttpError(400, "Kode verifikasi harus 6 digit angka.");
      }
      const ipHash = requireClientIpHash(request);
      const now = Date.now();
      const result = recipientStore.verifyCode({
        phone,
        token: verificationToken,
        code,
        ipHash,
        now,
        consentTtlMs: config.recipientConsentTtlMs,
        uploadLimit: config.uploadLimitPerVerification,
      });
      if (result.verified) {
        sendJson(response, 200, {
          status: "verified",
          expiresAt: result.expiresAt,
          uploadLimit: config.uploadLimitPerVerification,
          remainingUploads: result.remainingUploads,
        });
        return true;
      }
      switch (result.reason) {
        case "invalid_code":
          throw new HttpError(
            400,
            `Kode verifikasi salah. Sisa percobaan: ${result.attemptsRemaining ?? 0}.`,
            "INVALID_VERIFICATION_CODE",
            { attemptsRemaining: result.attemptsRemaining ?? 0 },
          );
        case "locked":
          throw new HttpError(
            429,
            "Terlalu banyak percobaan kode. Minta kode verifikasi baru.",
            "VERIFICATION_LOCKED",
          );
        case "expired":
          throw new HttpError(
            410,
            "Kode verifikasi sudah kedaluwarsa. Minta kode baru.",
            "VERIFICATION_EXPIRED",
            result.expiresAt ? { expiresAt: result.expiresAt } : undefined,
          );
        case "conflict":
          throw new HttpError(
            409,
            "Nomor dan koneksi ini sudah memiliki verifikasi aktif. Gunakan verifikasi tersebut atau tunggu sampai masa berlakunya habis.",
            "VERIFICATION_ACTIVE",
            result.expiresAt ? { expiresAt: result.expiresAt } : undefined,
          );
        case "ip_mismatch":
          throw new HttpError(
            403,
            "Verifikasi terikat ke koneksi lain. Minta kode baru dari koneksi ini.",
            "RECIPIENT_VERIFICATION_REQUIRED",
          );
        default:
          throw new HttpError(
            403,
            "Sesi verifikasi tidak valid. Minta kode baru.",
            "RECIPIENT_VERIFICATION_REQUIRED",
          );
      }
    }

    if (pathname === "/api/recipient/verifications/inbound") {
      if (method !== "POST") {
        throw new HttpError(405, "Metode tidak didukung.");
      }
      if (!config.groupMode || !config.groupJid) {
        throw new HttpError(
          409,
          "Endpoint verifikasi masuk hanya aktif untuk mode grup.",
          "GROUP_MODE_REQUIRED",
        );
      }
      const body = await readJsonBody(request);
      const code =
        typeof body.code === "string"
          ? body.code.trim().toUpperCase()
          : "";
      const phone = normalizeWhatsAppPhone(
        typeof body.phone === "string" ? body.phone : "",
      );
      const groupJid =
        typeof body.groupJid === "string" ? normalizeJid(body.groupJid) : "";
      const mentionJid =
        typeof body.mentionJid === "string" ? normalizeJid(body.mentionJid) : "";
      if (!phone || !/^[A-Z0-9]{8}$/.test(code)) {
        throw new HttpError(400, "Kode atau nomor verifikasi tidak valid.");
      }
      if (groupJid !== normalizeJid(config.groupJid)) {
        throw new HttpError(
          409,
          "Grup verifikasi tidak cocok dengan konfigurasi server.",
          "GROUP_MISMATCH",
        );
      }
      if (
        body.groupMember !== true ||
        !/^\d+@(?:lid|s\.whatsapp\.net)$/.test(mentionJid)
      ) {
        throw new HttpError(
          403,
          "Nomor pengirim tidak terdeteksi sebagai anggota grup ClearClip.",
          "GROUP_MEMBERSHIP_REQUIRED",
        );
      }
      const displayName =
        typeof body.displayName === "string"
          ? body.displayName
              .replace(/[\u0000-\u001f\u007f]/g, " ")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 80) || null
          : null;
      const result = recipientStore.completeInboundVerification({
        phone,
        code,
        groupJid: normalizeJid(config.groupJid),
        mentionJid,
        displayName,
        now: Date.now(),
        consentTtlMs: config.recipientConsentTtlMs,
        uploadLimit: config.uploadLimitPerVerification,
      });
      if (result.verified) {
        sendJson(response, 200, {
          status: "verified",
          expiresAt: result.expiresAt,
          uploadLimit: config.uploadLimitPerVerification,
          remainingUploads: result.remainingUploads,
        });
        return true;
      }
      switch (result.reason) {
        case "invalid_code":
          throw new HttpError(
            403,
            "Kode verifikasi tidak cocok untuk nomor pengirim ini.",
            "INVALID_VERIFICATION_CODE",
          );
        case "expired":
          throw new HttpError(
            410,
            "Kode verifikasi sudah kedaluwarsa.",
            "VERIFICATION_EXPIRED",
          );
        case "blocked":
          throw new HttpError(
            403,
            "Nomor ini diblokir dari ClearClip.",
            "RECIPIENT_OPTED_OUT",
          );
        case "conflict":
          throw new HttpError(
            409,
            "Nomor ini masih memiliki verifikasi aktif.",
            "VERIFICATION_ACTIVE",
          );
      }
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
      const ipHash = requireClientIpHash(request);
      const status = recipientStore.verificationStatus({
        phone,
        token: verificationToken,
        now: Date.now(),
        ipHash,
        uploadLimit: config.uploadLimitPerVerification,
      });
      const { identity, ...publicStatus } = status;
      sendJson(response, 200, {
        ...publicStatus,
        deliveryMode: config.deliveryMode,
        ...(identity
          ? {
              identity: {
                displayName: identity.displayName,
                groupJid: identity.groupJid,
              },
            }
          : {}),
        ...(config.groupMode
          ? { deleteAfterSeconds: config.groupDeleteSeconds }
          : {}),
      });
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
        ...(error.details ?? {}),
      });
    } else {
      console.error(`[recipient-api] ${errorMessage(error)}`);
      sendJson(response, 500, { error: "Terjadi kesalahan di server." });
    }
    return true;
  }
}
