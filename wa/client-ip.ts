import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";

function firstHeaderValue(
  value: string | string[] | undefined,
  maxLength = 64,
): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const first = raw.split(",")[0]?.trim();
  if (!first || first.length > maxLength) return null;
  return first;
}

/** Set by the Next.js server on its authenticated request to the bot. */
export function internalClientIp(request: IncomingMessage): string | null {
  return firstHeaderValue(request.headers["x-clearclip-client-ip"]);
}

/**
 * Set by the local reverse proxy (Caddy) on browser traffic. Caddy replaces an
 * incoming X-Forwarded-For from untrusted clients, so a browser cannot pick
 * the IP used for verification binding.
 */
export function directClientIp(request: IncomingMessage): string | null {
  return (
    firstHeaderValue(request.headers["x-forwarded-for"]) ??
    firstHeaderValue(request.headers["x-real-ip"])
  );
}

/** Keep raw client IPs out of the persistent anti-abuse database. */
export function hashClientIp(ip: string | null): string | null {
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex");
}
