import { adminAuthError } from "@/lib/admin-auth";
import {
  adminBotUnavailableMessage,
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
    const upstream = await botRequest("/api/admin/sending", {
      signal: AbortSignal.timeout(8000),
    });
    return relayJson(upstream);
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(503, adminBotUnavailableMessage());
    }
    console.error(`[api/admin/sending] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}

export async function POST(request: Request): Promise<Response> {
  const authError = adminAuthError(request);
  if (authError) return authError;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      paused?: unknown;
    };
    if (typeof body.paused !== "boolean") {
      return jsonError(400, "Nilai paused harus boolean.");
    }
    const upstream = await botRequest("/api/admin/sending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: body.paused }),
      signal: AbortSignal.timeout(8000),
    });
    return relayJson(upstream);
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(503, adminBotUnavailableMessage());
    }
    console.error(`[api/admin/sending] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
