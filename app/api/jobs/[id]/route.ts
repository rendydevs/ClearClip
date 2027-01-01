import {
  BotUnavailableError,
  botRequest,
  errorText,
  jsonError,
  relayJson,
} from "@/lib/bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    return jsonError(400, "ID job tidak valid.");
  }
  try {
    const upstream = await botRequest(`/api/jobs/${id}`);
    return relayJson(upstream);
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(503, error.message);
    }
    console.error(`[api/jobs] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
