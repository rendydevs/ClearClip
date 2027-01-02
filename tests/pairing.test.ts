import { describe, expect, it } from "vitest";
import { PairingRequestGate } from "../wa/pairing";

describe("WhatsApp pairing request gate", () => {
  it("waits for the fresh socket's first QR before requesting a code", async () => {
    const calls: string[] = [];
    const gate = new PairingRequestGate(
      {
        requestPairingCode: async (phone) => {
          calls.push(phone);
          return "ABCD1234";
        },
      },
      "628123456789",
    );

    expect(gate.requestIfQr(false)).toBeNull();
    expect(calls).toEqual([]);
    const request = gate.requestIfQr(true);
    expect(request).toBeInstanceOf(Promise);
    await expect(request).resolves.toBe("ABCD1234");
    expect(calls).toEqual(["628123456789"]);
    // A refreshed QR must not trigger a second pairing RPC.
    expect(gate.requestIfQr(true)).toBeNull();
    expect(calls).toEqual(["628123456789"]);
  });

  it("propagates a WhatsApp refusal so the admin can request a new code or use QR", async () => {
    const gate = new PairingRequestGate(
      {
        requestPairingCode: async () => {
          throw new Error("rate-overlimit");
        },
      },
      "628123456789",
    );
    const request = gate.requestIfQr(true);
    await expect(request).rejects.toThrow("rate-overlimit");
    expect(gate.requestIfQr(true)).toBeNull();
  });
});
