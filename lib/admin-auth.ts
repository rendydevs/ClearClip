import { createHash, timingSafeEqual } from "node:crypto";

function equalSecret(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Admin routes are enabled when explicitly turned on, or automatically when
 * ADMIN_TOKEN is configured (the token still protects every admin API).
 * ADMIN_PANEL_ENABLED=false hides the panel again with a 404.
 */
export function isAdminPanelEnabled(): boolean {
  const flag = process.env.ADMIN_PANEL_ENABLED?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  const token = process.env.ADMIN_TOKEN;
  return Boolean(token && token.length >= 16);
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
