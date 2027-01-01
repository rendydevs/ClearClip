import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { RecipientStore } from "../wa/recipient-store";

const PHONE = "628123456789";
const PHONE_B = "628123456780";
const PHONE_C = "628123456781";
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

describe("RecipientStore verification", () => {
  it("verifies a number only with the matching, unexpired code", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = store.createVerification({
      phone: PHONE,
      now,
      codeTtlMs: 600_000,
    });

    expect(session.code).toMatch(/^\d{6}$/);
    expect(session.token.length).toBeGreaterThan(20);
    expect(
      store.verificationStatus({ phone: PHONE, token: session.token, now }),
    ).toEqual({ status: "pending", expiresAt: session.codeExpiresAt });
    expect(
      store.verifyCode({
        phone: PHONE,
        code: "000000" === session.code ? "111111" : "000000",
        now,
        consentTtlMs: 1_800_000,
      }),
    ).toBe(false);
    expect(
      store.verifyCode({
        phone: PHONE,
        code: session.code,
        now: now + 1_000,
        consentTtlMs: 1_800_000,
      }),
    ).toBe(true);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 2_000,
      }),
    ).toEqual({ status: "verified", expiresAt: now + 1_801_000 });
    // The code is single-use; the already verified session stays valid.
    expect(
      store.verifyCode({
        phone: PHONE,
        code: session.code,
        now: now + 3_000,
        consentTtlMs: 1_800_000,
      }),
    ).toBe(false);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 4_000,
      }).status,
    ).toBe("verified");
  });

  it("does not let a new code request invalidate another pending code", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const first = store.createVerification({
      phone: PHONE,
      now,
      codeTtlMs: 600_000,
    });
    const second = store.createVerification({
      phone: PHONE,
      now: now + 100,
      codeTtlMs: 600_000,
    });
    expect(
      store.verifyCode({
        phone: PHONE,
        code: first.code,
        now: now + 200,
        consentTtlMs: 1_800_000,
      }),
    ).toBe(true);
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: first.token,
        now: now + 250,
      }).status,
    ).toBe("verified");
    expect(
      store.verifyCode({
        phone: PHONE,
        code: second.code,
        now: now + 250,
        consentTtlMs: 1_800_000,
      }),
    ).toBe(false);
    store.createVerification({
      phone: PHONE,
      now: now + 300,
      codeTtlMs: 600_000,
    });
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: first.token,
        now: now + 400,
      }).status,
    ).toBe("verified");
  });

  it("expires unused codes and verified consent", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const pending = store.createVerification({
      phone: PHONE,
      now,
      codeTtlMs: 100,
    });
    expect(
      store.verificationStatus({
        phone: PHONE,
        token: pending.token,
        now: now + 101,
      }),
    ).toEqual({ status: "expired", expiresAt: now + 100 });

    const session = store.createVerification({
      phone: PHONE_B,
      now: now + 1_000,
      codeTtlMs: 1_000,
    });
    expect(
      store.verifyCode({
        phone: PHONE_B,
        code: session.code,
        now: now + 1_100,
        consentTtlMs: 200,
      }),
    ).toBe(true);
    expect(
      store.verificationStatus({
        phone: PHONE_B,
        token: session.token,
        now: now + 1_301,
      }),
    ).toEqual({ status: "expired", expiresAt: now + 1_300 });
  });

  it("blocks a recipient, removes sessions, and supports explicit resume", async () => {
    const { store } = await openStore();
    const now = 1_800_000_000_000;
    const session = store.createVerification({
      phone: PHONE,
      now,
      codeTtlMs: 600_000,
    });
    store.verifyCode({
      phone: PHONE,
      code: session.code,
      now,
      consentTtlMs: 1_800_000,
    });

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
      }).status,
    ).toBe("invalid");
    expect(
      store.verifyCode({
        phone: PHONE,
        code: session.code,
        now: now + 2,
        consentTtlMs: 1_800_000,
      }),
    ).toBe(false);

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
      }).status,
    ).toBe("invalid");
    const fresh = store.createVerification({
      phone: PHONE,
      now: now + 4,
      codeTtlMs: 600_000,
    });
    expect(
      store.verifyCode({
        phone: PHONE,
        code: fresh.code,
        now: now + 5,
        consentTtlMs: 1_800_000,
      }),
    ).toBe(true);
  });

  it("persists verified sessions and the sending pause setting", async () => {
    const { store, dbPath } = await openStore();
    const now = 1_800_000_000_000;
    const session = store.createVerification({
      phone: PHONE,
      now,
      codeTtlMs: 600_000,
    });
    store.verifyCode({
      phone: PHONE,
      code: session.code,
      now,
      consentTtlMs: 1_800_000,
    });
    store.setSendingPaused(true, now);
    store.close();

    const reopened = await openStore(dbPath);
    expect(
      reopened.store.verificationStatus({
        phone: PHONE,
        token: session.token,
        now: now + 1,
      }).status,
    ).toBe("verified");
    expect(reopened.store.isSendingPaused(false)).toBe(true);
    expect(reopened.store.isSendingPaused(true)).toBe(true);
    reopened.store.setSendingPaused(false, now + 2);
    expect(reopened.store.isSendingPaused(false)).toBe(false);
    expect(reopened.store.isSendingPaused(true)).toBe(true);
  });
});

describe("RecipientStore rate limits", () => {
  it("enforces a sliding-window rate limit", async () => {
    const { store } = await openStore();
    const args = {
      bucket: "verify-ip",
      subject: "ip-hash",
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

  it("enforces the upload cooldown for a number", async () => {
    const { store } = await openStore();
    const base = 1_800_000_000_000;
    const cooldown = store.consumeJobQuota({
      phone: PHONE,
      ipHash: "ip-1",
      jobId: "job-1",
      now: base,
      limits: {
        cooldownMs: 60_000,
        phonePerDay: 5,
        ipPerDay: 5,
        globalPerDay: 5,
      },
    });
    expect(cooldown.allowed).toBe(true);
    const tooSoon = store.consumeJobQuota({
      phone: PHONE,
      ipHash: "ip-1",
      jobId: "job-2",
      now: base + 59_999,
      limits: {
        cooldownMs: 60_000,
        phonePerDay: 5,
        ipPerDay: 5,
        globalPerDay: 5,
      },
    });
    expect(tooSoon).toMatchObject({
      allowed: false,
      reason: "cooldown",
      retryAfterSeconds: 1,
    });
  });

  it("stops at the per-number, per-IP, and global daily caps", async () => {
    const { store } = await openStore();
    const base = 1_800_000_000_000;
    const limits = {
      cooldownMs: 0,
      phonePerDay: 2,
      ipPerDay: 2,
      globalPerDay: 3,
    };
    const consume = (
      phone: string,
      ipHash: string,
      jobId: string,
      now = base,
    ) =>
      store.consumeJobQuota({
        phone,
        ipHash,
        jobId,
        now,
        limits,
      });

    expect(consume(PHONE, "ip-1", "1").allowed).toBe(true);
    expect(consume(PHONE, "ip-1", "2").allowed).toBe(true);
    expect(consume(PHONE, "ip-1", "3")).toMatchObject({
      allowed: false,
      reason: "phone_limit",
    });
    expect(consume(PHONE_B, "ip-1", "4")).toMatchObject({
      allowed: false,
      reason: "ip_limit",
    });
    expect(consume(PHONE_B, "ip-2", "5").allowed).toBe(true);
    expect(consume(PHONE_C, "ip-2", "6")).toMatchObject({
      allowed: false,
      reason: "global_limit",
    });
    expect(
      consume(PHONE_C, "ip-3", "7", base + 24 * 60 * 60 * 1000).allowed,
    ).toBe(true);
  });
});
