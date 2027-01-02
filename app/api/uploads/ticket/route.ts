import {
  BotUnavailableError,
  botBaseUrl,
  botRequest,
  errorText,
  jsonError,
} from "@/lib/bot-api";
import {
  requestIp,
  uploadIpLimiter,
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
      verificationToken?: unknown;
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
    const verificationToken =
      typeof body.verificationToken === "string"
        ? body.verificationToken
        : "";
    if (!verificationToken || verificationToken.length > 512) {
      return Response.json(
        {
          error:
            "Verifikasi nomor WhatsApp diperlukan. Buat kode di halaman unggah, lalu kirim kode itu dari WhatsApp Anda ke Licita.",
          code: "RECIPIENT_VERIFICATION_REQUIRED",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    let statusResponse: Response;
    try {
      statusResponse = await botRequest(
        "/api/recipient/verifications/status",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-clearclip-client-ip": requestIp(request),
          },
          body: JSON.stringify({ phone, verificationToken }),
          signal: AbortSignal.timeout(8000),
        },
      );
    } catch (error) {
      if (error instanceof BotUnavailableError) {
        return jsonError(503, error.message);
      }
      throw error;
    }
    if (!statusResponse.ok) {
      console.error(
        `[api/uploads/ticket] status verifikasi HTTP ${statusResponse.status}`,
      );
      return jsonError(
        503,
        "Status verifikasi nomor belum bisa diperiksa. Coba lagi nanti.",
      );
    }
    const statusData = (await statusResponse.json().catch(() => ({}))) as {
      status?: unknown;
      remainingUploads?: unknown;
    };
    if (statusData.status !== "verified") {
      const message =
        statusData.status === "pending"
          ? "Kode verifikasi belum dikonfirmasi di halaman unggah."
          : statusData.status === "expired"
            ? "Masa verifikasi nomor dan koneksi sudah habis. Minta kode verifikasi baru."
            : "Verifikasi tidak valid untuk nomor dan koneksi ini. Minta kode verifikasi baru.";
      return Response.json(
        { error: message, code: "RECIPIENT_VERIFICATION_REQUIRED" },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (statusData.remainingUploads === 0) {
      return Response.json(
        {
          error:
            "Batas 4 unggahan untuk verifikasi ini sudah tercapai. Tunggu masa verifikasi berakhir lalu minta kode baru.",
          code: "VERIFICATION_UPLOAD_LIMIT",
        },
        { status: 429, headers: { "Cache-Control": "no-store" } },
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
