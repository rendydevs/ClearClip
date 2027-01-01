import { adminAuthError } from "@/lib/admin-auth";
import {
  BotUnavailableError,
  botRequest,
  errorText,
  jsonError,
} from "@/lib/bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const authError = adminAuthError(request);
  if (authError) return authError;
  try {
    const upstream = await botRequest("/api/admin/connection/qr", {
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }
    return new Response(await upstream.arrayBuffer(), {
      status: 200,
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "image/png",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(
        503,
        "Server bot WhatsApp tidak bisa dihubungi. Pastikan bot berjalan dan WA_BOT_URL dapat dijangkau.",
      );
    }
    console.error(`[api/admin/connection/qr] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
