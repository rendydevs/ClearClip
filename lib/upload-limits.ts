import { RateLimiter } from "@/lib/rate-limit";

function limitFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export const uploadIpLimiter = new RateLimiter(
  limitFromEnv("UPLOAD_LIMIT_PER_HOUR_IP", 30),
  60 * 60 * 1000,
);

export const uploadPhoneLimiter = new RateLimiter(
  limitFromEnv("UPLOAD_LIMIT_PER_HOUR_PHONE", 10),
  60 * 60 * 1000,
);

export function requestIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return (
    forwarded?.split(",")[0] ??
    request.headers.get("x-real-ip") ??
    "local"
  ).trim();
}
