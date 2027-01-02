import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { RecipientStore } from "../wa/recipient-store";

const PHONE = "628123456789";
const PHONE_B = "628123456780";
const PHONE_C = "628123456781";
const IP_A = "ip-hash-a";
const IP_B = "ip-hash-b";
const DAY_MS = 24 * 60 * 60 * 1000;
const CODE_TTL_MS = 3 * 60 * 1000;
const VERIFIED_TTL_MS = 10 * 60 * 1000;
const UPLOAD_LIMIT = 4;
const tempDirs: string[] = [];
const stores: RecipientStore[] = [];

async function openStore(dbPath?: string) {
  let file = dbPath;
  if (!file) {
    const dir = await mkdtemp(path.join(os.tmpdir(), "clearclip-recipient-"));
    tempDirs.push(dir);
    file = path.join(dir, "recipients.sqlite");
  }
  const store = new RecipientStore(file);
  stores.push(store);
  return { store, dbPath: file };
}

afterEach(async () => {
  for (const store of stores.splice(0)) {
    try {
      store.close();
    } catch {
      // Already closed by an individual test.
    }
  }
  await Promise.all(
    tempDirs.splice(0).map((dir) =>
      rm(dir, { recursive: true, force: true }),
    ),
  );
});

function issue(
  store: RecipientStore,
  {
    phone = PHONE,
    ipHash = IP_A,
    now,
    codeTtlMs = CODE_TTL_MS,
  }: {
    phone?: string;
    ipHash?: string;
    now: number;
    codeTtlMs?: number;
  },
) {
  return store.createVerification({
    phone,
    ipHash,
    now,
    codeTtlMs,
  });
}

function confirm(
  store: RecipientStore,
  session: { token: string; code: string },
  {
    phone = PHONE,
    ipHash = IP_A,
    now,
    consentTtlMs = VERIFIED_TTL_MS,
    uploadLimit = UPLOAD_LIMIT,
    code = session.code,
  }: {
    phone?: string;
    ipHash?: string;
    now: number;
    consentTtlMs?: number;
    uploadLimit?: number;
    code?: string;
  },
) {
  return store.verifyCode({
    phone,
    token: session.token,
    code,
    ipHash,
    now,
    consentTtlMs,
    uploadLimit,
  });
}

describe("RecipientStore OTP verification", () => {
  it("verifies with the matching phone, token, code, and IP", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = issue(store, { now });

    expect(session.code).toMatch(/^\d{6}$/);
    expect(session.token.length).toBeGreaterThan(20);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }),
    ).toEqual({ status: "pending", expiresAt: now + CODE_TTL_MS });
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now,
        ipHash: IP_B,
        uploadLimit: UPLOAD_LIMIT,
      }),
    ).toEqual({ status: "invalid", expiresAt: null });

    const wrongCode = session.code === "000000" ? "111111" : "000000";
    expect(
      confirm(store, session, { now, code: wrongCode }),
    ).toMatchObject({
      verified: false,
      reason: "invalid_code",
      attemptsRemaining: 4,
    });
    expect(
      confirm(store, session, { now, ipHash: IP_B }),
    ).toEqual({ verified: false, reason: "ip_mismatch" });

    const result = confirm(store, session, { now: now + 1_000 });
    expect(result).toEqual({
      verified: true,
      expiresAt: now + 1_000 + VERIFIED_TTL_MS,
      remainingUploads: UPLOAD_LIMIT,
    });
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 2_000,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }),
    ).toEqual({
      status: "verified",
      expiresAt: now + 1_000 + VERIFIED_TTL_MS,
      remainingUploads: UPLOAD_LIMIT,
    });
    // Re-submitting the same verified session is idempotent for this browser.
    expect(confirm(store, session, { now: now + 3_000 })).toEqual({
      verified: true,
      expiresAt: now + 1_000 + VERIFIED_TTL_MS,
      remainingUploads: UPLOAD_LIMIT,
    });
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 4_000,
        ipHash: IP_B,
        uploadLimit: UPLOAD_LIMIT,
      }).status,
    ).toBe("invalid");
  });

  it("limits wrong codes to five attempts and locks the session", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = issue(store, { now });
    const wrongCode = session.code === "000000" ? "111111" : "000000";

    for (const attemptsRemaining of [4, 3, 2, 1]) {
      expect(
        confirm(store, session, { now, code: wrongCode }),
      ).toMatchObject({
        verified: false,
        reason: "invalid_code",
        attemptsRemaining,
      });
    }
    expect(confirm(store, session, { now, code: wrongCode })).toMatchObject({
      verified: false,
      reason: "locked",
      attemptsRemaining: 0,
    });
    expect(confirm(store, session, { now })).toEqual({
      verified: false,
      reason: "locked",
      attemptsRemaining: 0,
    });
  });

  it("expires a 3-minute code before it is confirmed", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = issue(store, { now });

    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + CODE_TTL_MS - 1,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }).status,
    ).toBe("pending");
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + CODE_TTL_MS,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }),
    ).toEqual({ status: "expired", expiresAt: now + CODE_TTL_MS });
    expect(confirm(store, session, { now: now + CODE_TTL_MS })).toEqual({
      verified: false,
      reason: "expired",
      expiresAt: now + CODE_TTL_MS,
    });
  });

  it("keeps pending codes independent but allows only one verified window", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const first = issue(store, { now });
    const second = issue(store, { now: now + 100 });

    expect(confirm(store, first, { now: now + 200 })).toMatchObject({
      verified: true,
    });
    expect(
      confirm(store, second, { now: now + 250 }),
    ).toMatchObject({
      verified: false,
      reason: "conflict",
      expiresAt: now + 200 + VERIFIED_TTL_MS,
    });
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: second.token,
        now: now + 300,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }).status,
    ).toBe("pending");
    expect(
      store.activeVerifiedExpiry({ phone: PHONE, ipHash: IP_A, now: now + 300 }),
    ).toBe(now + 200 + VERIFIED_TTL_MS);

    // A different IP can start its own flow; the first phone+IP is unaffected.
    expect(
      store.activeVerifiedExpiry({ phone: PHONE, ipHash: IP_B, now: now + 300 }),
    ).toBeNull();
    const otherIp = issue(store, {
      phone: PHONE,
      ipHash: IP_B,
      now: now + 300,
    });
    expect(
      confirm(store, otherIp, { now: now + 400, ipHash: IP_B }),
    ).toMatchObject({ verified: true });
  });

  it("allows four uploads for ten minutes per verified phone and IP", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = issue(store, { now });
    expect(confirm(store, session, { now })).toMatchObject({ verified: true });

    for (const remainingUploads of [3, 2, 1, 0]) {
      expect(
        store.consumeVerifiedUpload({
          phone: PHONE,
          token: session.token,
          ipHash: IP_A,
          jobId: `job-${remainingUploads}`,
          now,
          limit: UPLOAD_LIMIT,
          globalPerDay: 50,
        }),
      ).toEqual({
        allowed: true,
        expiresAt: now + VERIFIED_TTL_MS,
        remainingUploads,
      });
    }
    expect(
      store.consumeVerifiedUpload({
        phone: PHONE,
        token: session.token,
        ipHash: IP_A,
        jobId: "job-over-limit",
        now,
        limit: UPLOAD_LIMIT,
        globalPerDay: 50,
      }),
    ).toMatchObject({
      allowed: false,
      reason: "upload_limit",
      remainingUploads: 0,
      expiresAt: now + VERIFIED_TTL_MS,
    });
    expect(
      store.consumeVerifiedUpload({
        phone: PHONE,
        token: session.token,
        ipHash: IP_B,
        jobId: "job-wrong-ip",
        now,
        limit: UPLOAD_LIMIT,
        globalPerDay: 50,
      }),
    ).toEqual({ allowed: false, reason: "ip_mismatch" });
    expect(
      store.consumeVerifiedUpload({
        phone: PHONE,
        token: session.token,
        ipHash: IP_A,
        jobId: "job-expired",
        now: now + VERIFIED_TTL_MS,
        limit: UPLOAD_LIMIT,
        globalPerDay: 50,
      }),
    ).toEqual({
      allowed: false,
      reason: "expired",
      expiresAt: now + VERIFIED_TTL_MS,
    });
    expect(
      store.activeVerifiedExpiry({ phone: PHONE, ipHash: IP_A, now: now + VERIFIED_TTL_MS }),
    ).toBeNull();

    const fresh = issue(store, { now: now + VERIFIED_TTL_MS });
    expect(
      confirm(store, fresh, { now: now + VERIFIED_TTL_MS + 1 }),
    ).toMatchObject({ verified: true, remainingUploads: UPLOAD_LIMIT });
    expect(
      store.consumeVerifiedUpload({
        phone: PHONE,
        token: fresh.token,
        ipHash: IP_A,
        jobId: "job-fresh",
        now: now + VERIFIED_TTL_MS + 2,
        limit: UPLOAD_LIMIT,
        globalPerDay: 50,
      }),
    ).toMatchObject({ allowed: true, remainingUploads: UPLOAD_LIMIT - 1 });
  });

  it("keeps a global daily ceiling across verified phone and IP pairs", async () => {
    const { store } = await openStore();
    const base = 1_800_000_000_000;
    const verifiedTtl = 2 * DAY_MS;
    const sessions = [] as Array<{ token: string; code: string; phone: string; ipHash: string }>;
    for (const [index, phone] of [PHONE, PHONE_B, PHONE_C].entries()) {
      const ipHash = `ip-${index}`;
      const session = issue(store, { phone, ipHash, now: base });
      expect(
        confirm(store, session, {
          phone,
          ipHash,
          now: base + 1,
          consentTtlMs: verifiedTtl,
        }),
      ).toMatchObject({ verified: true });
      sessions.push({ ...session, phone, ipHash });
    }
    for (const session of sessions.slice(0, 2)) {
      expect(
        store.consumeVerifiedUpload({
          phone: session.phone,
          token: session.token,
          ipHash: session.ipHash,
          jobId: `job-${session.phone}`,
          now: base + 2,
          limit: UPLOAD_LIMIT,
          globalPerDay: 2,
        }),
      ).toMatchObject({ allowed: true });
    }
    const last = sessions[2];
    expect(
      store.consumeVerifiedUpload({
        phone: last.phone,
        token: last.token,
        ipHash: last.ipHash,
        jobId: "job-global-limit",
        now: base + 3,
        limit: UPLOAD_LIMIT,
        globalPerDay: 2,
      }),
    ).toMatchObject({
      allowed: false,
      reason: "global_limit",
      retryAfterSeconds: DAY_MS / 1000,
    });
    expect(
      store.consumeVerifiedUpload({
        phone: last.phone,
        token: last.token,
        ipHash: last.ipHash,
        jobId: "job-next-day",
        now: base + DAY_MS + 5,
        limit: UPLOAD_LIMIT,
        globalPerDay: 2,
      }),
    ).toMatchObject({ allowed: true, remainingUploads: UPLOAD_LIMIT - 1 });
  });

  it("deletes sessions when a recipient blocks the bot and after resume needs a new code", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = issue(store, { now });
    expect(confirm(store, session, { now })).toMatchObject({ verified: true });

    store.blockRecipient({
      phone: PHONE,
      jids: [PHONE + "@s.whatsapp.net", "12345@lid"],
      now,
    });
    expect(store.isBlockedPhone(PHONE)).toBe(true);
    expect(store.isBlockedJid(PHONE + "@s.whatsapp.net")).toBe(true);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 1,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }).status,
    ).toBe("invalid");
    expect(
      store.consumeVerifiedUpload({
        phone: PHONE,
        token: session.token,
        ipHash: IP_A,
        jobId: "job-blocked",
        now: now + 2,
        limit: UPLOAD_LIMIT,
        globalPerDay: 50,
      }),
    ).toEqual({ allowed: false, reason: "invalid_session" });

    store.unblockRecipient({
      phone: PHONE,
      jids: [PHONE + "@s.whatsapp.net"],
    });
    expect(store.isBlockedPhone(PHONE)).toBe(false);
    expect(store.isBlockedJid("12345@lid")).toBe(true);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 3,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }).status,
    ).toBe("invalid");
    const fresh = issue(store, { now: now + 4 });
    expect(confirm(store, fresh, { now: now + 5 })).toMatchObject({
      verified: true,
    });
  });

  it("persists verified sessions and the sending pause setting", async () => {
    const { store, dbPath } = await openStore();
    const now = 1_800_000_000_000;
    const session = issue(store, { now });
    expect(confirm(store, session, { now })).toMatchObject({ verified: true });
    store.setSendingPaused(true, now);
    store.close();

    const reopened = await openStore(dbPath);
    expect(
      reopened.store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 1,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }),
    ).toMatchObject({ status: "verified", remainingUploads: UPLOAD_LIMIT });
    expect(reopened.store.isSendingPaused(false)).toBe(true);
    expect(reopened.store.isSendingPaused(true)).toBe(true);
    reopened.store.setSendingPaused(false, now + 2);
    expect(reopened.store.isSendingPaused(false)).toBe(false);
    expect(reopened.store.isSendingPaused(true)).toBe(true);
  });

  it("ignores legacy sessions that were not bound to an IP", async () => {
    const { store, dbPath } = await openStore();
    const now = 1_800_000_000_000;
    const session = issue(store, { now });
    store.close();

    // Simulate a row created by the previous inbound-code schema.
    const { DatabaseSync } = await import("node:sqlite");
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb
      .prepare(
        "UPDATE verification_sessions SET request_ip_hash = NULL, verified_ip_hash = NULL WHERE phone = ?",
      )
      .run(PHONE);
    legacyDb.close();

    const reopened = await openStore(dbPath);
    expect(
      reopened.store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }).status,
    ).toBe("invalid");
  });
});

describe("RecipientStore inbound group verification", () => {
  const GROUP = "120363434809482609@g.us";
  const LID = "999111111111@lid";

  it("creates an 8-character inbound code, binds the sender identity, and exposes it only when verified", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = store.createVerification({
      phone: PHONE,
      ipHash: IP_A,
      now,
      codeTtlMs: CODE_TTL_MS,
      codeStyle: "inbound",
    });
    expect(session.code).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }),
    ).toMatchObject({ status: "pending" });

    const completed = store.completeInboundVerification({
      phone: PHONE,
      code: session.code.toLowerCase(),
      groupJid: GROUP,
      mentionJid: LID,
      displayName: "  Pengguna   Uji  ",
      now: now + 1000,
      consentTtlMs: VERIFIED_TTL_MS,
      uploadLimit: UPLOAD_LIMIT,
    });
    expect(completed).toEqual({
      verified: true,
      expiresAt: now + 1000 + VERIFIED_TTL_MS,
      remainingUploads: UPLOAD_LIMIT,
    });
    const status = store.verificationStatus({
      phone: PHONE,
      token: session.token,
      now: now + 2000,
      ipHash: IP_A,
      uploadLimit: UPLOAD_LIMIT,
    });
    expect(status).toMatchObject({
      status: "verified",
      remainingUploads: UPLOAD_LIMIT,
      identity: {
        jid: LID,
        phone: PHONE,
        displayName: "Pengguna   Uji",
        groupJid: GROUP,
      },
    });
    expect(
      store.completeInboundVerification({
        phone: PHONE,
        code: session.code,
        groupJid: GROUP,
        mentionJid: LID,
        displayName: "Pengguna Uji",
        now: now + 3000,
        consentTtlMs: VERIFIED_TTL_MS,
        uploadLimit: UPLOAD_LIMIT,
      }).verified,
    ).toBe(true);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 1000 + VERIFIED_TTL_MS + 1,
        ipHash: IP_A,
        uploadLimit: UPLOAD_LIMIT,
      }).status,
    ).toBe("expired");
  });

  it("rejects a wrong sender phone, an expired code, and a blocked phone without granting a session", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = store.createVerification({
      phone: PHONE,
      ipHash: IP_A,
      now,
      codeTtlMs: CODE_TTL_MS,
      codeStyle: "inbound",
    });
    const base = {
      code: session.code,
      groupJid: GROUP,
      mentionJid: LID,
      displayName: "Pengguna",
      now,
      consentTtlMs: VERIFIED_TTL_MS,
      uploadLimit: UPLOAD_LIMIT,
    };
    expect(
      store.completeInboundVerification({ ...base, phone: PHONE_B }),
    ).toEqual({ verified: false, reason: "invalid_code" });
    expect(
      store.completeInboundVerification({
        ...base,
        phone: PHONE,
        now: now + CODE_TTL_MS,
      }),
    ).toEqual({ verified: false, reason: "expired" });
    store.blockRecipient({ phone: PHONE, reason: "test", now });
    expect(
      store.completeInboundVerification({ ...base, phone: PHONE }),
    ).toEqual({ verified: false, reason: "blocked" });
  });
});

describe("RecipientStore rate limits", () => {
  it("enforces a sliding-window rate limit", async () => {
    const { store } = await openStore();
    const args = {
      bucket: "verify-phone",
      subject: PHONE,
      limit: 2,
      windowMs: 60_000,
      now: 1_800_000_000_000,
    };
    expect(store.consumeRateLimit(args).allowed).toBe(true);
    expect(store.consumeRateLimit(args).allowed).toBe(true);
    const blocked = store.consumeRateLimit(args);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(60);
    expect(
      store.consumeRateLimit({ ...args, now: args.now + 60_000 }).allowed,
    ).toBe(true);
  });
});
