/** How long the admin waits for a fresh socket to emit its first QR event. */
export const PAIRING_READY_TIMEOUT_MS = 25_000;

export interface PairingSocket {
  requestPairingCode: (phone: string) => Promise<string>;
}

/**
 * Baileys requires the first `qr` from a fresh socket before a pairing code
 * may be requested. This gate guarantees the call happens only then, and only
 * once even when WhatsApp refreshes its QR while the request is in flight.
 */
export class PairingRequestGate {
  private requested = false;

  constructor(
    private readonly socket: PairingSocket,
    private readonly phone: string,
  ) {}

  requestIfQr(hasQr: boolean): Promise<string> | null {
    if (!hasQr || this.requested) return null;
    this.requested = true;
    return this.socket.requestPairingCode(this.phone);
  }
}
