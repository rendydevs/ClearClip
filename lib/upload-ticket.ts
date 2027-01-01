import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const UPLOAD_TICKET_TTL_MS = 10 * 60 * 1000;

interface UploadTicketPayload {
  v: 1;
  phone: string;
  exp: number;
  nonce: string;
}

export type UploadTicketCheck =
  | { valid: true; nonce: string; expiresAt: number }
  | {
      valid: false;
      reason: "malformed" | "signature" | "expired" | "phone";
    };

function sign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

/**
 * Short-lived, single-use capability ticket for browser uploads that go
 * straight to the bot API. The bot verifies the HMAC with the shared internal
 * token, so the token itself never leaves the server.
 */
export function createUploadTicket(
  phone: string,
  secret: string,
  now = Date.now(),
): { ticket: string; expiresAt: number } {
  if (secret.length < 16) throw new Error("Ticket secret too short.");
  const payload: UploadTicketPayload = {
    v: 1,
    phone,
    exp: now + UPLOAD_TICKET_TTL_MS,
    nonce: randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return {
    ticket: `${encoded}.${sign(encoded, secret)}`,
    expiresAt: payload.exp,
  };
}

export function verifyUploadTicket({
  ticket,
  phone,
  secret,
  now = Date.now(),
}: {
  ticket: string;
  phone: string;
  secret: string;
  now?: number;
}): UploadTicketCheck {
  if (secret.length < 16) return { valid: false, reason: "signature" };
  const parts = ticket.split(".");
  if (parts.length !== 2) return { valid: false, reason: "malformed" };
  const [encoded, signature] = parts;
  const expected = sign(encoded, secret);
  const provided = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  if (
    provided.length !== wanted.length ||
    !timingSafeEqual(provided, wanted)
  ) {
    return { valid: false, reason: "signature" };
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "malformed" };
  }
  if (!payload || typeof payload !== "object") {
    return { valid: false, reason: "malformed" };
  }
  const data = payload as Partial<UploadTicketPayload>;
  if (
    data.v !== 1 ||
    typeof data.phone !== "string" ||
    typeof data.exp !== "number" ||
    typeof data.nonce !== "string" ||
    data.nonce.length < 8
  ) {
    return { valid: false, reason: "malformed" };
  }
  if (data.exp <= now) return { valid: false, reason: "expired" };
  if (data.phone !== phone) return { valid: false, reason: "phone" };
  return { valid: true, nonce: data.nonce, expiresAt: data.exp };
}
