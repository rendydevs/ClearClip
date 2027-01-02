import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JobStore } from "../wa/job-store";
import {
  finalizeJobMedia,
  ORPHAN_MEDIA_GRACE_MS,
  sweepMediaRetention,
} from "../wa/media-retention";

const CHAT = "628111111111@s.whatsapp.net";

describe("media retention", () => {
  let directory: string;
  let storageDir: string;
  let store: JobStore;

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "clearclip-retention-"));
    storageDir = path.join(directory, "storage");
    mkdirSync(path.join(storageDir, "jobs"), { recursive: true });
    store = new JobStore(path.join(storageDir, "jobs.sqlite"));
  });

  afterEach(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  function addMedia(jobId: string): string {
    const jobDir = path.join(storageDir, "jobs", jobId);
    mkdirSync(jobDir, { recursive: true });
    writeFileSync(path.join(jobDir, "input.mp4"), "private-media");
    return jobDir;
  }

  function createJob(jobId: string, options: { source?: "web" | "whatsapp" } = {}) {
    store.createReceivingJob({
      id: jobId,
      messageId: `web:${jobId}`,
      chatJid: CHAT,
      senderJid: CHAT,
      senderName: "Nama Pengguna",
      mimeType: "video/mp4",
      source: options.source ?? "web",
      originalName: "nama-rahasia.mp4",
    });
  }

  it("deletes finished media, scrubs metadata, and leaves active jobs alone", async () => {
    createJob("job-active-0001");
    store.markQueued(
      "job-active-0001",
      "jobs/job-active-0001/input.mp4",
      "video/mp4",
      1000,
      10,
    );
    const activeDir = addMedia("job-active-0001");

    createJob("job-done-0001");
    addMedia("job-done-0001");
    store.markQueued(
      "job-done-0001",
      "jobs/job-done-0001/input.mp4",
      "video/mp4",
      5000,
      20,
    );
    store.markReady(
      "job-done-0001",
      "jobs/job-done-0001/enhanced.mp4",
      8000,
      20,
      "jobs/job-done-0001/enhanced.mp4",
    );
    expect(store.claimNextReady()?.id).toBe("job-done-0001");
    store.markCompleted("job-done-0001");

    expect(await finalizeJobMedia(store, storageDir, "job-active-0001")).toBe(
      false,
    );
    expect(existsSync(activeDir)).toBe(true);

    expect(await finalizeJobMedia(store, storageDir, "job-done-0001")).toBe(
      true,
    );
    expect(existsSync(path.join(storageDir, "jobs", "job-done-0001"))).toBe(
      false,
    );
    const done = store.getJob("job-done-0001");
    expect(done?.mediaClearedAt).toBeTruthy();
    expect(done?.originalName).toBeNull();
    expect(done?.chatJid).toBe("");
    expect(done?.inputPath).toBeNull();
    expect(await finalizeJobMedia(store, storageDir, "job-done-0001")).toBe(
      false,
    );
  });

  it("sweeps failed jobs and old orphan folders", async () => {
    createJob("job-failed-0001");
    addMedia("job-failed-0001");
    store.markFailed("job-failed-0001", "ffmpeg gagal");

    const oldOrphan = path.join(storageDir, "jobs", "orphan-old-0001");
    mkdirSync(oldOrphan, { recursive: true });
    writeFileSync(path.join(oldOrphan, "leftover.mp4"), "old");
    const oldTime = new Date(Date.now() - ORPHAN_MEDIA_GRACE_MS * 2);
    utimesSync(oldOrphan, oldTime, oldTime);

    const freshOrphan = path.join(storageDir, "jobs", "orphan-new-0001");
    mkdirSync(freshOrphan, { recursive: true });

    const report = await sweepMediaRetention(store, storageDir);
    expect(report.clearedJobs).toBe(1);
    expect(report.removedOrphans).toBe(1);
    expect(report.failed).toBe(0);
    expect(existsSync(path.join(storageDir, "jobs", "job-failed-0001"))).toBe(
      false,
    );
    expect(existsSync(oldOrphan)).toBe(false);
    expect(existsSync(freshOrphan)).toBe(true);

    const failed = store.getJob("job-failed-0001");
    expect(failed?.mediaClearedAt).toBeTruthy();
    expect(failed?.originalName).toBeNull();
    expect(failed?.senderName).toBeNull();
    expect(failed?.chatJid).toBe("");
  });

  it("purges media left behind by terminal jobs from an older deployment", async () => {
    createJob("job-legacy-0001");
    addMedia("job-legacy-0001");
    store.markQueued(
      "job-legacy-0001",
      "jobs/job-legacy-0001/input.mp4",
      "video/mp4",
      2000,
      12,
    );
    store.markFailed("job-legacy-0001", "gagal lama");
    expect(store.getJob("job-legacy-0001")?.mediaClearedAt).toBeNull();

    const report = await sweepMediaRetention(store, storageDir, {
      orphanGraceMs: 0,
    });
    expect(report.clearedJobs).toBe(1);
    expect(
      existsSync(path.join(storageDir, "jobs", "job-legacy-0001")),
    ).toBe(false);
    expect(store.getJob("job-legacy-0001")?.mediaClearedAt).toBeTruthy();
    const usage = store.getUsageStats();
    expect(usage.total.mediaDeletedJobs).toBe(1);
    expect(usage.total.mediaDeletedBytes).toBe(2000);
  });
});
