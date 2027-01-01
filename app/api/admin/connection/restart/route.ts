import { adminAuthError } from "@/lib/admin-auth";
import {
  BotUnavailableError,
  botRequest,
  errorText,
  jsonError,
  relayJson,
} from "@/lib/bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const authError = adminAuthError(request);
  if (authError) return authError;
  try {
    const upstream = await botRequest("/api/admin/connection/restart", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
    });
    return relayJson(upstream);
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(
        503,
        "Server bot WhatsApp tidak bisa dihubungi. Pastikan bot berjalan dan WA_BOT_URL dapat dijangkau.",
      );
    }
    console.error(`[api/admin/connection/restart] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
