import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecipientStore as RecipientStoreInstance } from "../wa/recipient-store";
import type { BotState } from "../wa/state";

const TEST_INTERNAL_TOKEN = "clearclip-group-api-internal-token-123456";
const PHONE = "6285730608300";
const GROUP = "120363434809482609@g.us";
const BOT_NUMBER = "821033123073";
const INVITE = "https://chat.whatsapp.com/GroupInviteTest";
const IP = "203.0.113.10";

const bridgeMock = vi.hoisted(() => ({
  checkHermesGroupMembership: vi.fn(),
  HermesBridgeError: class HermesBridgeError extends Error {
    constructor(
      message: string,
      public readonly status = 503,
      public readonly code?: string,
    ) {
      super(message);
      this.name = "HermesBridgeError";
    }
  },
}));

vi.mock("../wa/hermes-bridge", () => bridgeMock);

process.env.CLEARCLIP_INTERNAL_TOKEN = TEST_INTERNAL_TOKEN;
process.env.CLEARCLIP_DELIVERY_MODE = "group";
process.env.CLEARCLIP_GROUP_JID = GROUP;
process.env.CLEARCLIP_GROUP_INVITE_URL = INVITE;
process.env.CLEARCLIP_BOT_NUMBER = BOT_NUMBER;
process.env.CLEARCLIP_GROUP_DELETE_SECONDS = "300";
process.env.HERMES_BRIDGE_URL = "http://127.0.0.1:3000";
process.env.HERMES_BRIDGE_TOKEN = "hermes-bridge-group-test-token-123456";
process.env.RECIPIENT_CODE_TTL_MINUTES = "3";
process.env.RECIPIENT_CONSENT_TTL_MINUTES = "10";
process.env.UPLOAD_LIMIT_PER_VERIFICATION = "4";
process.env.UPLOAD_LIMIT_PER_DAY_GLOBAL = "50";

const { RecipientStore } = await import("../wa/recipient-store");
const { handleRecipientApi } = await import("../wa/recipient-api");

const tempDirs: string[] = [];
const stores: RecipientStoreInstance[] = [];

async function openStore(): Promise<RecipientStoreInstance> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "clearclip-group-api-"));
  tempDirs.push(dir);
  const store = new RecipientStore(path.join(dir, "recipients.sqlite"));
  stores.push(store);
  return store;
}

afterEach(async () => {
  for (const store of stores.splice(0)) store.close();
  await Promise.all(
    tempDirs.splice(0).map((dir) =>
      rm(dir, { recursive: true, force: true }),
    ),
  );
  bridgeMock.checkHermesGroupMembership.mockReset();
});

function state(overrides: Partial<BotState> = {}): BotState {
  return {
    status: "open",
    qr: null,
    qrUpdatedAt: null,
    selfName: "Hermes (Licita)",
    selfNumber: BOT_NUMBER,
    connectedAt: "2027-01-02T00:00:00.000Z",
    lastError: null,
    lastMessageAt: null,
    pairing: null,
    branding: {
      status: "idle",
      profilePicture: false,
      bio: false,
      appliedAt: null,
      error: null,
    },
    ...overrides,
  };
}

function makeRequest(
  method: string,
  payload: Record<string, unknown>,
  ip = IP,
): IncomingMessage {
  const raw = Buffer.from(JSON.stringify(payload), "utf8");
  return {
    method,
    headers: {
      "content-type": "application/json",
      "x-clearclip-token": TEST_INTERNAL_TOKEN,
      "x-clearclip-client-ip": ip,
    },
    async *[Symbol.asyncIterator]() {
      yield raw;
    },
  } as unknown as IncomingMessage;
}

function makeResponse(): {
  response: ServerResponse;
  captured: { status: number; body: string; headersSent: boolean };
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
    destroy() {},
  } as unknown as ServerResponse;
  return { response, captured };
}

async function call({
  recipientStore,
  pathname,
  payload,
  sendVerificationCode = vi.fn(async () => undefined),
}: {
  recipientStore: RecipientStoreInstance;
  pathname: string;
  payload: Record<string, unknown>;
  sendVerificationCode?: (
    phone: string,
    code: string,
    ttlMinutes: number,
  ) => Promise<void>;
}) {
  const request = makeRequest("POST", payload);
  const { response, captured } = makeResponse();
  const handled = await handleRecipientApi({
    request,
    response,
    url: new URL(pathname, "http://127.0.0.1"),
    getState: () => state(),
    recipientStore,
    sendVerificationCode,
  });
  expect(handled).toBe(true);
  return {
    status: captured.status,
    json: captured.body ? JSON.parse(captured.body) : {},
  };
}

describe("recipient API in ClearClip group mode", () => {
  it("creates an inbound challenge, sends no OTP, and verifies from the sender's WhatsApp callback", async () => {
    const recipientStore = await openStore();
    bridgeMock.checkHermesGroupMembership.mockResolvedValue({
      member: true,
      groupJid: GROUP,
      isAdmin: false,
    });
    const sendVerificationCode = vi.fn(async () => undefined);
    const started = await call({
      recipientStore,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
      sendVerificationCode,
    });
    expect(started.status).toBe(200);
    expect(started.json).toMatchObject({
      deliveryMode: "group",
      uploadLimit: 4,
      groupInviteUrl: INVITE,
      botNumber: BOT_NUMBER,
      deleteAfterSeconds: 300,
    });
    expect(started.json.verificationCode).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect(started.json.verificationCommand).toBe(
      `VERIFIKASI ${started.json.verificationCode}`,
    );
    expect(started.json.waMeUrl).toBe(
      `https://wa.me/${BOT_NUMBER}?text=${encodeURIComponent(`VERIFIKASI ${started.json.verificationCode}`)}`,
    );
    expect(sendVerificationCode).not.toHaveBeenCalled();
    expect(bridgeMock.checkHermesGroupMembership).toHaveBeenCalledWith({
      phone: PHONE,
    });

    const token = started.json.verificationToken as string;
    const pending = await call({
      recipientStore,
      pathname: "/api/recipient/verifications/status",
      payload: { phone: PHONE, verificationToken: token },
    });
    expect(pending).toMatchObject({ status: 200, json: { status: "pending" } });

    const wrongSender = await call({
      recipientStore,
      pathname: "/api/recipient/verifications/inbound",
      payload: {
        code: started.json.verificationCode,
        phone: "6281111111111",
        groupJid: GROUP,
        groupMember: true,
        mentionJid: "999111111111@lid",
        displayName: "Bukan Pemilik",
      },
    });
    expect(wrongSender.status).toBe(403);
    expect(wrongSender.json.code).toBe("INVALID_VERIFICATION_CODE");

    const inbound = await call({
      recipientStore,
      pathname: "/api/recipient/verifications/inbound",
      payload: {
        code: started.json.verificationCode,
        phone: PHONE,
        groupJid: GROUP,
        groupMember: true,
        mentionJid: "189159117430796@lid",
        displayName: "Rendy",
      },
    });
    expect(inbound.status).toBe(200);
    expect(inbound.json).toMatchObject({
      status: "verified",
      uploadLimit: 4,
      remainingUploads: 4,
    });

    const verified = await call({
      recipientStore,
      pathname: "/api/recipient/verifications/status",
      payload: { phone: PHONE, verificationToken: token },
    });
    expect(verified.status).toBe(200);
    expect(verified.json).toMatchObject({
      status: "verified",
      deliveryMode: "group",
      remainingUploads: 4,
      identity: {
        displayName: "Rendy",
        groupJid: GROUP,
      },
    });
    expect(verified.json.identity).not.toHaveProperty("jid");
    expect(verified.json.identity).not.toHaveProperty("phone");

    const oldConfirm = await call({
      recipientStore,
      pathname: "/api/recipient/verifications/confirm",
      payload: { phone: PHONE, verificationToken: token, code: "123456" },
    });
    expect(oldConfirm.status).toBe(410);
    expect(oldConfirm.json.code).toBe("INBOUND_VERIFICATION_REQUIRED");
  });

  it("refuses a challenge for a number outside the group and never lets a non-member callback verify", async () => {
    const recipientStore = await openStore();
    bridgeMock.checkHermesGroupMembership.mockResolvedValue({
      member: false,
      groupJid: GROUP,
      isAdmin: false,
    });
    const started = await call({
      recipientStore,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
    });
    expect(started.status).toBe(403);
    expect(started.json).toMatchObject({
      code: "GROUP_MEMBERSHIP_REQUIRED",
      groupInviteUrl: INVITE,
    });

    bridgeMock.checkHermesGroupMembership.mockResolvedValue({
      member: true,
      groupJid: GROUP,
      isAdmin: false,
    });
    const challenge = await call({
      recipientStore,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
    });
    expect(challenge.status).toBe(200);
    const notInGroup = await call({
      recipientStore,
      pathname: "/api/recipient/verifications/inbound",
      payload: {
        code: challenge.json.verificationCode,
        phone: PHONE,
        groupJid: GROUP,
        groupMember: false,
        mentionJid: "189159117430796@lid",
      },
    });
    expect(notInGroup.status).toBe(403);
    expect(notInGroup.json.code).toBe("GROUP_MEMBERSHIP_REQUIRED");
    const status = await call({
      recipientStore,
      pathname: "/api/recipient/verifications/status",
      payload: {
        phone: PHONE,
        verificationToken: challenge.json.verificationToken,
      },
    });
    expect(status.json.status).toBe("pending");
  });

  it("fails closed when Hermes cannot verify group membership", async () => {
    const recipientStore = await openStore();
    bridgeMock.checkHermesGroupMembership.mockRejectedValue(
      new bridgeMock.HermesBridgeError("offline", 503, "HERMES_BRIDGE_UNAVAILABLE"),
    );
    const started = await call({
      recipientStore,
      pathname: "/api/recipient/verifications",
      payload: { phone: PHONE },
    });
    expect(started.status).toBe(503);
    expect(started.json.code).toBe("HERMES_BRIDGE_UNAVAILABLE");
  });
});
