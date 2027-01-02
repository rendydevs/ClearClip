import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vitest";
import type { BotState } from "../wa/state";

const TEST_INTERNAL_TOKEN = "clearclip-test-internal-token-123456";
process.env.CLEARCLIP_INTERNAL_TOKEN = TEST_INTERNAL_TOKEN;
const { handleConnectionApi } = await import("../wa/connection-api");

function baseState(): BotState {
  return {
    status: "open",
    qr: null,
    qrUpdatedAt: null,
    selfName: "SI IMUT NGAWI",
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
  };
}

function makeRequest({
  method,
  payload,
  token = TEST_INTERNAL_TOKEN,
}: {
  method: string;
  payload?: Record<string, unknown>;
  token?: string;
}): IncomingMessage {
  const raw = Buffer.from(JSON.stringify(payload ?? {}), "utf8");
  return {
    method,
    headers: { "x-clearclip-token": token },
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
    destroy() {
      // ignore
    },
  } as unknown as ServerResponse;
  return { response, captured };
}

async function pairRequest(
  body: Record<string, unknown>,
  token = TEST_INTERNAL_TOKEN,
) {
  const state = baseState();
  const pairCalls: string[] = [];
  const { response, captured } = makeResponse();
  const handled = await handleConnectionApi({
    request: makeRequest({ method: "POST", payload: body, token }),
    response,
    url: new URL("http://127.0.0.1/api/admin/connection/pair"),
    deps: {
      getState: () => state,
      restartConnection: async () => undefined,
      resetConnection: async () => undefined,
      pairConnection: async (phone) => {
        pairCalls.push(phone);
        state.status = "waiting_pairing";
        state.pairing = {
          phone,
          code: "ABCD1234",
          createdAt: 1_800_000_000_000,
        };
      },
    },
  });
  return {
    handled,
    status: captured.status,
    json: JSON.parse(captured.body || "{}") as Record<string, unknown>,
    pairCalls,
  };
}

describe("admin connection API pairing", () => {
  it("normalizes the new number, replaces the session, and returns the pairing code to the authenticated admin", async () => {
    const result = await pairRequest({ phone: "08123456789" });
    expect(result.handled).toBe(true);
    expect(result.status).toBe(202);
    expect(result.pairCalls).toEqual(["628123456789"]);
    const connection = result.json.connection as {
      status: string;
      pairing: { phone: string; code: string };
      branding: { status: string };
    };
    expect(connection.status).toBe("waiting_pairing");
    expect(connection.pairing).toMatchObject({
      phone: "628123456789",
      code: "ABCD1234",
    });
    expect(connection.branding.status).toBe("applied");
  });

  it("rejects an invalid phone and still requires the internal token", async () => {
    const invalid = await pairRequest({ phone: "12" });
    expect(invalid.status).toBe(400);
    expect(invalid.pairCalls).toEqual([]);

    const unauthorized = await pairRequest(
      { phone: "08123456789" },
      "not-the-token",
    );
    expect(unauthorized.status).toBe(401);
    expect(unauthorized.pairCalls).toEqual([]);
  });

  it("does not accept a GET for the pairing mutation", async () => {
    const state = baseState();
    const { response, captured } = makeResponse();
    await handleConnectionApi({
      request: makeRequest({ method: "GET" }),
      response,
      url: new URL("http://127.0.0.1/api/admin/connection/pair"),
      deps: {
        getState: () => state,
        restartConnection: async () => undefined,
        resetConnection: async () => undefined,
        pairConnection: async () => undefined,
      },
    });
    expect(captured.status).toBe(405);
  });
});
