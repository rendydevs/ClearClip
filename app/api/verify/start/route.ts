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

    let upstream: Response;
    try {
      upstream = await botRequest("/api/recipient/verifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-clearclip-client-ip": requestIp(request),
        },
        body: JSON.stringify({ phone }),
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (error instanceof BotUnavailableError) {
        return jsonError(503, error.message);
      }
      throw error;
    }
    return relayJson(upstream);
  } catch (error) {
    console.error(`[api/verify/start] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
