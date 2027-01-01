import { adminAuthError } from "@/lib/admin-auth";
import { BotUnavailableError, botRequest, jsonError } from "@/lib/bot-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const authError = adminAuthError(request);
  if (authError) return authError;
  const { id } = await context.params;
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    return jsonError(400, "ID job tidak valid.");
  }

  const partRaw = new URL(request.url).searchParams.get("part") ?? "1";
  const part = Number(partRaw);
  if (!Number.isInteger(part) || part < 1 || part > 2) {
    return jsonError(400, "Nomor bagian tidak valid.");
  }

  try {
    const upstream = await botRequest(
      `/api/admin/jobs/${id}/file?part=${part}`,
    );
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
    const headers = new Headers({
      "Content-Type":
        upstream.headers.get("content-type") ?? "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition":
        upstream.headers.get("content-disposition") ??
        `inline; filename="clearclip-${id.slice(0, 8)}-${part}"`,
    });
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);
    return new Response(upstream.body, { status: 200, headers });
  } catch (error) {
    if (error instanceof BotUnavailableError) {
      return jsonError(503, error.message);
    }
    console.error("[api/admin/jobs/file] gagal mengambil file.");
    return jsonError(502, "Gagal mengambil file dari bot.");
  }
}
