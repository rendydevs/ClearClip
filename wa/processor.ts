import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { config } from "./config";
import { UserFacingError, errorMessage } from "./errors";
import { computeVideoBitrateKbps } from "../lib/whatsapp";

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  disposition?: { attached_pic?: number };
  side_data_list?: Array<{ rotation?: number | string }>;
  tags?: Record<string, string>;
}

interface ProbeJson {
  streams?: ProbeStream[];
  format?: { duration?: string; format_name?: string };
}

export interface VideoProbe {
  durationSeconds: number;
  width: number;
  height: number;
  displayWidth: number;
  displayHeight: number;
  rotation: number;
  fps: number;
  videoCodec: string;
  hasAudio: boolean;
  audioCodec: string | null;
  formatName: string;
}

export interface ProcessVideoOptions {
  inputPath: string;
  workDir: string;
  outputPath: string;
  /** Start offset in the original input (for splitting long videos). */
  startSeconds?: number;
  /** Length of this output segment. Defaults to the remaining duration. */
  segmentDurationSeconds?: number;
}

export interface ProcessVideoResult {
  /** High-quality master (1080x1920), stored on the server and sent as a document. */
  outputPath: string;
  outputBytes: number;
  /** Smaller chat video (<= budget) for the WhatsApp video message. */
  sendPath: string;
  sendBytes: number;
  videoKbps: number;
  durationSeconds: number;
  input: VideoProbe;
  output: VideoProbe;
  preview: VideoProbe;
  attempts: number;
  elapsedMs: number;
  aiUpscaled: boolean;
}

function tail(text: string, lines = 6): string {
  return text.trim().split(/\r?\n/).slice(-lines).join(" | ");
}

function runCommand(
  command: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve({ stdout, stderr });
    };

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(
        new Error(
          `${path.basename(command)} melewati batas waktu ${Math.round(timeoutMs / 1000)} detik.`,
        ),
      );
    }, timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => {
      stdout = (stdout + chunk.toString()).slice(-4_000_000);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4_000_000);
    });
    child.on("error", (error) => finish(error));
    child.on("close", (code, signal) => {
      if (code === 0) {
        finish();
        return;
      }
      const reason = code ?? signal ?? "?";
      finish(
        new Error(
          `${path.basename(command)} gagal (exit ${reason}): ${tail(stderr)}`,
        ),
      );
    });
  });
}

function parseFraction(value: string | undefined): number {
  if (!value) return 0;
  const [numerator, denominator] = value.split("/").map(Number);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator)) return 0;
  if (denominator === 0) return 0;
  return numerator / denominator;
}

function doubleRate(value: string): string {
  if (!value.endsWith("M")) return value;
  const number = Number(value.slice(0, -1));
  if (!Number.isFinite(number)) return value;
  return `${number * 2}M`;
}

export async function checkFfmpeg(): Promise<void> {
  try {
    await runCommand(config.ffmpegPath, ["-version"], 15_000);
    await runCommand(config.ffprobePath, ["-version"], 15_000);
  } catch (error) {
    throw new Error(
      `FFmpeg/FFprobe tidak tersedia atau tidak bisa dijalankan. Pasang dulu (macOS: brew install ffmpeg). Detail: ${errorMessage(error)}`,
    );
  }
}

export async function probeVideo(filePath: string): Promise<VideoProbe> {
  let stdout = "";
  try {
    const result = await runCommand(
      config.ffprobePath,
      [
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      60_000,
    );
    stdout = result.stdout;
  } catch (error) {
    console.warn(`[video] ffprobe gagal: ${errorMessage(error)}`);
    throw new UserFacingError(
      "File tidak bisa dibaca sebagai video. Kirim video MP4, MOV, atau 3GP yang valid.",
    );
  }

  let parsed: ProbeJson;
  try {
    parsed = JSON.parse(stdout) as ProbeJson;
  } catch {
    throw new UserFacingError("File tidak bisa dibaca sebagai video.");
  }

  const video = parsed.streams?.find(
    (stream) =>
      stream.codec_type === "video" && stream.disposition?.attached_pic !== 1,
  );
  if (!video || !video.width || !video.height) {
    throw new UserFacingError(
      "File tidak berisi video yang valid. Kirim video MP4, MOV, atau 3GP.",
    );
  }

  let durationSeconds = 0;
  for (const candidate of [parsed.format?.duration, video.duration]) {
    const value = Number(candidate);
    if (Number.isFinite(value) && value > 0) {
      durationSeconds = value;
      break;
    }
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new UserFacingError("Durasi video tidak terbaca.");
  }

  let rotation = 0;
  const sideRotation = video.side_data_list?.find(
    (entry) => entry.rotation !== undefined,
  )?.rotation;
  if (sideRotation !== undefined) rotation = Number(sideRotation) || 0;
  if (!rotation && video.tags?.rotate) {
    rotation = Number(video.tags.rotate) || 0;
  }
  rotation = ((Math.round(rotation) % 360) + 360) % 360;
  const swapped = rotation === 90 || rotation === 270;

  const audio = parsed.streams?.find(
    (stream) => stream.codec_type === "audio",
  );

  return {
    durationSeconds,
    width: video.width,
    height: video.height,
    displayWidth: swapped ? video.height : video.width,
    displayHeight: swapped ? video.width : video.height,
    rotation,
    fps: parseFraction(video.avg_frame_rate ?? video.r_frame_rate),
    videoCodec: video.codec_name ?? "unknown",
    hasAudio: Boolean(audio),
    audioCodec: audio?.codec_name ?? null,
    formatName: parsed.format?.format_name ?? "unknown",
  };
}

/**
 * Restoration-first filter: light temporal denoise based on source resolution,
 * Lanczos resampling into a vertical 9:16 canvas (letterbox, never cropped),
 * then contrast-adaptive sharpening instead of an aggressive unsharp mask.
 */
export function buildVideoFilter(probe: VideoProbe): string {
  const pixels = probe.displayWidth * probe.displayHeight;
  const denoise =
    pixels >= 1_500_000
      ? "hqdn3d=1:1:2:2"
      : pixels >= 700_000
        ? "hqdn3d=1.5:1:3:2"
        : "hqdn3d=2:1.5:4:3";
  const sharpen = pixels >= 700_000 ? "cas=0.35" : "cas=0.5";

  return [
    `fps=${config.targetFps}`,
    denoise,
    `scale=${config.targetWidth}:${config.targetHeight}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`,
    `pad=${config.targetWidth}:${config.targetHeight}:(ow-iw)/2:(oh-ih)/2:color=black`,
    sharpen,
    "format=yuv420p",
  ].join(",");
}

async function cleanupPassLogs(workDir: string): Promise<void> {
  try {
    const entries = await readdir(workDir);
    await Promise.all(
      entries
        .filter((entry) => entry.startsWith("ffmpeg-pass"))
        .map((entry) =>
          unlink(path.join(workDir, entry)).catch(() => undefined),
        ),
    );
  } catch {
    // Best-effort cleanup only.
  }
}

function aiDependenciesAvailable(): boolean {
  return (
    existsSync(config.aiPython) &&
    existsSync(config.aiScript) &&
    existsSync(config.aiModel)
  );
}

async function encodeMasterWithFfmpeg({
  inputPath,
  outputPath,
  filter,
  hasAudio,
  timeLimitSeconds,
  startSeconds,
}: {
  inputPath: string;
  outputPath: string;
  filter: string;
  hasAudio: boolean;
  timeLimitSeconds: number;
  startSeconds: number;
}): Promise<void> {
  const args = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...(startSeconds > 0.01 ? ["-ss", startSeconds.toFixed(3)] : []),
    "-i",
    inputPath,
    "-vf",
    filter,
    "-map",
    "0:v:0",
    "-c:v",
    "libx264",
    "-preset",
    config.x264Preset,
    "-crf",
    String(config.masterCrf),
    "-profile:v",
    "high",
    "-level",
    "4.1",
    "-pix_fmt",
    "yuv420p",
    "-maxrate",
    config.masterMaxRate,
    "-bufsize",
    doubleRate(config.masterMaxRate),
    "-r",
    String(config.targetFps),
    "-fps_mode",
    "cfr",
    "-g",
    String(config.targetFps * 2),
  ];

  if (hasAudio) {
    args.push(
      "-map",
      "0:a:0",
      "-c:a",
      "aac",
      "-b:a",
      `${config.masterAudioBitrateKbps}k`,
      "-ac",
      "2",
      "-ar",
      "48000",
    );
  } else {
    args.push("-an");
  }

  args.push(
    "-map_metadata",
    "-1",
    "-movflags",
    "+faststart",
    "-t",
    String(timeLimitSeconds),
    outputPath,
  );

  await runCommand(config.ffmpegPath, args, config.encodeTimeoutMs);
}

async function encodeMasterWithAi({
  inputPath,
  outputPath,
  probe,
  timeLimitSeconds,
  startSeconds,
}: {
  inputPath: string;
  outputPath: string;
  probe: VideoProbe;
  timeLimitSeconds: number;
  startSeconds: number;
}): Promise<void> {
  await runCommand(
    config.aiPython,
    [
      config.aiScript,
      "--input",
      inputPath,
      "--output",
      outputPath,
      "--model",
      config.aiModel,
      "--width",
      String(probe.displayWidth),
      "--height",
      String(probe.displayHeight),
      "--fps",
      String(config.targetFps),
      "--duration",
      String(timeLimitSeconds),
      "--start",
      String(startSeconds),
      "--audio",
      probe.hasAudio ? "1" : "0",
      "--ffmpeg",
      config.ffmpegPath,
      "--target-width",
      String(config.targetWidth),
      "--target-height",
      String(config.targetHeight),
      "--crf",
      String(config.masterCrf),
      "--preset",
      config.x264Preset,
      "--audio-kbps",
      String(config.masterAudioBitrateKbps),
      "--maxrate",
      config.masterMaxRate,
    ],
    config.aiTimeoutMs,
  );
}

async function encodePreview({
  masterPath,
  outputPath,
  workDir,
  videoKbps,
  hasAudio,
  timeLimitSeconds,
}: {
  masterPath: string;
  outputPath: string;
  workDir: string;
  videoKbps: number;
  hasAudio: boolean;
  timeLimitSeconds: number;
}): Promise<void> {
  const passLog = path.join(workDir, "ffmpeg-pass");
  const common = [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    masterPath,
    "-map",
    "0:v:0",
    "-c:v",
    "libx264",
    "-preset",
    config.x264Preset,
    "-profile:v",
    "main",
    "-level",
    "4.0",
    "-pix_fmt",
    "yuv420p",
    "-bf",
    "0",
    "-r",
    String(config.targetFps),
    "-fps_mode",
    "cfr",
    "-g",
    String(config.targetFps * 2),
    "-b:v",
    `${videoKbps}k`,
    "-maxrate",
    `${Math.round(videoKbps * 1.1)}k`,
    "-bufsize",
    `${Math.round(videoKbps * 2)}k`,
    "-passlogfile",
    passLog,
    "-t",
    String(timeLimitSeconds),
  ];

  await runCommand(
    config.ffmpegPath,
    [...common, "-pass", "1", "-an", "-f", "null", "/dev/null"],
    config.encodeTimeoutMs,
  );

  const audioArgs = hasAudio
    ? [
        "-map",
        "0:a:0",
        "-c:a",
        "aac",
        "-b:a",
        `${config.audioBitrateKbps}k`,
        "-ac",
        "2",
        "-ar",
        "48000",
      ]
    : ["-an"];

  await runCommand(
    config.ffmpegPath,
    [
      ...common,
      "-pass",
      "2",
      ...audioArgs,
      "-map_metadata",
      "-1",
      "-movflags",
      "+faststart",
      outputPath,
    ],
    config.encodeTimeoutMs,
  );
}

function assertMaster(output: VideoProbe): void {
  if (output.videoCodec !== "h264") {
    throw new Error(`Encoder menghasilkan codec ${output.videoCodec}, bukan H.264.`);
  }
  if (
    output.width !== config.targetWidth ||
    output.height !== config.targetHeight
  ) {
    throw new Error(
      `Resolusi hasil ${output.width}x${output.height}, seharusnya ${config.targetWidth}x${config.targetHeight}.`,
    );
  }
}

export async function processVideo({
  inputPath,
  workDir,
  outputPath,
  startSeconds = 0,
  segmentDurationSeconds,
}: ProcessVideoOptions): Promise<ProcessVideoResult> {
  const startedAt = Date.now();
  await mkdir(workDir, { recursive: true });

  const input = await probeVideo(inputPath);
  if (input.durationSeconds < 0.2) {
    throw new UserFacingError("Video terlalu pendek untuk diproses.");
  }

  const safeStart = Math.min(
    Math.max(0, Number.isFinite(startSeconds) ? startSeconds : 0),
    input.durationSeconds,
  );
  const available = Math.max(0, input.durationSeconds - safeStart);
  const requested = segmentDurationSeconds ?? available;
  if (requested > config.statusSegmentSeconds + 0.25) {
    throw new UserFacingError(
      `Satu bagian video maksimal ${config.statusSegmentSeconds} detik.`,
    );
  }
  const effectiveDuration = Math.min(
    requested,
    available,
    config.statusSegmentSeconds,
  );
  if (effectiveDuration < 0.2) {
    throw new UserFacingError("Bagian video terlalu pendek untuk diproses.");
  }
  const filter = buildVideoFilter(input);
  const aiMode = config.aiUpscale;
  const aiDeps = aiDependenciesAvailable();
  const aiEligible =
    input.displayHeight <= config.aiHeightThreshold &&
    effectiveDuration <= config.aiMaxSeconds;
  let aiUpscaled = false;

  if (aiMode === "force" && !aiDeps) {
    throw new Error(
      "WA_AI_UPSCALE=force tetapi Python/venv/model belum tersedia. Jalankan npm run ai:setup.",
    );
  }

  if (aiMode !== "off" && aiDeps && (aiMode === "force" || aiEligible)) {
    try {
      console.log(
        `[video] AI upscale Real-ESRGAN 4x untuk sumber ${input.displayWidth}x${input.displayHeight} (${effectiveDuration.toFixed(1)} dtk)`,
      );
      await encodeMasterWithAi({
        inputPath,
        outputPath,
        probe: input,
        timeLimitSeconds: effectiveDuration,
        startSeconds: safeStart,
      });
      aiUpscaled = true;
    } catch (error) {
      if (aiMode === "force") throw error;
      console.warn(
        `[video] AI upscale gagal, fallback ke FFmpeg: ${errorMessage(error)}`,
      );
      await rm(outputPath, { force: true }).catch(() => undefined);
    }
  }

  if (!aiUpscaled) {
    await encodeMasterWithFfmpeg({
      inputPath,
      outputPath,
      filter,
      hasAudio: input.hasAudio,
      timeLimitSeconds: effectiveDuration,
      startSeconds: safeStart,
    });
  }

  const masterInfo = await stat(outputPath);
  const masterProbe = await probeVideo(outputPath);
  assertMaster(masterProbe);

  let sendPath = outputPath;
  let sendBytes = masterInfo.size;
  let previewProbe = masterProbe;
  let videoKbps = 0;
  let attempts = 0;

  if (masterInfo.size > config.hardMaxBytes) {
    const chatPath = path.join(workDir, "chat.mp4");
    const audioKbps = masterProbe.hasAudio ? config.audioBitrateKbps : 0;
    let kbps = computeVideoBitrateKbps({
      durationSeconds: effectiveDuration,
      targetBytes: config.targetSizeBytes,
      audioKbps,
      maxKbps: config.maxVideoBitrateKbps,
      minKbps: config.minVideoBitrateKbps,
    });

    const maxAttempts = 3;
    for (attempts = 1; attempts <= maxAttempts; attempts += 1) {
      await encodePreview({
        masterPath: outputPath,
        outputPath: chatPath,
        workDir,
        videoKbps: kbps,
        hasAudio: masterProbe.hasAudio,
        timeLimitSeconds: effectiveDuration,
      });
      await cleanupPassLogs(workDir);

      const info = await stat(chatPath);
      sendBytes = info.size;
      if (sendBytes <= config.hardMaxBytes) break;

      if (attempts < maxAttempts) {
        const ratio = config.targetSizeBytes / sendBytes;
        kbps = Math.max(
          config.minVideoBitrateKbps,
          Math.floor(kbps * ratio * 0.96),
        );
        console.warn(
          `[video] preview ${(sendBytes / 1e6).toFixed(2)} MB melebihi batas; mencoba ulang dengan ${kbps} kbps.`,
        );
      }
    }

    if (sendBytes > config.hardMaxBytes) {
      throw new Error(
        `Preview chat masih ${(sendBytes / 1e6).toFixed(2)} MB setelah ${maxAttempts} percobaan.`,
      );
    }

    sendPath = chatPath;
    videoKbps = kbps;
    previewProbe = await probeVideo(chatPath);
    assertMaster(previewProbe);
  }

  console.log(
    `[video] master ${(masterInfo.size / 1e6).toFixed(2)} MB${aiUpscaled ? " (AI)" : ""}` +
      (sendPath !== outputPath
        ? `, preview ${(sendBytes / 1e6).toFixed(2)} MB @ ${videoKbps} kbps`
        : ", preview memakai master"),
  );

  return {
    outputPath,
    outputBytes: masterInfo.size,
    sendPath,
    sendBytes,
    videoKbps,
    durationSeconds: masterProbe.durationSeconds,
    input,
    output: masterProbe,
    preview: previewProbe,
    attempts,
    elapsedMs: Date.now() - startedAt,
    aiUpscaled,
  };
}
