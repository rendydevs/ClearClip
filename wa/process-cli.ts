import { mkdirSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "./config";
import { errorMessage } from "./errors";
import { checkFfmpeg, probeVideo, processVideo } from "./processor";

process.umask(0o077);

async function main() {
  const inputArg = process.argv[2];
  if (!inputArg) {
    console.error("Pemakaian: npm run video:process -- <file-video>");
    process.exitCode = 1;
    return;
  }

  const inputPath = path.resolve(inputArg);
  mkdirSync(config.storageDir, { recursive: true });
  const runId = `cli-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const workDir = path.join(config.storageDir, "tests", runId);
  const outputPath = path.join(workDir, "enhanced.mp4");

  await checkFfmpeg();
  const probe = await probeVideo(inputPath);
  console.log(
    `Input: ${probe.displayWidth}×${probe.displayHeight}, ${probe.durationSeconds.toFixed(2)} dtk, ${probe.hasAudio ? "ada audio" : "tanpa audio"}`,
  );

  const result = await processVideo({ inputPath, workDir, outputPath });
  const preview = result.sendPath !== result.outputPath;
  console.log(
    JSON.stringify(
      {
        masterPath: result.outputPath,
        masterMB: Number((result.outputBytes / 1_000_000).toFixed(2)),
        previewPath: preview ? result.sendPath : null,
        previewMB: Number((result.sendBytes / 1_000_000).toFixed(2)),
        previewKbps: result.videoKbps,
        aiUpscaled: result.aiUpscaled,
        durationSeconds: Number(result.durationSeconds.toFixed(2)),
        resolution: `${result.output.width}×${result.output.height}`,
        videoCodec: result.output.videoCodec,
        audioCodec: result.output.audioCodec,
        hasAudio: result.output.hasAudio,
        attempts: result.attempts,
        elapsedSeconds: Number((result.elapsedMs / 1000).toFixed(1)),
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
