import { createHash, randomBytes, randomInt } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { normalizeJid } from "../lib/whatsapp";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
export const MAX_VERIFICATION_ATTEMPTS = 5;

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
  remainingUploads?: number;
  identity?: VerifiedRecipientIdentity;
}

export interface VerifiedRecipientIdentity {
  jid: string;
  phone: string;
  displayName: string;
  groupJid: string;
}

export type InboundVerificationResult =
  | {
      verified: true;
      expiresAt: number;
      remainingUploads: number;
    }
  | {
      verified: false;
      reason: "invalid_code" | "expired" | "blocked" | "conflict";
    };

export type VerifyCodeResult =
  | {
      verified: true;
      expiresAt: number;
      remainingUploads: number;
    }
  | {
      verified: false;
      reason:
        | "invalid_code"
        | "expired"
        | "invalid_session"
        | "ip_mismatch"
        | "locked"
        | "conflict";
      expiresAt?: number;
      attemptsRemaining?: number;
    };

export type VerifiedUploadReason =
  | "invalid_session"
  | "not_verified"
  | "ip_mismatch"
  | "expired"
  | "upload_limit"
  | "global_limit";

export interface VerifiedUploadDecision {
  allowed: boolean;
  reason?: VerifiedUploadReason;
  expiresAt?: number;
  remainingUploads?: number;
  retryAfterSeconds?: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds?: number;
}

interface VerificationRow {
  token_hash: string;
  phone: string;
  code_hash: string;
  request_ip_hash: string | null;
  verified_ip_hash: string | null;
  verified_at: number | null;
  code_expires_at: number;
  consent_expires_at: number | null;
  upload_count: number;
  failed_attempts: number;
  wa_jid: string | null;
  wa_name: string | null;
  group_jid: string | null;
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

const INBOUND_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateInboundCode(length = 8): string {
  let code = "";
  for (let index = 0; index < length; index += 1) {
    code += INBOUND_CODE_ALPHABET[randomInt(INBOUND_CODE_ALPHABET.length)];
  }
  return code;
}

function verifiedIdentity(row: VerificationRow): VerifiedRecipientIdentity | undefined {
  if (!row.wa_jid || !row.group_jid) return undefined;
  return {
    jid: row.wa_jid,
    phone: row.phone,
    displayName: row.wa_name?.trim() || "Pengguna ClearClip",
    groupJid: row.group_jid,
  };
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
        consent_expires_at INTEGER,
        request_ip_hash TEXT,
        verified_ip_hash TEXT,
        upload_count INTEGER NOT NULL DEFAULT 0,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        wa_jid TEXT,
        wa_name TEXT,
        group_jid TEXT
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
    this.ensureColumn("verification_sessions", "request_ip_hash", "TEXT");
    this.ensureColumn("verification_sessions", "verified_ip_hash", "TEXT");
    this.ensureColumn(
      "verification_sessions",
      "upload_count",
      "INTEGER NOT NULL DEFAULT 0",
    );
    this.ensureColumn(
      "verification_sessions",
      "failed_attempts",
      "INTEGER NOT NULL DEFAULT 0",
    );
    this.ensureColumn("verification_sessions", "wa_jid", "TEXT");
    this.ensureColumn("verification_sessions", "wa_name", "TEXT");
    this.ensureColumn("verification_sessions", "group_jid", "TEXT");
    // Sessions created by the old inbound-code flow are not bound to an IP and
    // must not survive the switch to the OTP flow.
    this.db.exec(
      "DELETE FROM verification_sessions WHERE request_ip_hash IS NULL",
    );
  }

  private ensureColumn(
    table: "verification_sessions",
    column: string,
    definition: string,
  ): void {
    const columns = this.db
      .prepare(`PRAGMA table_info(${table})`)
      .all() as Array<{ name?: string }>;
    if (columns.some((entry) => entry.name === column)) return;
    this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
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
    ipHash,
    now,
    codeTtlMs,
    codeStyle = "digits",
  }: {
    phone: string;
    ipHash: string;
    now: number;
    codeTtlMs: number;
    codeStyle?: "digits" | "inbound";
  }): VerificationSession {
    if (!ipHash) throw new Error("IP hash verifikasi wajib diisi.");
    this.cleanup(now);
    const token = randomBytes(32).toString("base64url");
    const code =
      codeStyle === "inbound"
        ? generateInboundCode(8)
        : String(randomInt(0, 1_000_000)).padStart(6, "0");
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
            (token_hash, phone, code_hash, created_at, code_expires_at, verified_at, consent_expires_at, request_ip_hash, upload_count, failed_attempts)
           VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, 0, 0)`,
        )
        .run(sha256(token), phone, sha256(code), now, codeExpiresAt, ipHash);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return { token, code, codeExpiresAt };
  }

  verifyCode({
    phone,
    token,
    code,
    ipHash,
    now,
    consentTtlMs,
    uploadLimit,
  }: {
    phone: string;
    token: string;
    code: string;
    ipHash: string;
    now: number;
    consentTtlMs: number;
    uploadLimit: number;
  }): VerifyCodeResult {
    if (!token || !ipHash || this.isBlockedPhone(phone)) {
      return { verified: false, reason: "invalid_session" };
    }
    const codeHash = sha256(code.trim());

    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db
        .prepare(
          `SELECT token_hash, phone, code_hash, request_ip_hash,
                  verified_ip_hash, verified_at, code_expires_at,
                  consent_expires_at, upload_count, failed_attempts
           FROM verification_sessions
           WHERE token_hash = ? AND phone = ?`,
        )
        .get(sha256(token), phone) as VerificationRow | undefined;
      if (!row) {
        this.db.exec("ROLLBACK");
        return { verified: false, reason: "invalid_session" };
      }
      if (!row.request_ip_hash || row.request_ip_hash !== ipHash) {
        this.db.exec("ROLLBACK");
        return { verified: false, reason: "ip_mismatch" };
      }

      if (row.verified_at !== null) {
        if (row.verified_ip_hash !== ipHash) {
          this.db.exec("ROLLBACK");
          return { verified: false, reason: "ip_mismatch" };
        }
        const expiresAt = Number(row.consent_expires_at ?? 0);
        this.db.exec("ROLLBACK");
        if (expiresAt <= now) {
          return { verified: false, reason: "expired", expiresAt };
        }
        return {
          verified: true,
          expiresAt,
          remainingUploads: Math.max(0, uploadLimit - row.upload_count),
        };
      }

      const codeExpiresAt = Number(row.code_expires_at);
      if (codeExpiresAt <= now) {
        this.db.exec("ROLLBACK");
        return {
          verified: false,
          reason: "expired",
          expiresAt: codeExpiresAt,
        };
      }
      if (row.failed_attempts >= MAX_VERIFICATION_ATTEMPTS) {
        this.db.exec("ROLLBACK");
        return { verified: false, reason: "locked", attemptsRemaining: 0 };
      }

      if (row.code_hash !== codeHash) {
        const attempts = row.failed_attempts + 1;
        this.db
          .prepare(
            `UPDATE verification_sessions
             SET failed_attempts = ?
             WHERE token_hash = ? AND verified_at IS NULL`,
          )
          .run(attempts, row.token_hash);
        this.db.exec("COMMIT");
        const attemptsRemaining = Math.max(
          0,
          MAX_VERIFICATION_ATTEMPTS - attempts,
        );
        return {
          verified: false,
          reason: attemptsRemaining === 0 ? "locked" : "invalid_code",
          attemptsRemaining,
        };
      }

      // Only one live verification window may exist for a phone + IP pair.
      // Confirming a second pending code must not grant another 4 uploads.
      const existing = this.db
        .prepare(
          `SELECT consent_expires_at FROM verification_sessions
           WHERE phone = ? AND request_ip_hash = ? AND verified_at IS NOT NULL
             AND verified_ip_hash = ? AND token_hash != ?
             AND consent_expires_at > ?
           ORDER BY consent_expires_at DESC LIMIT 1`,
        )
        .get(
          phone,
          ipHash,
          ipHash,
          row.token_hash,
          now,
        ) as { consent_expires_at?: number } | undefined;
      if (existing?.consent_expires_at) {
        this.db.exec("ROLLBACK");
        return {
          verified: false,
          reason: "conflict",
          expiresAt: Number(existing.consent_expires_at),
        };
      }

      const expiresAt = now + consentTtlMs;
      this.db
        .prepare(
          `UPDATE verification_sessions
           SET verified_at = ?, verified_ip_hash = ?, consent_expires_at = ?
           WHERE token_hash = ?`,
        )
        .run(now, ipHash, expiresAt, row.token_hash);
      this.db.exec("COMMIT");
      return {
        verified: true,
        expiresAt,
        remainingUploads: Math.max(0, uploadLimit - row.upload_count),
      };
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  /**
   * Complete a challenge that was started in the browser, using a code sent
   * inbound from the verified WhatsApp identity. The bridge has already
   * checked live group membership; here the code/phone binding, expiry, and
   * group fingerprint are checked again before binding the identity.
   */
  completeInboundVerification({
    phone,
    code,
    groupJid,
    mentionJid,
    displayName,
    now,
    consentTtlMs,
    uploadLimit,
  }: {
    phone: string;
    code: string;
    groupJid: string;
    mentionJid: string;
    displayName: string | null;
    now: number;
    consentTtlMs: number;
    uploadLimit: number;
  }): InboundVerificationResult {
    if (!phone || this.isBlockedPhone(phone)) {
      return { verified: false, reason: "blocked" };
    }
    this.cleanup(now);
    const row = this.db
      .prepare(
        `SELECT token_hash, phone, code_hash, request_ip_hash,
                verified_ip_hash, verified_at, code_expires_at,
                consent_expires_at, upload_count, failed_attempts,
                wa_jid, wa_name, group_jid
         FROM verification_sessions
         WHERE phone = ? AND code_hash = ?
         ORDER BY (verified_at IS NOT NULL) DESC, created_at DESC
         LIMIT 1`,
      )
      .get(phone, sha256(code.trim().toUpperCase())) as VerificationRow | undefined;
    if (!row) return { verified: false, reason: "invalid_code" };

    if (row.verified_at !== null) {
      const expiresAt = Number(row.consent_expires_at ?? 0);
      if (expiresAt <= now) return { verified: false, reason: "expired" };
      return {
        verified: true,
        expiresAt,
        remainingUploads: Math.max(0, uploadLimit - row.upload_count),
      };
    }
    if (Number(row.code_expires_at) <= now) {
      return { verified: false, reason: "expired" };
    }
    if (!row.request_ip_hash) {
      return { verified: false, reason: "invalid_code" };
    }

    const expiresAt = now + consentTtlMs;
    const normalizedName =
      typeof displayName === "string" && displayName.trim()
        ? displayName.trim().slice(0, 80)
        : null;
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const existing = this.db
        .prepare(
          `SELECT consent_expires_at FROM verification_sessions
           WHERE phone = ? AND request_ip_hash = ? AND verified_at IS NOT NULL
             AND verified_ip_hash = ? AND token_hash != ?
             AND consent_expires_at > ?
           ORDER BY consent_expires_at DESC LIMIT 1`,
        )
        .get(
          phone,
          row.request_ip_hash,
          row.request_ip_hash,
          row.token_hash,
          now,
        ) as { consent_expires_at?: number } | undefined;
      if (existing?.consent_expires_at) {
        this.db.exec("ROLLBACK");
        return { verified: false, reason: "conflict" };
      }
      this.db
        .prepare(
          `UPDATE verification_sessions
           SET verified_at = ?, verified_ip_hash = ?, consent_expires_at = ?,
               wa_jid = ?, wa_name = ?, group_jid = ?
           WHERE token_hash = ? AND verified_at IS NULL`,
        )
        .run(
          now,
          row.request_ip_hash,
          expiresAt,
          mentionJid,
          normalizedName,
          groupJid,
          row.token_hash,
        );
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return {
      verified: true,
      expiresAt,
      remainingUploads: Math.max(0, uploadLimit - row.upload_count),
    };
  }

  activeVerifiedExpiry({
    phone,
    ipHash,
    now,
  }: {
    phone: string;
    ipHash: string;
    now: number;
  }): number | null {
    const row = this.db
      .prepare(
        `SELECT MAX(consent_expires_at) AS expires_at
         FROM verification_sessions
         WHERE phone = ? AND request_ip_hash = ? AND verified_at IS NOT NULL
           AND verified_ip_hash = ? AND consent_expires_at > ?`,
      )
      .get(phone, ipHash, ipHash, now) as
      | { expires_at?: number | null }
      | undefined;
    return row?.expires_at == null ? null : Number(row.expires_at);
  }

  revokeVerification(token: string): void {
    this.db
      .prepare(
        "DELETE FROM verification_sessions WHERE token_hash = ? AND verified_at IS NULL",
      )
      .run(sha256(token));
  }

  verificationStatus({
    phone,
    token,
    now,
    ipHash,
    uploadLimit,
  }: {
    phone: string;
    token: string;
    now: number;
    ipHash: string;
    uploadLimit: number;
  }): VerificationLookup {
    if (!token || !ipHash || this.isBlockedPhone(phone)) {
      return { status: "invalid", expiresAt: null };
    }
    const row = this.db
      .prepare(
        `SELECT token_hash, phone, code_hash, request_ip_hash,
                verified_ip_hash, verified_at, code_expires_at,
                consent_expires_at, upload_count, failed_attempts,
                wa_jid, wa_name, group_jid
         FROM verification_sessions
         WHERE token_hash = ? AND phone = ?`,
      )
      .get(sha256(token), phone) as VerificationRow | undefined;
    if (!row) return { status: "invalid", expiresAt: null };
    if (!row.request_ip_hash || row.request_ip_hash !== ipHash) {
      return { status: "invalid", expiresAt: null };
    }

    if (row.verified_at !== null) {
      if (row.verified_ip_hash !== ipHash) {
        return { status: "invalid", expiresAt: null };
      }
      const expiresAt = Number(row.consent_expires_at ?? 0);
      return {
        status: expiresAt > now ? "verified" : "expired",
        expiresAt: expiresAt || null,
        ...(expiresAt > now
          ? {
              remainingUploads: Math.max(
                0,
                uploadLimit - row.upload_count,
              ),
              ...(verifiedIdentity(row)
                ? { identity: verifiedIdentity(row) }
                : {}),
            }
          : {}),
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
  }): RateLimitDecision {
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

  consumeVerifiedUpload({
    phone,
    token,
    ipHash,
    jobId,
    now,
    limit,
    globalPerDay,
  }: {
    phone: string;
    token: string;
    ipHash: string;
    jobId: string;
    now: number;
    limit: number;
    globalPerDay: number;
  }): VerifiedUploadDecision {
    if (!token || !ipHash || this.isBlockedPhone(phone)) {
      return { allowed: false, reason: "invalid_session" };
    }
    this.cleanup(now);
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const row = this.db
        .prepare(
          `SELECT token_hash, phone, code_hash, request_ip_hash,
                  verified_ip_hash, verified_at, code_expires_at,
                  consent_expires_at, upload_count, failed_attempts
           FROM verification_sessions
           WHERE token_hash = ? AND phone = ?`,
        )
        .get(sha256(token), phone) as VerificationRow | undefined;
      if (!row) {
        this.db.exec("ROLLBACK");
        return { allowed: false, reason: "invalid_session" };
      }
      if (!row.request_ip_hash || row.request_ip_hash !== ipHash) {
        this.db.exec("ROLLBACK");
        return { allowed: false, reason: "ip_mismatch" };
      }
      if (row.verified_at === null) {
        this.db.exec("ROLLBACK");
        return { allowed: false, reason: "not_verified" };
      }
      if (row.verified_ip_hash !== ipHash) {
        this.db.exec("ROLLBACK");
        return { allowed: false, reason: "ip_mismatch" };
      }
      const expiresAt = Number(row.consent_expires_at ?? 0);
      if (expiresAt <= now) {
        this.db.exec("ROLLBACK");
        return { allowed: false, reason: "expired", expiresAt };
      }
      if (row.upload_count >= limit) {
        this.db.exec("ROLLBACK");
        return {
          allowed: false,
          reason: "upload_limit",
          expiresAt,
          remainingUploads: 0,
          retryAfterSeconds: retryAfter(expiresAt, now),
        };
      }

      const globalEvents = this.db
        .prepare(
          `SELECT COUNT(*) AS count, MIN(created_at) AS oldest
           FROM rate_events
           WHERE bucket = 'job-global' AND subject = 'all' AND created_at > ?`,
        )
        .get(now - DAY_MS) as CountRow | undefined;
      if (Number(globalEvents?.count ?? 0) >= globalPerDay) {
        this.db.exec("ROLLBACK");
        const oldest = Number(globalEvents?.oldest ?? now);
        return {
          allowed: false,
          reason: "global_limit",
          retryAfterSeconds: retryAfter(oldest + DAY_MS, now),
        };
      }

      const nextCount = row.upload_count + 1;
      this.db
        .prepare(
          `UPDATE verification_sessions
           SET upload_count = ?
           WHERE token_hash = ? AND verified_at IS NOT NULL`,
        )
        .run(nextCount, row.token_hash);
      this.db
        .prepare(
          `INSERT INTO rate_events (bucket, subject, job_id, created_at)
           VALUES ('job-global', 'all', ?, ?)`,
        )
        .run(jobId, now);
      this.db.exec("COMMIT");
      return {
        allowed: true,
        expiresAt,
        remainingUploads: Math.max(0, limit - nextCount),
      };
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
