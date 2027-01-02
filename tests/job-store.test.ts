import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JobStore } from "../wa/job-store";

const BASE_JOB = {
  id: "job-1",
  messageId: "chat-1|message-1",
  chatJid: "628111111111@s.whatsapp.net",
  senderJid: "628111111111@s.whatsapp.net",
  senderName: "Tester",
  mimeType: "video/mp4",
};

describe("JobStore", () => {
  let directory: string;
  let store: JobStore;

  beforeEach(() => {
    directory = mkdtempSync(path.join(os.tmpdir(), "clearclip-jobs-"));
    store = new JobStore(path.join(directory, "jobs.sqlite"));
  });

  afterEach(() => {
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  it("deduplicates message ids and moves a job through its lifecycle", () => {
    expect(store.createReceivingJob(BASE_JOB)).toBe(true);
    expect(
      store.createReceivingJob({ ...BASE_JOB, id: "job-2" }),
    ).toBe(false);
    expect(store.listRecent(10)).toHaveLength(1);

    store.markQueued("job-1", "jobs/job-1/input.mp4", "video/mp4", 1000, 12.5);
    const claimed = store.claimNextQueued();
    expect(claimed?.id).toBe("job-1");
    expect(claimed?.status).toBe("processing");
    expect(claimed?.attempts).toBe(1);
    expect(store.claimNextQueued()).toBeNull();

    store.markReady("job-1", "jobs/job-1/enhanced.mp4", 2000, 12.4);
    const sending = store.claimNextReady();
    expect(sending?.status).toBe("sending");
    expect(sending?.outputPath).toBe("jobs/job-1/enhanced.mp4");
    expect(store.claimNextReady()).toBeNull();

    store.markCompleted("job-1");
    const finished = store.getJob("job-1");
    expect(finished?.status).toBe("completed");
    expect(finished?.outputBytes).toBe(2000);
    expect(finished?.error).toBeNull();
  });

  it("recovers interrupted jobs on startup", () => {
    store.createReceivingJob(BASE_JOB);
    store.createReceivingJob({
      ...BASE_JOB,
      id: "job-2",
      messageId: "chat-1|message-2",
    });
    store.markQueued("job-1", "jobs/job-1/input.mp4", "video/mp4", 1000, 10);
    expect(store.claimNextQueued()?.status).toBe("processing");

    store.resetStaleJobs();

    expect(store.getJob("job-1")?.status).toBe("queued");
    expect(store.getJob("job-2")?.status).toBe("failed");
    expect(store.getJob("job-2")?.error).toContain("mengunduh");
  });

  it("keeps the latest error message when a job fails", () => {
    store.createReceivingJob(BASE_JOB);
    store.markFailed("job-1", "x".repeat(1500));
    const job = store.getJob("job-1");
    expect(job?.status).toBe("failed");
    expect(job?.error).toHaveLength(1000);
  });

  it("stores web metadata, the send path, and can delete a job", () => {
    store.createReceivingJob({
      ...BASE_JOB,
      id: "job-web",
      messageId: "web:job-web",
      source: "web",
      originalName: "liburan.mp4",
    });
    store.markQueued("job-web", "jobs/job-web/input.mp4", "video/mp4", 1234, 9);
    store.markReady(
      "job-web",
      "jobs/job-web/enhanced.mp4",
      9000,
      9,
      "jobs/job-web/chat.mp4",
    );
    const ready = store.getJob("job-web");
    expect(ready?.source).toBe("web");
    expect(ready?.originalName).toBe("liburan.mp4");
    expect(ready?.sendPath).toBe("jobs/job-web/chat.mp4");
    expect(store.deleteJob("job-web")).toBe(true);
    expect(store.getJob("job-web")).toBeNull();
    expect(store.deleteJob("job-web")).toBe(false);
  });

  it("stores image jobs without a duration", () => {
    store.createReceivingJob({
      ...BASE_JOB,
      id: "job-image",
      messageId: "web:job-image",
      source: "web",
      originalName: "foto.jpg",
      mediaType: "image",
    });
    store.markQueued(
      "job-image",
      "jobs/job-image/input.jpg",
      "image/jpeg",
      1234,
      null,
    );
    store.markReady(
      "job-image",
      "jobs/job-image/enhanced.jpg",
      5000,
      null,
    );
    const job = store.getJob("job-image");
    expect(job?.mediaType).toBe("image");
    expect(job?.parts).toBe(1);
    expect(job?.durationSeconds).toBeNull();
    expect(job?.outputPath).toBe("jobs/job-image/enhanced.jpg");
  });

  it("stores split consent and per-part outputs", () => {
    store.createReceivingJob({
      ...BASE_JOB,
      id: "job-split",
      messageId: "web:job-split",
      source: "web",
      mediaType: "video",
      parts: 2,
      splitConsent: true,
    });
    const created = store.getJob("job-split");
    expect(created?.parts).toBe(2);
    expect(created?.splitConsent).toBe(true);

    const parts = [
      {
        outputPath: "jobs/job-split/part-1/enhanced-1.mp4",
        outputBytes: 1000,
        sendPath: "jobs/job-split/part-1/enhanced-1.mp4",
        sendBytes: 1000,
        durationSeconds: 50,
      },
      {
        outputPath: "jobs/job-split/part-2/enhanced-2.mp4",
        outputBytes: 2000,
        sendPath: "jobs/job-split/part-2/chat-2.mp4",
        sendBytes: 1500,
        durationSeconds: 49.5,
      },
    ];
    store.markQueued(
      "job-split",
      "jobs/job-split/input.mp4",
      "video/mp4",
      5000,
      99.5,
    );
    store.markReady(
      "job-split",
      parts[0].outputPath,
      3000,
      99.5,
      parts[0].sendPath,
      JSON.stringify(parts),
    );
    const ready = store.getJob("job-split");
    expect(ready?.partsJson).toBe(JSON.stringify(parts));
    expect(ready?.outputBytes).toBe(3000);
    expect(ready?.durationSeconds).toBe(99.5);
  });

  it("scrubs private media metadata and aggregates usage without exposing jobs", () => {
    store.createReceivingJob({
      ...BASE_JOB,
      id: "job-private",
      messageId: "web:job-private",
      source: "web",
      originalName: "liburan-rahasia.mp4",
    });
    store.markQueued(
      "job-private",
      "jobs/job-private/input.mp4",
      "video/mp4",
      5000,
      40,
    );
    store.markReady(
      "job-private",
      "jobs/job-private/enhanced.mp4",
      9000,
      40,
      "jobs/job-private/enhanced.mp4",
    );
    store.markCompleted("job-private");
    store.markMediaCleared("job-private");

    const job = store.getJob("job-private");
    expect(job?.mediaClearedAt).toBeTruthy();
    expect(job?.inputPath).toBeNull();
    expect(job?.outputPath).toBeNull();
    expect(job?.sendPath).toBeNull();
    expect(job?.partsJson).toBeNull();
    expect(job?.originalName).toBeNull();
    expect(job?.senderName).toBeNull();
    expect(job?.chatJid).toBe("");
    expect(job?.senderJid).toBe("");
    expect(job?.inputBytes).toBe(5000);
    expect(job?.outputBytes).toBe(9000);
    expect(job?.durationSeconds).toBe(40);

    const stats = store.getUsageStats();
    expect(stats.total).toMatchObject({
      jobs: 1,
      completed: 1,
      failed: 0,
      active: 0,
      videoJobs: 1,
      imageJobs: 0,
      durationSeconds: 40,
      mediaDeletedJobs: 1,
      mediaDeletedBytes: 14000,
    });
    expect(stats.last24h.jobs).toBe(1);
    expect(stats.last24h.completed).toBe(1);

    const future = store.getUsageStats(
      new Date(Date.now() + 48 * 60 * 60 * 1000),
    );
    expect(future.last24h.jobs).toBe(0);
    expect(future.total.jobs).toBe(1);
  });
});
