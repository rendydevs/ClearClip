import { botBaseUrl, errorText, jsonError } from "@/lib/bot-api";
import {
  requestIp,
  uploadIpLimiter,
  uploadPhoneLimiter,
} from "@/lib/upload-limits";
import { createUploadTicket } from "@/lib/upload-ticket";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function directUploadEnabled(): boolean {
  return (
    process.env.VERCEL === "1" || process.env.CLEARCLIP_DIRECT_UPLOAD === "1"
  );
}

export async function POST(request: Request): Promise<Response> {
  if (!directUploadEnabled()) {
    return jsonError(404, "Upload langsung tidak tersedia di deployment ini.");
  }
  try {
    const ipQuota = uploadIpLimiter.consume(requestIp(request));
    if (!ipQuota.allowed) {
      return jsonError(
        429,
        `Terlalu banyak unggahan dari alamat ini. Coba lagi dalam ${Math.ceil(ipQuota.retryAfterSeconds / 60)} menit.`,
        { "Retry-After": String(ipQuota.retryAfterSeconds) },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      phone?: unknown;
    };
    const phone = normalizeWhatsAppPhone(
      typeof body.phone === "string" ? body.phone : "",
    );
    if (!phone) {
      return jsonError(
        400,
        "Nomor WhatsApp tidak valid. Contoh: 08123456789 atau +628123456789.",
      );
    }

    const phoneQuota = uploadPhoneLimiter.consume(phone);
    if (!phoneQuota.allowed) {
      return jsonError(
        429,
        `Terlalu banyak unggahan untuk nomor ini. Coba lagi dalam ${Math.ceil(phoneQuota.retryAfterSeconds / 60)} menit.`,
        { "Retry-After": String(phoneQuota.retryAfterSeconds) },
      );
    }

    const secret = process.env.CLEARCLIP_INTERNAL_TOKEN;
    if (!secret || secret.length < 16) {
      return jsonError(503, "Token upload belum dikonfigurasi di server.");
    }
    if (!process.env.WA_BOT_URL) {
      return jsonError(
        503,
        "WA_BOT_URL belum dikonfigurasi. Isi dengan URL publik server bot.",
      );
    }
    try {
      const botUrl = new URL(botBaseUrl());
      if (
        process.env.VERCEL === "1" &&
        ["127.0.0.1", "localhost", "::1", "[::1]"].includes(botUrl.hostname)
      ) {
        return jsonError(
          503,
          "WA_BOT_URL masih mengarah ke localhost. Gunakan URL tunnel publik server bot.",
        );
      }
    } catch {
      return jsonError(503, "WA_BOT_URL tidak valid.");
    }

    const { ticket, expiresAt } = createUploadTicket(phone, secret);
    return Response.json(
      {
        ticket,
        uploadUrl: `${botBaseUrl()}/api/jobs/direct`,
        expiresAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(`[api/uploads/ticket] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
