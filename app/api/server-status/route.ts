import { botRequest, errorText } from "@/lib/bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface BotConnectionResponse {
  connection?: {
    status?: unknown;
    selfName?: unknown;
    qrAvailable?: unknown;
  };
}

function fallbackStatus() {
  return {
    online: false,
    status: "unreachable",
    serverName: process.env.CLEARCLIP_SERVER_NAME?.trim() || "ClearClip",
    accountName: null,
    qrRequired: false,
    checkedAt: new Date().toISOString(),
  };
}

function noStoreJson(payload: unknown): Response {
  return Response.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(): Promise<Response> {
  try {
    const upstream = await botRequest("/api/admin/connection", {
      signal: AbortSignal.timeout(4000),
    });
    if (!upstream.ok) {
      console.error(`[api/server-status] bot HTTP ${upstream.status}`);
      return noStoreJson(fallbackStatus());
    }
    const payload = (await upstream.json()) as BotConnectionResponse;
    const connection = payload.connection ?? {};
    const status =
      typeof connection.status === "string" ? connection.status : "unknown";
    return noStoreJson({
      online: status === "open",
      status,
      serverName: process.env.CLEARCLIP_SERVER_NAME?.trim() || "ClearClip",
      accountName:
        typeof connection.selfName === "string" ? connection.selfName : null,
      qrRequired: Boolean(connection.qrAvailable),
      checkedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error(`[api/server-status] ${errorText(error)}`);
    return noStoreJson(fallbackStatus());
  }
}
