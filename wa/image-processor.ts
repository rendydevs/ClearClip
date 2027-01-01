import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import decodeHeic from "heic-decode";
import sharp from "sharp";
import { config } from "./config";
import { UserFacingError, errorMessage } from "./errors";

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);
const MAX_PIXELS = 80_000_000;
const IMAGE_FORMAT_ERROR = "Format gambar harus JPG, PNG, WebP, atau HEIC.";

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
      "Gambar tidak bisa dibaca. Gunakan JPG, PNG, WebP, atau HEIC yang valid.",
    );
  }
}

type ImageMetadata = Awaited<ReturnType<typeof readMetadata>>;

function assertDimensions(metadata: ImageMetadata): void {
  if (!metadata.width || !metadata.height) {
    throw new UserFacingError("Dimensi gambar tidak terbaca.");
  }
  if (metadata.width * metadata.height > MAX_PIXELS) {
    throw new UserFacingError(
      "Resolusi gambar terlalu besar (maksimal 80 megapiksel).",
    );
  }
}

function assertSupportedFormat(metadata: ImageMetadata): void {
  if (metadata.format === "heif") {
    if (metadata.compression === "hevc") return;
    throw new UserFacingError(
      "Format HEIF/AVIF ini belum didukung. Gunakan HEIC atau JPG, PNG, WebP.",
    );
  }
  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new UserFacingError(IMAGE_FORMAT_ERROR);
  }
}

/**
 * sharp's prebuilt libvips can inspect HEIC metadata but does not include the
 * HEVC decoder. heic-decode (libheif WASM) decodes the primary image with its
 * rotation/reflection already applied, then hands raw RGBA to sharp.
 */
async function decodeHeicPixels(inputPath: string): Promise<{
  buffer: Buffer;
  width: number;
  height: number;
}> {
  let decoded: Awaited<ReturnType<typeof decodeHeic>>;
  try {
    decoded = await decodeHeic({ buffer: await readFile(inputPath) });
  } catch (error) {
    console.warn(`[image] gagal men-decode HEIC: ${errorMessage(error)}`);
    throw new UserFacingError(
      "Gambar HEIC tidak bisa dibaca. Pastikan file HEIC/HEIF valid dan tidak rusak.",
    );
  }
  if (!decoded.width || !decoded.height) {
    throw new UserFacingError("Dimensi gambar tidak terbaca.");
  }
  return {
    buffer: Buffer.from(
      decoded.data.buffer,
      decoded.data.byteOffset,
      decoded.data.byteLength,
    ),
    width: decoded.width,
    height: decoded.height,
  };
}

export async function probeImage(filePath: string): Promise<ImageProbe> {
  const metadata = await readMetadata(filePath);
  assertDimensions(metadata);
  assertSupportedFormat(metadata);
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
 * alpha-preserving PNG. HEIC/HEIF (HEVC) is decoded first via libheif WASM.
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
  assertDimensions(metadata);
  assertSupportedFormat(metadata);

  const keepAlpha = Boolean(metadata.hasAlpha);
  const decodedHeic =
    metadata.format === "heif" ? await decodeHeicPixels(inputPath) : null;
  const sourceWidth = decodedHeic?.width ?? metadata.width;
  const sourceHeight = decodedHeic?.height ?? metadata.height;
  const longest = Math.max(sourceWidth, sourceHeight);
  const targetLongEdge = Math.min(
    config.imageMaxLongEdge,
    Math.max(config.imageUpscaleFloor, longest),
  );
  const outputPath = path.join(
    workDir,
    keepAlpha ? "enhanced.png" : "enhanced.jpg",
  );

  let pipeline = decodedHeic
    ? sharp(decodedHeic.buffer, {
        raw: {
          width: decodedHeic.width,
          height: decodedHeic.height,
          channels: 4,
        },
        limitInputPixels: MAX_PIXELS,
      })
    : sharp(inputPath, { limitInputPixels: MAX_PIXELS }).rotate();
  if (decodedHeic && !keepAlpha) pipeline = pipeline.removeAlpha();

  pipeline = pipeline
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
      "Gambar gagal diproses. Coba unggah JPG, PNG, WebP, atau HEIC lain.",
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
