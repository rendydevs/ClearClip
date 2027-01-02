import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The bot is started with tsx (outside Next.js), so load `.env.local` here too
 * without overriding variables already set in the environment.
 */
function loadLocalEnv(): void {
  const file = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1];
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadLocalEnv();

function intFromEnv(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) return fallback;
  return Math.floor(value);
}

function floatFromEnv(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) return fallback;
  return value;
}

function parseAllowlist(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const projectRoot = process.cwd();
const storageDir = path.resolve(
  projectRoot,
  process.env.WA_STORAGE_DIR || "storage/whatsapp",
);
const statusSegmentSeconds = intFromEnv("WA_STATUS_SEGMENT_SECONDS", 90, 1);
const maxVideoParts = 2;
const configuredMaxDuration = intFromEnv(
  "WA_MAX_DURATION_SECONDS",
  statusSegmentSeconds * maxVideoParts,
  1,
);
const maxVideoDurationSeconds = Math.min(
  configuredMaxDuration,
  statusSegmentSeconds * maxVideoParts,
);
const deliveryMode =
  (process.env.CLEARCLIP_DELIVERY_MODE || "private").trim().toLowerCase() ===
  "group"
    ? "group"
    : "private";
const groupJid = process.env.CLEARCLIP_GROUP_JID?.trim() || null;
const groupInviteUrl =
  process.env.CLEARCLIP_GROUP_INVITE_URL?.trim() || null;
const botNumber =
  (process.env.CLEARCLIP_BOT_NUMBER || "").replace(/\D/g, "") || null;
const hermesBridgeToken =
  process.env.HERMES_BRIDGE_TOKEN?.trim() || null;
const hermesBridgeUrl = (
  process.env.HERMES_BRIDGE_URL || "http://127.0.0.1:3000"
).replace(/\/+$/, "");

export const config = {
  /** Public name shown on the landing page when no WhatsApp account name is available. */
  serverName: process.env.CLEARCLIP_SERVER_NAME?.trim() || "ClearClip",
  deliveryMode,
  groupMode: deliveryMode === "group",
  groupJid,
  groupInviteUrl:
    groupInviteUrl?.startsWith("https://chat.whatsapp.com/")
      ? groupInviteUrl
      : null,
  botNumber,
  groupDeleteSeconds: intFromEnv("CLEARCLIP_GROUP_DELETE_SECONDS", 300, 30),
  hermesBridgeUrl,
  hermesBridgeToken,
  storageDir,
  recipientDbPath: process.env.WA_RECIPIENT_DB
    ? path.resolve(projectRoot, process.env.WA_RECIPIENT_DB)
    : path.join(storageDir, "recipients.sqlite"),
  authDbPath: path.resolve(
    projectRoot,
    process.env.WA_AUTH_DB || ".wa-auth/session.sqlite",
  ),
  panelHost: "127.0.0.1",
  panelPort: intFromEnv("WA_PANEL_PORT", 3999, 1),
  /** WhatsApp Status allows up to 90 seconds per upload (official FAQ). */
  statusSegmentSeconds,
  maxVideoParts,
  maxVideoDurationSeconds,
  maxInputBytes: intFromEnv("WA_MAX_INPUT_MB", 100, 1) * 1024 * 1024,
  maxImageBytes: intFromEnv("WA_MAX_IMAGE_MB", 25, 1) * 1024 * 1024,
  imageMaxLongEdge: intFromEnv("WA_IMAGE_MAX_EDGE", 1920, 512),
  imageUpscaleFloor: intFromEnv("WA_IMAGE_MIN_LONG_EDGE", 1080, 256),
  /** Anti-abuse / recipient verification settings. */
  uploadLimitPerVerification: intFromEnv(
    "UPLOAD_LIMIT_PER_VERIFICATION",
    4,
    1,
  ),
  uploadLimitPerDayGlobal: intFromEnv("UPLOAD_LIMIT_PER_DAY_GLOBAL", 50, 1),
  recipientCodeTtlMs:
    intFromEnv("RECIPIENT_CODE_TTL_MINUTES", 3, 1) * 60_000,
  recipientConsentTtlMs:
    intFromEnv("RECIPIENT_CONSENT_TTL_MINUTES", 10, 1) * 60_000,
  /** Square JPEG used as the WhatsApp profile photo after linking. */
  whatsappProfileImage: path.resolve(
    projectRoot,
    process.env.WA_PROFILE_IMAGE ||
      "public/images/clearclip-whatsapp-profile.jpg",
  ),
  pauseSendsByDefault: ["1", "true"].includes(
    (process.env.CLEARCLIP_PAUSE_SENDS ?? "").trim().toLowerCase(),
  ),
  /** Decimal MB; default leaves margin below the 16 MB video-message cap. */
  targetSizeBytes: Math.floor(
    floatFromEnv("WA_TARGET_SIZE_MB", 15.0, 1) * 1_000_000,
  ),
  hardMaxBytes: Math.floor(
    floatFromEnv("WA_HARD_MAX_SIZE_MB", 15.8, 1) * 1_000_000,
  ),
  minVideoBitrateKbps: intFromEnv("WA_MIN_VIDEO_KBPS", 600, 100),
  maxVideoBitrateKbps: intFromEnv("WA_MAX_VIDEO_KBPS", 8000, 500),
  audioBitrateKbps: intFromEnv("WA_AUDIO_KBPS", 128, 32),
  targetWidth: 1080,
  targetHeight: 1920,
  targetFps: 30,
  x264Preset: process.env.WA_X264_PRESET || "slow",
  encodeTimeoutMs: intFromEnv("WA_ENCODE_TIMEOUT_MIN", 20, 1) * 60_000,
  allowlist: parseAllowlist(process.env.WA_ALLOWLIST),
  ffmpegPath: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobePath: process.env.FFPROBE_PATH || "ffprobe",
  internalToken: process.env.CLEARCLIP_INTERNAL_TOKEN || null,
  masterCrf: intFromEnv("WA_MASTER_CRF", 17, 0),
  masterMaxRate: process.env.WA_MASTER_MAXRATE || "12M",
  masterAudioBitrateKbps: intFromEnv("WA_MASTER_AUDIO_KBPS", 192, 64),
  aiUpscale: (process.env.WA_AI_UPSCALE || "auto").toLowerCase(),
  aiPython: path.resolve(
    projectRoot,
    process.env.WA_AI_PYTHON || ".venv-sr/bin/python",
  ),
  aiScript: path.resolve(
    projectRoot,
    process.env.WA_AI_SCRIPT || "wa/ai/upscale_video.py",
  ),
  aiModel: path.resolve(
    projectRoot,
    process.env.WA_AI_MODEL || ".wa-models/realesr-general-x4v3.pth",
  ),
  aiMaxSeconds: intFromEnv("WA_AI_MAX_SECONDS", 30, 1),
  aiHeightThreshold: intFromEnv("WA_AI_HEIGHT_THRESHOLD", 1000, 1),
  aiTimeoutMs: intFromEnv("WA_AI_TIMEOUT_MIN", 30, 1) * 60_000,
  /** Local QA only: mark ready jobs done without sending anything to WhatsApp. */
  testSkipSend: process.env.WA_TEST_SKIP_SEND === "1",
  /** Hosts allowed to reach the control API through a tunnel (panel stays local). */
  publicHosts: parseAllowlist(process.env.WA_PUBLIC_HOSTS),
  allowedOrigins: parseAllowlist(process.env.CLEARCLIP_ALLOWED_ORIGINS),
};

export type AppConfig = typeof config;
