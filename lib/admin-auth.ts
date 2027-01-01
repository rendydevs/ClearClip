import { createHash, timingSafeEqual } from "node:crypto";

function equalSecret(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Admin panel is disabled unless explicitly enabled in the environment. */
export function isAdminPanelEnabled(): boolean {
  return process.env.ADMIN_PANEL_ENABLED === "true";
}

/**
 * Returns an error Response when the request is not an authenticated admin,
 * or null when it is allowed.
 */
export function adminAuthError(request: Request): Response | null {
  if (!isAdminPanelEnabled()) {
    return Response.json(
      { error: "Not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const expected = process.env.ADMIN_TOKEN;
  if (!expected || expected.length < 16) {
    return Response.json(
      { error: "ADMIN_TOKEN belum dikonfigurasi di server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const authorization = request.headers.get("authorization") ?? "";
  const provided = authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
  if (!provided) {
    return Response.json(
      { error: "Token admin diperlukan." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!equalSecret(provided, expected)) {
    return Response.json(
      { error: "Token admin salah." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }
  return null;
}
