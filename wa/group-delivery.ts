import path from "node:path";
import { formatDuration } from "../lib/whatsapp";
import { config } from "./config";
import { deliverClearClipGroupMedia } from "./hermes-bridge";
import type { JobRecord } from "./job-store";

interface OutputPart {
  outputPath: string;
  outputBytes: number;
  sendPath: string;
  sendBytes: number;
  durationSeconds: number;
}

function isOutputPart(value: unknown): value is OutputPart {
  if (!value || typeof value !== "object") return false;
  const part = value as Record<string, unknown>;
  return (
    typeof part.outputPath === "string" &&
    typeof part.sendPath === "string" &&
    typeof part.outputBytes === "number" &&
    typeof part.sendBytes === "number" &&
    typeof part.durationSeconds === "number"
  );
}

function outputParts(job: JobRecord): OutputPart[] {
  if (job.partsJson) {
    try {
      const parsed: unknown = JSON.parse(job.partsJson);
      if (Array.isArray(parsed)) {
        const parts = parsed.filter(isOutputPart);
        if (parts.length > 0) return parts;
      }
    } catch {
      // Fall back to the single output below.
    }
  }
  if (!job.outputPath) return [];
  return [
    {
      outputPath: job.outputPath,
      outputBytes: job.outputBytes ?? 0,
      sendPath: job.sendPath ?? job.outputPath,
      sendBytes: job.outputBytes ?? 0,
      durationSeconds: job.durationSeconds ?? 0,
    },
  ];
}

function partFileName(job: JobRecord, part: OutputPart, index: number, total: number): string {
  const suffix = total > 1 ? `-${index + 1}` : "";
  if (job.mediaType === "image") {
    const extension = path.extname(part.sendPath).toLowerCase() || ".jpg";
    return `ClearClip-HD-${job.id.slice(0, 8)}${extension}`;
  }
  return `ClearClip-HD-${job.id.slice(0, 8)}${suffix}.mp4`;
}

/**
 * Hand a finished ClearClip master to Hermes. Hermes resolves the uploader's
 * live group identity, emits the real mention and privacy notice, and schedules
 * deletion. The worker never opens a WhatsApp socket itself in group mode.
 */
export async function deliverJobToGroup(job: JobRecord): Promise<void> {
  if (!config.groupMode) {
    throw new Error("Pengiriman grup hanya tersedia pada mode grup.");
  }
  if (!job.senderJid || !job.recipientPhone) {
    throw new Error("Identitas pengunggah grup tidak tersedia untuk job ini.");
  }
  if (!job.outputPath) throw new Error("File hasil tidak ditemukan.");
  const parts = outputParts(job);
  if (parts.length === 0) throw new Error("File hasil tidak ditemukan.");

  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const relativePath =
      job.mediaType === "image"
        ? part.sendPath || part.outputPath
        : part.sendPath || part.outputPath;
    const filePath = path.join(config.storageDir, relativePath);
    const caption =
      job.mediaType === "image"
        ? "Hasil ClearClip • gambar HD"
        : [
            "Hasil ClearClip",
            formatDuration(part.durationSeconds),
            parts.length > 1 ? `bagian ${index + 1}/${parts.length}` : null,
          ]
            .filter(Boolean)
            .join(" • ");
    await deliverClearClipGroupMedia({
      filePath,
      fileName: partFileName(job, part, index, parts.length),
      mediaType: job.mediaType,
      caption,
      recipient: {
        phone: job.recipientPhone,
        jid: job.senderJid,
        displayName: job.senderName,
      },
    });
  }
}
