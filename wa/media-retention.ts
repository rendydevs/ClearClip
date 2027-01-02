import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { errorMessage } from "./errors";
import type { JobRecord, JobStore } from "./job-store";

const JOB_ID_PATTERN = /^[a-zA-Z0-9-]{8,64}$/;
/** Jangan sentuh folder yang mungkin masih dibuat oleh upload yang sedang berjalan. */
export const ORPHAN_MEDIA_GRACE_MS = 60 * 60 * 1000;

export interface MediaRetentionSweep {
  clearedJobs: number;
  removedOrphans: number;
  reclaimedBytes: number;
  failed: number;
}

function isTerminal(job: JobRecord): boolean {
  return job.status === "completed" || job.status === "failed";
}

function releasedBytes(job: JobRecord): number {
  return (job.inputBytes ?? 0) + (job.outputBytes ?? 0);
}

function jobMediaDirectory(storageDir: string, jobId: string): string {
  if (!JOB_ID_PATTERN.test(jobId)) {
    throw new Error("ID job tidak valid.");
  }
  return path.join(storageDir, "jobs", jobId);
}

/**
 * Delete all media files for a finished job and scrub its identifying
 * metadata. Active jobs are never touched. Returns true only when this call
 * newly removed media and marked the job as cleared.
 */
export async function finalizeJobMedia(
  store: JobStore,
  storageDir: string,
  jobId: string,
): Promise<boolean> {
  const job = store.getJob(jobId);
  if (!job || !isTerminal(job) || job.mediaClearedAt) return false;
  try {
    await rm(jobMediaDirectory(storageDir, jobId), {
      recursive: true,
      force: true,
    });
  } catch (error) {
    console.error(
      `[privasi] gagal menghapus media ${jobId}: ${errorMessage(error)}`,
    );
    return false;
  }
  store.markMediaCleared(jobId);
  return true;
}

/**
 * Periodic safety net:
 * - remove media for any terminal job that has not been cleared yet
 *   (including jobs left over from a previous deployment or crash);
 * - remove old orphaned job directories that no longer belong to an active job.
 */
export async function sweepMediaRetention(
  store: JobStore,
  storageDir: string,
  options: { now?: number; orphanGraceMs?: number } = {},
): Promise<MediaRetentionSweep> {
  const report: MediaRetentionSweep = {
    clearedJobs: 0,
    removedOrphans: 0,
    reclaimedBytes: 0,
    failed: 0,
  };

  for (const job of store.listJobsPendingMediaCleanup()) {
    const cleared = await finalizeJobMedia(store, storageDir, job.id);
    if (cleared) {
      report.clearedJobs += 1;
      report.reclaimedBytes += releasedBytes(job);
    } else if (!job.mediaClearedAt) {
      report.failed += 1;
    }
  }

  const jobsRoot = path.join(storageDir, "jobs");
  let entries;
  try {
    entries = await readdir(jobsRoot, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      report.failed += 1;
      console.error(
        `[privasi] gagal membaca folder media: ${errorMessage(error)}`,
      );
    }
    return report;
  }

  const activeIds = new Set(store.getActiveJobIds());
  const now = options.now ?? Date.now();
  const orphanGraceMs = options.orphanGraceMs ?? ORPHAN_MEDIA_GRACE_MS;
  for (const entry of entries) {
    if (!entry.isDirectory() || !JOB_ID_PATTERN.test(entry.name)) continue;
    if (activeIds.has(entry.name)) continue;
    const directory = path.join(jobsRoot, entry.name);
    try {
      const info = await stat(directory);
      if (now - info.mtimeMs < orphanGraceMs) continue;
      await rm(directory, { recursive: true, force: true });
      report.removedOrphans += 1;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
      report.failed += 1;
      console.error(
        `[privasi] gagal menghapus folder yatim: ${errorMessage(error)}`,
      );
    }
  }

  return report;
}
