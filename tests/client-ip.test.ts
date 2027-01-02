import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { directClientIp, internalClientIp } from "../wa/client-ip";

function requestWith(headers: Record<string, string>): IncomingMessage {
  return { headers } as unknown as IncomingMessage;
}

describe("bot client IP headers", () => {
  it("uses the IP set by the Next.js server for internal proxy requests", () => {
    const request = requestWith({
      "x-clearclip-client-ip": "203.0.113.8",
      "x-forwarded-for": "198.51.100.1",
    });
    expect(internalClientIp(request)).toBe("203.0.113.8");
  });

  it("uses Caddy's X-Forwarded-For for direct browser uploads", () => {
    const request = requestWith({
      "x-forwarded-for": "203.0.113.8, 127.0.0.1",
    });
    expect(directClientIp(request)).toBe("203.0.113.8");
  });

  it("falls back to X-Real-IP and ignores spoofable CF headers", () => {
    const request = requestWith({
      "x-real-ip": "203.0.113.9",
      "cf-connecting-ip": "1.1.1.1",
    });
    expect(directClientIp(request)).toBe("203.0.113.9");
  });
});
