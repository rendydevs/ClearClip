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
}

export interface CreateJobInput {
  id: string;
  messageId: string;
  chatJid: string;
  senderJid: string;
  senderName: string | null;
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
        updated_at TEXT NOT NULL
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
          (id, message_id, chat_jid, sender_jid, sender_name, status, mime_type,
           source, original_name, media_type, parts, split_consent,
           created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'receiving', ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.id,
        input.messageId,
        input.chatJid,
        input.senderJid,
        input.senderName,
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
