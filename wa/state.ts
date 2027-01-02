export type BotStatus =
  | "starting"
  | "waiting_qr"
  | "waiting_pairing"
  | "connecting"
  | "open"
  | "reconnecting"
  | "replaced"
  | "stopped";

export interface WhatsAppPairingState {
  phone: string;
  code: string;
  createdAt: number;
}

export interface WhatsAppBrandingState {
  status: "idle" | "pending" | "applied" | "failed";
  profilePicture: boolean;
  bio: boolean;
  appliedAt: string | null;
  error: string | null;
}

export interface BotState {
  status: BotStatus;
  qr: string | null;
  qrUpdatedAt: number | null;
  selfName: string | null;
  selfNumber: string | null;
  connectedAt: string | null;
  lastError: string | null;
  lastMessageAt: string | null;
  pairing: WhatsAppPairingState | null;
  branding: WhatsAppBrandingState;
}
