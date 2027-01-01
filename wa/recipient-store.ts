import { createHash, randomBytes, randomInt } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { normalizeJid } from "../lib/whatsapp";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

export type VerificationStatus =
  | "pending"
  | "verified"
  | "expired"
  | "invalid";

export interface VerificationSession {
  token: string;
  code: string;
  codeExpiresAt: number;
}

export interface VerificationLookup {
  status: VerificationStatus;
  expiresAt: number | null;
}

export interface QuotaLimits {
  cooldownMs: number;
  phonePerDay: number;
  ipPerDay: number;
  globalPerDay: number;
}

export type QuotaReason =
  | "cooldown"
  | "phone_limit"
  | "ip_limit"
  | "global_limit";

export interface QuotaDecision {
  allowed: boolean;
  reason?: QuotaReason;
  retryAfterSeconds?: number;
}

interface VerificationRow {
  token_hash: string;
  verified_at: number | null;
  code_expires_at: number;
  consent_expires_at: number | null;
}

interface CountRow {
  count: number;
  oldest: number | null;
  newest: number | null;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function phoneBlockKey(phone: string): string {
  return `phone:${phone}`;
}

function jidBlockKey(jid: string): string {
  return `jid:${normalizeJid(jid)}`;
}

function retryAfter(expiresAt: number, now: number): number {
  return Math.max(1, Math.ceil((expiresAt - now) / 1000));
}

/**
 * Persistent anti-abuse state. This is intentionally separate from the job
 * database: verification codes, opt-outs, and rate limits must survive bot
 * restarts and must be authoritative at the bot, where sending actually runs.
 */
export class RecipientStore {
  private readonly db: DatabaseSync;
  private lastCleanupAt = 0;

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
      CREATE TABLE IF NOT EXISTS verification_sessions (
        token_hash TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        code_expires_at INTEGER NOT NULL,
        verified_at INTEGER,
        consent_expires_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_verification_phone
        ON verification_sessions(phone);
      CREATE INDEX IF NOT EXISTS idx_verification_code
        ON verification_sessions(phone, code_hash, verified_at, code_expires_at);

      CREATE TABLE IF NOT EXISTS recipient_blocks (
        identifier TEXT PRIMARY KEY,
        blocked_at INTEGER NOT NULL,
        reason TEXT
      );

      CREATE TABLE IF NOT EXISTS rate_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bucket TEXT NOT NULL,
        subject TEXT NOT NULL,
        job_id TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_rate_events_lookup
        ON rate_events(bucket, subject, created_at);

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  private cleanup(now: number): void {
    if (now - this.lastCleanupAt < HOUR_MS) return;
    this.lastCleanupAt = now;
    this.db
      .prepare(
        `DELETE FROM verification_sessions
         WHERE (verified_at IS NULL AND code_expires_at < ?)
            OR (verified_at IS NOT NULL AND consent_expires_at < ?)`,
      )
      .run(now - DAY_MS, now - DAY_MS);
    this.db
      .prepare("DELETE FROM rate_events WHERE created_at < ?")
      .run(now - 7 * DAY_MS);
  }

  isBlockedPhone(phone: string): boolean {
    return Boolean(
      this.db
        .prepare("SELECT 1 FROM recipient_blocks WHERE identifier = ?")
        .get(phoneBlockKey(phone)),
    );
  }

  isBlockedJid(jid: string): boolean {
    return Boolean(
      this.db
        .prepare("SELECT 1 FROM recipient_blocks WHERE identifier = ?")
        .get(jidBlockKey(jid)),
    );
  }

  blockRecipient({
    phone,
    jids = [],
    now,
    reason = "STOP",
  }: {
    phone?: string | null;
    jids?: Array<string | null | undefined>;
    now: number;
    reason?: string;
  }): void {
    const keys = new Set<string>();
    if (phone) keys.add(phoneBlockKey(phone));
    for (const jid of jids) {
      if (jid) keys.add(jidBlockKey(jid));
    }
    if (keys.size === 0) return;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const insert = this.db.prepare(
        `INSERT INTO recipient_blocks (identifier, blocked_at, reason)
         VALUES (?, ?, ?)
         ON CONFLICT(identifier) DO UPDATE SET
           blocked_at = excluded.blocked_at,
           reason = excluded.reason`,
      );
      for (const key of keys) insert.run(key, now, reason);
      if (phone) {
        this.db
          .prepare("DELETE FROM verification_sessions WHERE phone = ?")
          .run(phone);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  unblockRecipient({
    phone,
    jids = [],
  }: {
    phone?: string | null;
    jids?: Array<string | null | undefined>;
  }): void {
    const keys = new Set<string>();
    if (phone) keys.add(phoneBlockKey(phone));
    for (const jid of jids) {
      if (jid) keys.add(jidBlockKey(jid));
    }
    if (keys.size === 0) return;
    const remove = this.db.prepare(
      "DELETE FROM recipient_blocks WHERE identifier = ?",
    );
    this.db.exec("BEGIN IMMEDIATE");
    try {
      for (const key of keys) remove.run(key);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  createVerification({
    phone,
    now,
    codeTtlMs,
  }: {
    phone: string;
    now: number;
    codeTtlMs: number;
  }): VerificationSession {
    this.cleanup(now);
    const token = randomBytes(32).toString("base64url");
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const codeExpiresAt = now + codeTtlMs;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      // Do not delete older pending codes here. Otherwise anyone who knows a
      // victim's number could invalidate the victim's own code by requesting
      // a new one. Codes expire on their own and each is bound to its own
      // browser session token.
      this.db
        .prepare(
          `INSERT INTO verification_sessions
            (token_hash, phone, code_hash, created_at, code_expires_at, verified_at, consent_expires_at)
           VALUES (?, ?, ?, ?, ?, NULL, NULL)`,
        )
        .run(sha256(token), phone, sha256(code), now, codeExpiresAt);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return { token, code, codeExpiresAt };
  }

  verifyCode({
    phone,
    code,
    now,
    consentTtlMs,
  }: {
    phone: string;
    code: string;
    now: number;
    consentTtlMs: number;
  }): boolean {
    if (this.isBlockedPhone(phone)) return false;
    const codeHash = sha256(code.trim());

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db
        .prepare(
          `SELECT token_hash FROM verification_sessions
           WHERE phone = ? AND code_hash = ? AND verified_at IS NULL
             AND code_expires_at > ?
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(phone, codeHash, now) as { token_hash?: string } | undefined;
      if (!row?.token_hash) {
        this.db.exec("ROLLBACK");
        return false;
      }
      this.db
        .prepare(
          `UPDATE verification_sessions
           SET verified_at = ?, consent_expires_at = ?
           WHERE token_hash = ?`,
        )
        .run(now, now + consentTtlMs, row.token_hash);
      this.db
        .prepare(
          "DELETE FROM verification_sessions WHERE phone = ? AND verified_at IS NULL",
        )
        .run(phone);
      this.db.exec("COMMIT");
      return true;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  verificationStatus({
    phone,
    token,
    now,
  }: {
    phone: string;
    token: string;
    now: number;
  }): VerificationLookup {
    if (!token || this.isBlockedPhone(phone)) {
      return { status: "invalid", expiresAt: null };
    }
    const row = this.db
      .prepare(
        `SELECT token_hash, verified_at, code_expires_at, consent_expires_at
         FROM verification_sessions
         WHERE token_hash = ? AND phone = ?`,
      )
      .get(sha256(token), phone) as VerificationRow | undefined;
    if (!row) return { status: "invalid", expiresAt: null };

    if (row.verified_at !== null) {
      const expiresAt = Number(row.consent_expires_at ?? 0);
      return {
        status: expiresAt > now ? "verified" : "expired",
        expiresAt: expiresAt || null,
      };
    }
    const expiresAt = Number(row.code_expires_at);
    return {
      status: expiresAt > now ? "pending" : "expired",
      expiresAt,
    };
  }

  consumeRateLimit({
    bucket,
    subject,
    limit,
    windowMs,
    now,
  }: {
    bucket: string;
    subject: string;
    limit: number;
    windowMs: number;
    now: number;
  }): QuotaDecision {
    this.cleanup(now);
    const cutoff = now - windowMs;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db
        .prepare(
          `DELETE FROM rate_events
           WHERE bucket = ? AND subject = ? AND created_at <= ?`,
        )
        .run(bucket, subject, cutoff);
      const row = this.db
        .prepare(
          `SELECT COUNT(*) AS count, MIN(created_at) AS oldest
           FROM rate_events
           WHERE bucket = ? AND subject = ? AND created_at > ?`,
        )
        .get(bucket, subject, cutoff) as CountRow | undefined;
      const count = Number(row?.count ?? 0);
      if (count >= limit) {
        const oldest = Number(row?.oldest ?? now);
        this.db.exec("ROLLBACK");
        return {
          allowed: false,
          retryAfterSeconds: retryAfter(oldest + windowMs, now),
        };
      }
      this.db
        .prepare(
          `INSERT INTO rate_events (bucket, subject, job_id, created_at)
           VALUES (?, ?, NULL, ?)`,
        )
        .run(bucket, subject, now);
      this.db.exec("COMMIT");
      return { allowed: true };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  consumeJobQuota({
    phone,
    ipHash,
    jobId,
    now,
    limits,
  }: {
    phone: string;
    ipHash: string | null;
    jobId: string;
    now: number;
    limits: QuotaLimits;
  }): QuotaDecision {
    this.cleanup(now);
    const cutoff = now - DAY_MS;
    const countEvents = (bucket: string, subject: string) =>
      this.db
        .prepare(
          `SELECT COUNT(*) AS count, MIN(created_at) AS oldest, MAX(created_at) AS newest
           FROM rate_events
           WHERE bucket = ? AND subject = ? AND created_at > ?`,
        )
        .get(bucket, subject, cutoff) as CountRow | undefined;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (limits.cooldownMs > 0) {
        const row = this.db
          .prepare(
            `SELECT COUNT(*) AS count, MIN(created_at) AS oldest, MAX(created_at) AS newest
             FROM rate_events
             WHERE bucket = 'job-phone' AND subject = ? AND created_at > ?`,
          )
          .get(phone, now - limits.cooldownMs) as CountRow | undefined;
        const last = row?.newest === null || row?.newest === undefined
          ? null
          : Number(row.newest);
        if (last !== null) {
          this.db.exec("ROLLBACK");
          return {
            allowed: false,
            reason: "cooldown",
            retryAfterSeconds: retryAfter(last + limits.cooldownMs, now),
          };
        }
      }

      const phoneEvents = countEvents("job-phone", phone);
      if (Number(phoneEvents?.count ?? 0) >= limits.phonePerDay) {
        const oldest = Number(phoneEvents?.oldest ?? now);
        this.db.exec("ROLLBACK");
        return {
          allowed: false,
          reason: "phone_limit",
          retryAfterSeconds: retryAfter(oldest + DAY_MS, now),
        };
      }

      if (ipHash) {
        const ipEvents = countEvents("job-ip", ipHash);
        if (Number(ipEvents?.count ?? 0) >= limits.ipPerDay) {
          const oldest = Number(ipEvents?.oldest ?? now);
          this.db.exec("ROLLBACK");
          return {
            allowed: false,
            reason: "ip_limit",
            retryAfterSeconds: retryAfter(oldest + DAY_MS, now),
          };
        }
      }

      const globalEvents = countEvents("job-global", "all");
      if (Number(globalEvents?.count ?? 0) >= limits.globalPerDay) {
        const oldest = Number(globalEvents?.oldest ?? now);
        this.db.exec("ROLLBACK");
        return {
          allowed: false,
          reason: "global_limit",
          retryAfterSeconds: retryAfter(oldest + DAY_MS, now),
        };
      }

      const insert = this.db.prepare(
        `INSERT INTO rate_events (bucket, subject, job_id, created_at)
         VALUES (?, ?, ?, ?)`,
      );
      insert.run("job-phone", phone, jobId, now);
      if (ipHash) insert.run("job-ip", ipHash, jobId, now);
      insert.run("job-global", "all", jobId, now);
      this.db.exec("COMMIT");
      return { allowed: true };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  isSendingPaused(envForced: boolean): boolean {
    return envForced || this.getSetting("sending_paused") === "1";
  }

  setSendingPaused(paused: boolean, now: number): void {
    this.setSetting("sending_paused", paused ? "1" : "0", now);
  }

  private getSetting(key: string): string | null {
    const row = this.db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .get(key) as { value?: string } | undefined;
    return typeof row?.value === "string" ? row.value : null;
  }

  private setSetting(key: string, value: string, now: number): void {
    this.db
      .prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`,
      )
      .run(key, value, now);
  }

  close(): void {
    this.db.close();
  }
}
