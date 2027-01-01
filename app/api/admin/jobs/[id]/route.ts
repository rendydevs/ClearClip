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

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const authError = adminAuthError(request);
  if (authError) return authError;
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    return jsonError(400, "ID job tidak valid.");
  }
  try {
    const upstream = await botRequest(`/api/admin/jobs/${id}`, {
      method: "DELETE",
    });
    return relayJson(upstream);
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(503, error.message);
    }
    console.error(`[api/admin/jobs/delete] ${errorText(error)}`);
    return jsonError(500, "Terjadi kesalahan di server.");
  }
}
