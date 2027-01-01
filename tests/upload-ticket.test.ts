import { describe, expect, it } from "vitest";
import {
  UPLOAD_TICKET_TTL_MS,
  createUploadTicket,
  verifyUploadTicket,
} from "../lib/upload-ticket";

const SECRET = "a-very-long-internal-token-for-ticket-tests";
const PHONE = "628123456789";

describe("upload tickets", () => {
  it("signs a ticket that verifies for the same phone", () => {
    const now = 1_000_000;
    const { ticket, expiresAt } = createUploadTicket(PHONE, SECRET, now);
    expect(expiresAt).toBe(now + UPLOAD_TICKET_TTL_MS);
    const result = verifyUploadTicket({
      ticket,
      phone: PHONE,
      secret: SECRET,
      now: now + 1000,
    });
    expect(result.valid).toBe(true);
    if (result.valid) expect(result.nonce.length).toBeGreaterThanOrEqual(8);
  });

  it("rejects another phone number", () => {
    const { ticket } = createUploadTicket(PHONE, SECRET);
    expect(
      verifyUploadTicket({ ticket, phone: "628111111111", secret: SECRET }),
    ).toEqual({ valid: false, reason: "phone" });
  });

  it("rejects an expired ticket", () => {
    const now = 1_000_000;
    const { ticket } = createUploadTicket(PHONE, SECRET, now);
    expect(
      verifyUploadTicket({
        ticket,
        phone: PHONE,
        secret: SECRET,
        now: now + UPLOAD_TICKET_TTL_MS + 1,
      }),
    ).toEqual({ valid: false, reason: "expired" });
  });

  it("rejects tampered tickets and wrong secrets", () => {
    const { ticket } = createUploadTicket(PHONE, SECRET);
    expect(
      verifyUploadTicket({
        ticket: `${ticket.slice(0, -1)}x`,
        phone: PHONE,
        secret: SECRET,
      }).valid,
    ).toBe(false);
    expect(
      verifyUploadTicket({
        ticket,
        phone: PHONE,
        secret: "another-long-secret-value-123456",
      }).valid,
    ).toBe(false);
    expect(
      verifyUploadTicket({ ticket: "broken", phone: PHONE, secret: SECRET }),
    ).toEqual({ valid: false, reason: "malformed" });
  });
});
