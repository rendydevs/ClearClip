import {
  BotUnavailableError,
  botRequest,
  errorText,
  jsonError,
  relayJson,
} from "@/lib/bot-api";
import { requestIp } from "@/lib/upload-limits";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      phone?: unknown;
      verificationToken?: unknown;
      code?: unknown;
    };
    const phone = normalizeWhatsAppPhone(
      typeof body.phone === "string" ? body.phone : "",
    );
    const verificationToken =
      typeof body.verificationToken === "string"
        ? body.verificationToken
        : "";
    const code =
      typeof body.code === "string" ? body.code.replace(/\D/g, "") : "";
    if (!phone || !verificationToken || verificationToken.length > 512) {
      return jsonError(400, "Nomor atau token verifikasi tidak valid.");
    }
    if (!/^\d{6}$/.test(code)) {
      return jsonError(400, "Kode verifikasi harus 6 digit angka.");
    }

    let upstream: Response;
    try {
      upstream = await botRequest("/api/recipient/verifications/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-clearclip-client-ip": requestIp(request),
        },
        body: JSON.stringify({ phone, verificationToken, code }),
        signal: AbortSignal.timeout(10000),
      });
    } catch (error) {
      if (error instanceof BotUnavailableError) {
        return jsonError(503, error.message);
      }
      throw error;
    }
    return relayJson(upstream);
  } catch (error) {
    console.error(`[api/verify/confirm] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
