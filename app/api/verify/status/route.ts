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
    };
    const phone = normalizeWhatsAppPhone(
      typeof body.phone === "string" ? body.phone : "",
    );
    const verificationToken =
      typeof body.verificationToken === "string"
        ? body.verificationToken
        : "";
    if (!phone || !verificationToken || verificationToken.length > 512) {
      return jsonError(400, "Nomor atau token verifikasi tidak valid.");
    }

    let upstream: Response;
    try {
      upstream = await botRequest(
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
    return relayJson(upstream);
  } catch (error) {
    console.error(`[api/verify/status] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
