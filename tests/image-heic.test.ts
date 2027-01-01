import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { config } from "../wa/config";
import { probeImage, processImage } from "../wa/image-processor";

const FIXTURE = path.join(
  process.cwd(),
  "tests/fixtures/heic/orientation-6.heic",
);
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) =>
      rm(dir, { recursive: true, force: true }),
    ),
  );
});

function colorName([r, g, b]: number[]): string {
  if (r > 150 && g < 110 && b < 110) return "R";
  if (g > 150 && r < 110 && b < 180) return "G";
  if (b > 160 && r < 110) return "B";
  if (r > 150 && g > 150 && b < 150) return "Y";
  return "?";
}

describe("HEIC image support", () => {
  it("reads HEIC dimensions and identifies a HEVC HEIF image", async () => {
    await expect(probeImage(FIXTURE)).resolves.toMatchObject({
      width: 320,
      height: 480,
      format: "heif",
      hasAlpha: false,
    });
  });

  it("decodes, rotates, and upscales HEIC into a JPEG", async () => {
    const workDir = await mkdtemp(path.join(os.tmpdir(), "clearclip-heic-"));
    tempDirs.push(workDir);

    const result = await processImage({ inputPath: FIXTURE, workDir });
    const expectedLongEdge = Math.min(
      config.imageMaxLongEdge,
      Math.max(config.imageUpscaleFloor, 480),
    );

    expect(result.mimeType).toBe("image/jpeg");
    expect(result.outputPath).toMatch(/enhanced\.jpg$/);
    expect(result.height).toBe(expectedLongEdge);
    expect(result.width).toBe(Math.round((320 / 480) * expectedLongEdge));

    const { data, info } = await sharp(result.outputPath)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) =>
      Array.from(
        data.subarray(
          (y * info.width + x) * info.channels,
          (y * info.width + x) * info.channels + 3,
        ),
      );
    const corners = [
      pixel(20, 20),
      pixel(info.width - 21, 20),
      pixel(20, info.height - 21),
      pixel(info.width - 21, info.height - 21),
    ]
      .map(colorName)
      .join("");

    // orientation-6 rotates the 480×320 source into an upright 320×480 chart.
    expect(corners).toBe("BRYG");
  });
});
