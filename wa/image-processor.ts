import { mkdir, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { config } from "./config";
import { UserFacingError, errorMessage } from "./errors";

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_PIXELS = 80_000_000;

export interface ImageProbe {
  width: number;
  height: number;
  format: string;
  hasAlpha: boolean;
}

export interface ProcessImageResult {
  outputPath: string;
  outputBytes: number;
  width: number;
  height: number;
  mimeType: "image/jpeg" | "image/png";
  elapsedMs: number;
}

async function readMetadata(filePath: string) {
  try {
    return await sharp(filePath, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch (error) {
    console.warn(`[image] gagal membaca metadata: ${errorMessage(error)}`);
    throw new UserFacingError(
      "Gambar tidak bisa dibaca. Gunakan JPG, PNG, atau WebP yang valid.",
    );
  }
}

export async function probeImage(filePath: string): Promise<ImageProbe> {
  const metadata = await readMetadata(filePath);
  if (!metadata.width || !metadata.height) {
    throw new UserFacingError("Dimensi gambar tidak terbaca.");
  }
  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new UserFacingError("Format gambar harus JPG, PNG, atau WebP.");
  }
  return {
    width: metadata.width,
    height: metadata.height,
    format: metadata.format,
    hasAlpha: Boolean(metadata.hasAlpha),
  };
}

/**
 * Enhances a still image without cropping: auto-orient, Lanczos resize into
 * 1080-1920 px on the long edge, gentle sharpening, then high-quality JPEG or
 * alpha-preserving PNG.
 */
export async function processImage({
  inputPath,
  workDir,
}: {
  inputPath: string;
  workDir: string;
}): Promise<ProcessImageResult> {
  const startedAt = Date.now();
  await mkdir(workDir, { recursive: true });
  const metadata = await readMetadata(inputPath);
  if (!metadata.width || !metadata.height) {
    throw new UserFacingError("Dimensi gambar tidak terbaca.");
  }
  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new UserFacingError("Format gambar harus JPG, PNG, atau WebP.");
  }

  const longest = Math.max(metadata.width, metadata.height);
  const targetLongEdge = Math.min(
    config.imageMaxLongEdge,
    Math.max(config.imageUpscaleFloor, longest),
  );
  const keepAlpha = Boolean(metadata.hasAlpha);
  const outputPath = path.join(
    workDir,
    keepAlpha ? "enhanced.png" : "enhanced.jpg",
  );

  let pipeline = sharp(inputPath, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({
      width: targetLongEdge,
      height: targetLongEdge,
      fit: "inside",
      withoutEnlargement: false,
      kernel: "lanczos3",
    })
    .sharpen({ sigma: longest < 1080 ? 1.1 : 0.8 });

  pipeline = keepAlpha
    ? pipeline.png({ compressionLevel: 9, adaptiveFiltering: true })
    : pipeline.jpeg({ quality: 93, chromaSubsampling: "4:4:4" });

  try {
    await pipeline.toFile(outputPath);
  } catch (error) {
    console.warn(`[image] gagal memproses: ${errorMessage(error)}`);
    throw new UserFacingError(
      "Gambar gagal diproses. Coba unggah JPG, PNG, atau WebP lain.",
    );
  }

  const info = await stat(outputPath);
  const result = await sharp(outputPath, {
    limitInputPixels: MAX_PIXELS,
  }).metadata();

  return {
    outputPath,
    outputBytes: info.size,
    width: result.width ?? metadata.width,
    height: result.height ?? metadata.height,
    mimeType: keepAlpha ? "image/png" : "image/jpeg",
    elapsedMs: Date.now() - startedAt,
  };
}
