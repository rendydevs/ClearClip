import { describe, expect, it } from "vitest";
import { RateLimiter } from "../lib/rate-limit";

describe("RateLimiter", () => {
  it("allows up to the limit then rejects with a retry window", () => {
    const limiter = new RateLimiter(2, 60_000);
    const start = 1_000_000;
    expect(limiter.consume("ip", start).allowed).toBe(true);
    expect(limiter.consume("ip", start + 10).allowed).toBe(true);
    const blocked = limiter.consume("ip", start + 20);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);
    expect(limiter.consume("other-ip", start).allowed).toBe(true);
  });

  it("starts a new window after reset", () => {
    const limiter = new RateLimiter(1, 1000);
    expect(limiter.consume("k", 0).allowed).toBe(true);
    expect(limiter.consume("k", 500).allowed).toBe(false);
    expect(limiter.consume("k", 1000).allowed).toBe(true);
  });
});
