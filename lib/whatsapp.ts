export const HELP_TEXT = [
  "Halo! Kirim video (MP4/MOV/3GP, maks. 90 detik) sebagai video atau dokumen.",
  "Untuk video hingga 180 detik (dibagi dua bagian) atau gambar, gunakan halaman unggah web ClearClip.",
].join("\n");

export const ACK_TEXT =
  "Video diterima. Sedang diproses agar lebih jernih. Hasilnya akan dikirim di chat ini.";

export function normalizePhone(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Accepts `0812...`, `+62 812...`, or `62812...` and returns digits only.
 * Numbers beginning with 0 are treated as Indonesian numbers.
 */
export function normalizeWhatsAppPhone(value: string): string | null {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return digits;
}

export function phoneToJid(phone: string): string {
  return `${phone}@s.whatsapp.net`;
}

/** "628123:4@s.whatsapp.net" -> "628123" */
export function senderNumber(jid: string): string {
  const [user] = jid.split("@");
  return user.split(":")[0] ?? "";
}

/** Removes a device suffix, if any: "628123:4@s.whatsapp.net" -> "628123@s.whatsapp.net" */
export function normalizeJid(jid: string): string {
  const [user, server] = jid.split("@");
  const bareUser = user.split(":")[0] ?? user;
  return server ? `${bareUser}@${server}` : bareUser;
}

export function isDirectChatJid(jid: string): boolean {
  return /@(s\.whatsapp\.net|lid|c\.us)$/i.test(jid);
}

export function isAllowedSender(jid: string, allowlist: string[]): boolean {
  if (allowlist.length === 0) return true;

  const normalized = normalizeJid(jid);
  const digits = normalizePhone(senderNumber(jid));

  return allowlist.some((entry) => {
    const trimmed = entry.trim();
    if (!trimmed) return false;
    if (normalizeJid(trimmed) === normalized) return true;
    return normalizePhone(trimmed) === digits && digits.length > 0;
  });
}

export function phoneCandidatesFromJids(
  jids: Array<string | null | undefined>,
): string[] {
  const phones = new Set<string>();
  for (const jid of jids) {
    if (!jid) continue;
    const [, server] = jid.split("@");
    if (!server || !/^(s\.whatsapp\.net|c\.us)$/i.test(server)) continue;
    const phone = normalizeWhatsAppPhone(senderNumber(jid));
    if (phone) phones.add(phone);
  }
  return [...phones];
}

export type RecipientCommand =
  | { kind: "verify"; code: string }
  | { kind: "stop" }
  | { kind: "resume" };

export function parseRecipientCommand(
  text?: string | null,
): RecipientCommand | null {
  const value = (text ?? "").trim();
  if (/^(stop|berhenti|unsubscribe)$/i.test(value)) return { kind: "stop" };
  if (/^(mulai|start)$/i.test(value)) return { kind: "resume" };
  const verify = /^verifikasi\s+(\d{6})$/i.exec(value);
  if (verify) return { kind: "verify", code: verify[1] };
  return null;
}

export function formatDuration(seconds: number): string {
  const safe =
    Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const minutes = Math.floor(safe / 60);
  const remainder = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export function formatWait(seconds: number): string {
  const safe = Math.max(1, Math.ceil(seconds));
  if (safe >= 3600) return `${Math.ceil(safe / 3600)} jam`;
  if (safe >= 60) return `${Math.ceil(safe / 60)} menit`;
  return `${safe} detik`;
}

/**
 * Fits a two-pass H.264 video bitrate into a byte budget.
 * Sizes are decimal MB because WhatsApp/Meta limits are stated in MB.
 */
export function computeVideoBitrateKbps({
  durationSeconds,
  targetBytes,
  audioKbps,
  maxKbps,
  minKbps,
  overheadFactor = 0.97,
}: {
  durationSeconds: number;
  targetBytes: number;
  audioKbps: number;
  maxKbps: number;
  minKbps: number;
  overheadFactor?: number;
}): number {
  const duration = Math.max(1, durationSeconds);
  const totalKbps = (targetBytes * 8) / 1000 / duration;
  const available = Math.max(
    0,
    (totalKbps - Math.max(0, audioKbps)) * overheadFactor,
  );
  if (!Number.isFinite(available)) return minKbps;
  return Math.max(minKbps, Math.min(maxKbps, Math.floor(available)));
}

export function isVideoLike(
  mimeType?: string | null,
  fileName?: string | null,
): boolean {
  const mime = (mimeType ?? "").toLowerCase();
  if (mime.startsWith("video/")) return true;
  return /\.(mp4|m4v|mov|3gp|webm|mkv)$/i.test(fileName ?? "");
}

export function isHeicLike(
  mimeType?: string | null,
  fileName?: string | null,
): boolean {
  const mime = (mimeType ?? "").toLowerCase();
  if (mime === "image/heic" || mime === "image/heif") return true;
  return /\.(heic|heif)$/i.test(fileName ?? "");
}

export function isImageLike(
  mimeType?: string | null,
  fileName?: string | null,
): boolean {
  const mime = (mimeType ?? "").toLowerCase();
  if (mime === "image/jpeg" || mime === "image/jpg" || mime === "image/png" || mime === "image/webp") {
    return true;
  }
  if (isHeicLike(mimeType, fileName)) return true;
  return /\.(jpe?g|png|webp)$/i.test(fileName ?? "");
}

export type MediaKind = "video" | "image";

export function classifyMedia(
  mimeType?: string | null,
  fileName?: string | null,
): MediaKind | null {
  if (isVideoLike(mimeType, fileName)) return "video";
  if (isImageLike(mimeType, fileName)) return "image";
  return null;
}

export function extensionForVideo(
  mimeType?: string | null,
  fileName?: string | null,
): string {
  const mime = (mimeType ?? "").toLowerCase();
  const name = (fileName ?? "").toLowerCase();

  if (mime.includes("quicktime") || name.endsWith(".mov")) return ".mov";
  if (mime.includes("3gpp") || name.endsWith(".3gp")) return ".3gp";
  if (mime.includes("webm") || name.endsWith(".webm")) return ".webm";
  if (mime.includes("matroska") || name.endsWith(".mkv")) return ".mkv";
  return ".mp4";
}

export function extensionForImage(
  mimeType?: string | null,
  fileName?: string | null,
): string {
  const mime = (mimeType ?? "").toLowerCase();
  const name = (fileName ?? "").toLowerCase();
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  if (mime === "image/heic") return ".heic";
  if (mime === "image/heif") return ".heif";
  if (name.endsWith(".png")) return ".png";
  if (name.endsWith(".webp")) return ".webp";
  if (name.endsWith(".heic")) return ".heic";
  if (name.endsWith(".heif")) return ".heif";
  return ".jpg";
}

export interface MediaPart {
  index: number;
  total: number;
}

function partLine(part?: MediaPart): string | null {
  return part && part.total > 1
    ? `Bagian ${part.index} dari ${part.total}.`
    : null;
}

/** Caption for the smaller chat video that is easy to forward. */
export function buildPreviewCaption(
  durationSeconds: number,
  part?: MediaPart,
): string {
  return [
    partLine(part),
    "Selesai. Video kamu sudah diproses.",
    "Versi ini bisa langsung ditonton atau di-forward ke Status.",
    "File HD juga dikirim sebagai dokumen di chat ini — unduh & simpan ke galeri.",
    `${formatDuration(durationSeconds)} · 1080×1920`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Caption for the high-bitrate master delivered as a WhatsApp document. */
export function buildMasterCaption(
  durationSeconds: number,
  part?: MediaPart,
): string {
  return [
    partLine(part),
    part && part.total > 1
      ? "Unggah bagian ini berurutan ke Status WhatsApp."
      : null,
    "File HD ClearClip — kualitas master.",
    `${formatDuration(durationSeconds)} · 1080×1920 · H.264`,
    "Unduh, simpan ke galeri, lalu unggah ke Status WhatsApp.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildImagePreviewCaption(): string {
  return [
    "Selesai. Gambar kamu sudah diproses.",
    "Simpan gambar ini. File HD juga dikirim sebagai dokumen di chat ini.",
  ].join("\n");
}

export function buildImageMasterCaption(): string {
  return [
    "File HD ClearClip — gambar kualitas master.",
    "Unduh dan simpan ke galeri sebelum diunggah ke Status WhatsApp.",
  ].join("\n");
}
