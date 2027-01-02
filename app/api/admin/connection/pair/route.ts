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
export const maxDuration = 60;

export async function POST(request: Request): Promise<Response> {
  const authError = adminAuthError(request);
  if (authError) return authError;
  try {
    const body = (await request.json().catch(() => ({}))) as {
      phone?: unknown;
    };
    if (typeof body.phone !== "string" || !body.phone.trim()) {
      return jsonError(400, "Nomor WhatsApp baru wajib diisi.");
    }
    const upstream = await botRequest("/api/admin/connection/pair", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: body.phone }),
      signal: AbortSignal.timeout(35000),
    });
    return relayJson(upstream);
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(503, adminBotUnavailableMessage());
    }
    console.error(`[api/admin/connection/pair] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
