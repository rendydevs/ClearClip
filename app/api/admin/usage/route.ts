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

export async function GET(request: Request): Promise<Response> {
  const authError = adminAuthError(request);
  if (authError) return authError;
  try {
    const upstream = await botRequest("/api/admin/usage");
    return relayJson(upstream);
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(503, error.message);
    }
    console.error(`[api/admin/usage] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
