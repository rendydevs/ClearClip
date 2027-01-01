export type BotStatus =
  | "starting"
  | "waiting_qr"
  | "connecting"
  | "open"
  | "reconnecting"
  | "replaced"
  | "stopped";

export interface BotState {
  status: BotStatus;
  qr: string | null;
  qrUpdatedAt: number | null;
  selfName: string | null;
  selfNumber: string | null;
  connectedAt: string | null;
  lastError: string | null;
  lastMessageAt: string | null;
}
