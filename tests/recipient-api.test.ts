import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { RecipientStore } from "../wa/recipient-store";
import type { BotState } from "../wa/state";

const PHONE = "628123456789";
const IP = "203.0.113.10";
const TEST_INTERNAL_TOKEN = "clearclip-test-internal-token-123456";
process.env.CLEARCLIP_INTERNAL_TOKEN = TEST_INTERNAL_TOKEN;
process.env.RECIPIENT_CODE_TTL_MINUTES = "3";
process.env.RECIPIENT_CONSENT_TTL_MINUTES = "10";
process.env.UPLOAD_LIMIT_PER_VERIFICATION = "4";
process.env.UPLOAD_LIMIT_PER_DAY_GLOBAL = "50";
const { handleRecipientApi } = await import("../wa/recipient-api");
const tempDirs: string[] = [];
const stores: RecipientStore[] = [];

function openStore(): Promise<RecipientStore> {
  return mkdtemp(path.join(os.tmpdir(), "clearclip-recipient-api-")).then(
    (dir) => {
      tempDirs.push(dir);
      const store = new RecipientStore(path.join(dir, "recipients.sqlite"));
      stores.push(store);
      return store;
    },
  );
}

afterEach(async () => {
  for (const store of stores.splice(0)) {
    try {
      store.close();
    } catch {
      // ignore
    }
  }
  await Promise.all(
    tempDirs.splice(0).map((dir) =>
      rm(dir, { recursive: true, force: true }),
    ),
  );
});

function state(overrides: Partial<BotState> = {}): BotState {
  return {
    status: "open",
    qr: null,
    qrUpdatedAt: null,
    selfName: "ClearClip",
    selfNumber: "628000000000",
    connectedAt: "2027-01-02T00:00:00.000Z",
    lastError: null,
    lastMessageAt: null,
    pairing: null,
    branding: {
      status: "applied",
      profilePicture: true,
      bio: true,
      appliedAt: "2027-01-02T00:00:00.000Z",
      error: null,
    },
    ...overrides,
  };
}

function makeRequest(
  method: string,
  payload: Record<string, unknown>,
  ip: string | null = IP,
): IncomingMessage {
  const raw = Buffer.from(JSON.stringify(payload), "utf8");
  return {
    method,
    headers: {
      "content-type": "application/json",
      "x-clearclip-token": TEST_INTERNAL_TOKEN,
      ...(ip ? { "x-clearclip-client-ip": ip } : {}),
    },
    async *[Symbol.asyncIterator]() {
      yield raw;
    },
  } as unknown as IncomingMessage;
}

function makeResponse(): {
  response: ServerResponse;
  captured: {
    status: number;
    body: string;
    headersSent: boolean;
  };
} {
  const captured = { status: 0, body: "", headersSent: false };
  const response = {
    get headersSent() {
      return captured.headersSent;
    },
    writeHead(status: number) {
      captured.status = status;
      captured.headersSent = true;
      return response;
    },
    end(chunk?: string | Buffer) {
      captured.body = chunk ? chunk.toString() : "";
    },
    destroy() {
      // ignore
    },
  } as unknown as ServerResponse;
  return { response, captured };
}

async function call({
  recipientStore,
  pathname,
  payload,
  getState = () => state(),
  ip = IP,
  sendVerificationCode = async () => undefined,
}: {
  recipientStore: RecipientStore;
  pathname: string;
  payload: Record<string, unknown>;
  getState?: () => BotState;
  ip?: string | null;
  sendVerificationCode?: (
    phone: string,
    code: string,
    ttlMinutes: number,
  ) => Promise<void>;
}) {
  const request = makeRequest("POST", payload, ip);
  const { response, captured } = makeResponse();
  const handled = await handleRecipientApi({
    request,
    response,
    url: new URL(pathname, "http://127.0.0.1"),
    getState,
    recipientStore,
    sendVerificationCode,
  });
  expect(handled).toBe(true);
  return {
    status: captured.status,
    json: JSON.parse(captured.body || "{}") as Record<string, unknown>,
  };
}

describe("recipient verification API (outbound OTP)", () => {
  it("sends a 3-minute OTP, confirms it in the website, then binds a 10-minute phone+IP session", async () => {
    const store = await openStore();
    const sent: Array<{
      phone: string;
      code: string;
      ttlMinutes: number;
    }> = [];
    const sendVerificationCode = async (
      phone: string,
      code: string,
      ttlMinutes: number,
    ) => {
      sent.push({ phone, code, ttlMinutes });
    };

    const started = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
      sendVerificationCode,
    });
    expect(started.status).toBe(200);
    expect(started.json.code).toBeUndefined();
    expect(started.json.botNumber).toBeUndefined();
    expect(started.json.waMeUrl).toBeUndefined();
    expect(started.json.uploadLimit).toBe(4);
    expect(started.json.resendAfterSeconds).toBe(60);
    const token = started.json.verificationToken;
    expect(typeof token).toBe("string");
    expect(sent).toHaveLength(1);
    expect(sent[0].phone).toBe(PHONE);
    expect(sent[0].ttlMinutes).toBe(3);
    expect(sent[0].code).toMatch(/^\d{6}$/);

    const wrongCode = sent[0].code === "000000" ? "111111" : "000000";
    const wrong = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications/confirm",
      payload: { phone: PHONE, verificationToken: token, code: wrongCode },
    });
    expect(wrong.status).toBe(400);
    expect(wrong.json).toMatchObject({
      code: "INVALID_VERIFICATION_CODE",
      attemptsRemaining: 4,
    });

    const beforeConfirm = Date.now();
    const confirmed = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications/confirm",
      payload: { phone: PHONE, verificationToken: token, code: sent[0].code },
    });
    expect(confirmed.status).toBe(200);
    expect(confirmed.json).toMatchObject({
      status: "verified",
      uploadLimit: 4,
      remainingUploads: 4,
    });
    const expiresAt = confirmed.json.expiresAt as number;
    expect(expiresAt).toBeGreaterThanOrEqual(
      beforeConfirm + 10 * 60 * 1000,
    );
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 10 * 60 * 1000);

    const wrongIp = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications/status",
      payload: { phone: PHONE, verificationToken: token },
      ip: "203.0.113.11",
    });
    expect(wrongIp.status).toBe(200);
    expect(wrongIp.json.status).toBe("invalid");

    const status = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications/status",
      payload: { phone: PHONE, verificationToken: token },
    });
    expect(status.status).toBe(200);
    expect(status.json).toMatchObject({
      status: "verified",
      remainingUploads: 4,
      expiresAt,
    });

    const noNewSms = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
      sendVerificationCode,
    });
    expect(noNewSms.status).toBe(409);
    expect(noNewSms.json).toMatchObject({
      code: "VERIFICATION_ACTIVE",
      expiresAt,
    });
    expect(sent).toHaveLength(1);
  });

  it("does not generate or send an OTP while the WhatsApp bot is offline", async () => {
    const store = await openStore();
    let sendCalls = 0;
    const result = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
      getState: () => state({ status: "reconnecting", selfNumber: null }),
      sendVerificationCode: async () => {
        sendCalls += 1;
      },
    });
    expect(result.status).toBe(503);
    expect(sendCalls).toBe(0);
  });

  it("rejects a blocked recipient before sending any OTP", async () => {
    const store = await openStore();
    store.blockRecipient({ phone: PHONE, now: Date.now() });
    let sendCalls = 0;
    const result = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
      sendVerificationCode: async () => {
        sendCalls += 1;
      },
    });
    expect(result.status).toBe(403);
    expect(sendCalls).toBe(0);
  });

  it("removes the pending session when WhatsApp delivery fails", async () => {
    const store = await openStore();
    const result = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
      sendVerificationCode: async () => {
        throw new Error("WhatsApp delivery failed");
      },
    });
    expect(result.status).toBe(503);
    expect(result.json.code).toBe("VERIFICATION_SEND_FAILED");
    // The phone cooldown still protects the failed attempt from a send loop.
    const retry = await call({
      recipientStore: store,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
      sendVerificationCode: async () => undefined,
    });
    expect(retry.status).toBe(429);
  });
});
