import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export type JobStatus =
  | "receiving"
  | "queued"
  | "processing"
  | "ready"
  | "sending"
  | "completed"
  | "failed";

export type MediaType = "video" | "image";

export interface JobRecord {
  id: string;
  messageId: string;
  chatJid: string;
  senderJid: string;
  senderName: string | null;
  /** Normalized uploader phone for live group-membership rechecks. */
  recipientPhone: string | null;
  status: JobStatus;
  inputPath: string | null;
  outputPath: string | null;
  mimeType: string | null;
  inputBytes: number | null;
  outputBytes: number | null;
  durationSeconds: number | null;
  sendPath: string | null;
  mediaType: MediaType;
  parts: number;
  splitConsent: boolean;
  /** JSON array of per-part outputs when a long video is split. */
  partsJson: string | null;
  source: "web" | "whatsapp";
  originalName: string | null;
  error: string | null;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  mediaClearedAt: string | null;
}

export interface UsageTotals {
  jobs: number;
  completed: number;
  failed: number;
  active: number;
  videoJobs: number;
  imageJobs: number;
  durationSeconds: number;
  inputBytes: number;
  outputBytes: number;
  mediaDeletedJobs: number;
  mediaDeletedBytes: number;
}

export interface UsageWindow {
  jobs: number;
  completed: number;
  failed: number;
  durationSeconds: number;
  inputBytes: number;
  outputBytes: number;
}

export interface UsageStats {
  generatedAt: string;
  total: UsageTotals;
  last24h: UsageWindow;
}

export interface CreateJobInput {
  id: string;
  messageId: string;
  chatJid: string;
  senderJid: string;
  senderName: string | null;
  recipientPhone?: string | null;
  mimeType: string | null;
  source?: "web" | "whatsapp";
  originalName?: string | null;
  mediaType?: MediaType;
  parts?: number;
  splitConsent?: boolean;
}

type Row = Record<string, unknown>;

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function mapRow(row: Row): JobRecord {
  return {
    id: String(row.id),
    messageId: String(row.message_id),
    chatJid: String(row.chat_jid),
    senderJid: String(row.sender_jid),
    senderName: nullableString(row.sender_name),
    recipientPhone: nullableString(row.recipient_phone),
    status: row.status as JobStatus,
    inputPath: nullableString(row.input_path),
    outputPath: nullableString(row.output_path),
    mimeType: nullableString(row.mime_type),
    inputBytes: nullableNumber(row.input_bytes),
    outputBytes: nullableNumber(row.output_bytes),
    durationSeconds: nullableNumber(row.duration_seconds),
    sendPath: nullableString(row.send_path),
    mediaType: row.media_type === "image" ? "image" : "video",
    parts: Math.max(1, Math.floor(Number(row.parts ?? 1))),
    splitConsent: Boolean(row.split_consent),
    partsJson: nullableString(row.parts_json),
    source: row.source === "web" ? "web" : "whatsapp",
    originalName: nullableString(row.original_name),
    error: nullableString(row.error),
    attempts: Number(row.attempts ?? 0),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    mediaClearedAt: nullableString(row.media_cleared_at),
  };
}

export class JobStore {
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    const directory = path.dirname(dbPath);
    mkdirSync(directory, { recursive: true });
    try {
      chmodSync(directory, 0o700);
    } catch {
      // Best effort on platforms without POSIX permissions.
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA busy_timeout = 3000;");
    for (const suffix of ["", "-wal", "-shm"]) {
      try {
        chmodSync(`${dbPath}${suffix}`, 0o600);
      } catch {
        // The WAL files may not exist yet.
      }
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY,
        message_id TEXT NOT NULL UNIQUE,
        chat_jid TEXT NOT NULL,
        sender_jid TEXT NOT NULL,
        sender_name TEXT,
        recipient_phone TEXT,
        status TEXT NOT NULL,
        input_path TEXT,
        output_path TEXT,
        mime_type TEXT,
        input_bytes INTEGER,
        output_bytes INTEGER,
        duration_seconds REAL,
        send_path TEXT,
        media_type TEXT NOT NULL DEFAULT 'video',
        parts INTEGER NOT NULL DEFAULT 1,
        split_consent INTEGER NOT NULL DEFAULT 0,
        parts_json TEXT,
        source TEXT NOT NULL DEFAULT 'whatsapp',
        original_name TEXT,
        error TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        media_cleared_at TEXT
      );
      CREATE INDEX IF NOT EXISTS jobs_status_created
        ON jobs(status, created_at);
    `);

    const columns = new Set(
      (
        this.db.prepare("PRAGMA table_info(jobs)").all() as Array<
          Record<string, unknown>
        >
      ).map((column) => String(column.name)),
    );
    const migrations: Array<[string, string]> = [
      ["send_path", "TEXT"],
      ["source", "TEXT NOT NULL DEFAULT 'whatsapp'"],
      ["original_name", "TEXT"],
      ["media_type", "TEXT NOT NULL DEFAULT 'video'"],
      ["parts", "INTEGER NOT NULL DEFAULT 1"],
      ["split_consent", "INTEGER NOT NULL DEFAULT 0"],
      ["parts_json", "TEXT"],
      ["media_cleared_at", "TEXT"],
      ["recipient_phone", "TEXT"],
    ];
    for (const [name, declaration] of migrations) {
      if (!columns.has(name)) {
        this.db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${declaration}`);
      }
    }
  }

  createReceivingJob(input: CreateJobInput): boolean {
    const now = new Date().toISOString();
    const result = this.db
      .prepare(
        `INSERT OR IGNORE INTO jobs
          (id, message_id, chat_jid, sender_jid, sender_name, recipient_phone,
           status, mime_type, source, original_name, media_type, parts,
           split_consent, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'receiving', ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.id,
        input.messageId,
        input.chatJid,
        input.senderJid,
        input.senderName,
        input.recipientPhone ?? null,
        input.mimeType,
        input.source ?? "whatsapp",
        input.originalName ?? null,
        input.mediaType ?? "video",
        input.parts ?? 1,
        input.splitConsent ? 1 : 0,
        now,
        now,
      );
    return Number(result.changes) > 0;
  }

  markQueued(
    id: string,
    inputPath: string,
    mimeType: string,
    inputBytes: number,
    durationSeconds: number | null,
  ): void {
    this.db
      .prepare(
        `UPDATE jobs
         SET status = 'queued', input_path = ?, mime_type = ?, input_bytes = ?,
             duration_seconds = ?, error = NULL, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        inputPath,
        mimeType,
        inputBytes,
        durationSeconds,
        new Date().toISOString(),
        id,
      );
  }

  claimNextQueued(): JobRecord | null {
    const row = this.db
      .prepare(
        `UPDATE jobs
         SET status = 'processing', attempts = attempts + 1, updated_at = ?
         WHERE id = (
           SELECT id FROM jobs
           WHERE status = 'queued' AND input_path IS NOT NULL
           ORDER BY created_at ASC
           LIMIT 1
         )
         RETURNING *`,
      )
      .get(new Date().toISOString()) as Row | undefined;
    return row ? mapRow(row) : null;
  }

  markReady(
    id: string,
    outputPath: string,
    outputBytes: number,
    durationSeconds: number | null,
    sendPath: string | null = null,
    partsJson: string | null = null,
  ): void {
    this.db
      .prepare(
        `UPDATE jobs
         SET status = 'ready', output_path = ?, output_bytes = ?,
             duration_seconds = ?, send_path = ?, parts_json = ?,
             error = NULL, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        outputPath,
        outputBytes,
        durationSeconds,
        sendPath,
        partsJson,
        new Date().toISOString(),
        id,
      );
  }

  claimNextReady(): JobRecord | null {
    const row = this.db
      .prepare(
        `UPDATE jobs
         SET status = 'sending', updated_at = ?
         WHERE id = (
           SELECT id FROM jobs
           WHERE status = 'ready' AND output_path IS NOT NULL
           ORDER BY created_at ASC
           LIMIT 1
         )
         RETURNING *`,
      )
      .get(new Date().toISOString()) as Row | undefined;
    return row ? mapRow(row) : null;
  }

  markCompleted(id: string): void {
    this.db
      .prepare(
        `UPDATE jobs SET status = 'completed', error = NULL, updated_at = ? WHERE id = ?`,
      )
      .run(new Date().toISOString(), id);
  }

  markFailed(id: string, error: string): void {
    this.db
      .prepare(
        `UPDATE jobs SET status = 'failed', error = ?, updated_at = ? WHERE id = ?`,
      )
      .run(error.slice(0, 1000), new Date().toISOString(), id);
  }

  /**
   * Remove media references and identifying metadata once the media files
   * have been deleted. Only anonymous technical counters remain for usage
   * statistics and quotas.
   */
  markMediaCleared(id: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE jobs
         SET input_path = NULL, output_path = NULL, send_path = NULL,
             parts_json = NULL, original_name = NULL, sender_name = NULL,
             chat_jid = '', sender_jid = '',
             media_cleared_at = COALESCE(media_cleared_at, ?), updated_at = ?
         WHERE id = ?`,
      )
      .run(now, now, id);
  }

  listJobsPendingMediaCleanup(limit = 500): JobRecord[] {
    const safeLimit = Math.max(1, Math.min(2000, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT * FROM jobs
         WHERE status IN ('completed', 'failed') AND media_cleared_at IS NULL
         ORDER BY updated_at ASC
         LIMIT ${safeLimit}`,
      )
      .all() as Row[];
    return rows.map(mapRow);
  }

  getActiveJobIds(): string[] {
    const rows = this.db
      .prepare(
        `SELECT id FROM jobs
         WHERE status IN ('receiving', 'queued', 'processing', 'ready', 'sending')`,
      )
      .all() as Row[];
    return rows.map((row) => String(row.id));
  }

  getUsageStats(now = new Date()): UsageStats {
    const numberFrom = (value: unknown): number => {
      const parsed = Number(value ?? 0);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const totalRow = this.db
      .prepare(
        `SELECT
           COUNT(*) AS jobs,
           COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
           COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
           COALESCE(SUM(CASE WHEN status NOT IN ('completed', 'failed') THEN 1 ELSE 0 END), 0) AS active,
           COALESCE(SUM(CASE WHEN media_type = 'video' THEN 1 ELSE 0 END), 0) AS video_jobs,
           COALESCE(SUM(CASE WHEN media_type = 'image' THEN 1 ELSE 0 END), 0) AS image_jobs,
           COALESCE(SUM(duration_seconds), 0) AS duration_seconds,
           COALESCE(SUM(input_bytes), 0) AS input_bytes,
           COALESCE(SUM(output_bytes), 0) AS output_bytes,
           COALESCE(SUM(CASE WHEN media_cleared_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS media_deleted_jobs,
           COALESCE(SUM(CASE WHEN media_cleared_at IS NOT NULL
             THEN COALESCE(input_bytes, 0) + COALESCE(output_bytes, 0) ELSE 0 END), 0) AS media_deleted_bytes
         FROM jobs`,
      )
      .get() as Row | undefined;
    const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const recentRow = this.db
      .prepare(
        `SELECT
           COUNT(*) AS jobs,
           COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
           COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed,
           COALESCE(SUM(duration_seconds), 0) AS duration_seconds,
           COALESCE(SUM(input_bytes), 0) AS input_bytes,
           COALESCE(SUM(output_bytes), 0) AS output_bytes
         FROM jobs
         WHERE created_at >= ?`,
      )
      .get(since) as Row | undefined;

    return {
      generatedAt: new Date().toISOString(),
      total: {
        jobs: numberFrom(totalRow?.jobs),
        completed: numberFrom(totalRow?.completed),
        failed: numberFrom(totalRow?.failed),
        active: numberFrom(totalRow?.active),
        videoJobs: numberFrom(totalRow?.video_jobs),
        imageJobs: numberFrom(totalRow?.image_jobs),
        durationSeconds: numberFrom(totalRow?.duration_seconds),
        inputBytes: numberFrom(totalRow?.input_bytes),
        outputBytes: numberFrom(totalRow?.output_bytes),
        mediaDeletedJobs: numberFrom(totalRow?.media_deleted_jobs),
        mediaDeletedBytes: numberFrom(totalRow?.media_deleted_bytes),
      },
      last24h: {
        jobs: numberFrom(recentRow?.jobs),
        completed: numberFrom(recentRow?.completed),
        failed: numberFrom(recentRow?.failed),
        durationSeconds: numberFrom(recentRow?.duration_seconds),
        inputBytes: numberFrom(recentRow?.input_bytes),
        outputBytes: numberFrom(recentRow?.output_bytes),
      },
    };
  }

  deleteJob(id: string): boolean {
    const result = this.db
      .prepare(`DELETE FROM jobs WHERE id = ?`)
      .run(id);
    return Number(result.changes) > 0;
  }

  /** Called once at startup to recover from a crash or an interrupted run. */
  resetStaleJobs(): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE jobs SET status = 'queued', updated_at = ? WHERE status = 'processing'`,
      )
      .run(now);
    this.db
      .prepare(
        `UPDATE jobs SET status = 'ready', updated_at = ? WHERE status = 'sending'`,
      )
      .run(now);
    this.db
      .prepare(
        `UPDATE jobs SET status = 'failed', error = ?, updated_at = ? WHERE status = 'receiving'`,
      )
      .run("Bot berhenti saat mengunduh video.", now);
  }

  getJob(id: string): JobRecord | null {
    const row = this.db
      .prepare(`SELECT * FROM jobs WHERE id = ?`)
      .get(id) as Row | undefined;
    return row ? mapRow(row) : null;
  }

  listRecent(limit = 20): JobRecord[] {
    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const rows = this.db
      .prepare(
        `SELECT * FROM jobs ORDER BY created_at DESC LIMIT ${safeLimit}`,
      )
      .all() as Row[];
    return rows.map(mapRow);
  }

  close(): void {
    this.db.close();
  }
}
