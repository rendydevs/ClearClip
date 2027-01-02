import { stat } from "node:fs/promises";
import path from "node:path";
import { config } from "./config";
import { errorMessage } from "./errors";

export class HermesBridgeError extends Error {
  constructor(
    message: string,
    readonly status = 503,
    readonly code?: string,
  ) {
    super(message);
    this.name = "HermesBridgeError";
  }
}

interface HermesHealth {
  connected: boolean;
  groupConfigured: boolean;
  groupJid: string | null;
}

interface HermesMembership {
  member: boolean;
  groupJid: string;
  isAdmin: boolean;
}

interface HermesDelivery {
  success: true;
  groupJid: string;
  messageId: string;
  deleteAt: number;
  deleteAfterSeconds: number;
  mention: { jid: string };
}

function bridgeHeaders(): Record<string, string> {
  if (!config.hermesBridgeUrl || !config.hermesBridgeToken) {
    throw new HermesBridgeError(
      "Jembatan WhatsApp Hermes belum dikonfigurasi di server bot.",
      503,
      "HERMES_BRIDGE_NOT_CONFIGURED",
    );
  }
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${config.hermesBridgeToken}`,
  };
}

async function bridgeJson<T>(
  pathname: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<T> {
  const headers = bridgeHeaders();
  let response: Response;
  try {
    response = await fetch(`${config.hermesBridgeUrl}${pathname}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new HermesBridgeError(
      `Hermes tidak dapat dihubungi: ${errorMessage(error)}`,
      503,
      "HERMES_BRIDGE_UNAVAILABLE",
    );
  }
  const payload = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  if (!response.ok) {
    const message =
      typeof payload.error === "string"
        ? payload.error
        : "Jembatan WhatsApp Hermes menolak permintaan.";
    const code = typeof payload.code === "string" ? payload.code : undefined;
    throw new HermesBridgeError(
      message,
      response.status === 409 ? 409 : response.status === 503 ? 503 : 502,
      code,
    );
  }
  return payload as T;
}

/**
 * Lightweight presence check for the local Hermes bridge. This endpoint is
 * scoped to the dedicated ClearClip bridge token and does not fetch WhatsApp
 * metadata, so it is safe to poll from the worker/panel state loop.
 */
export async function getHermesGroupHealth(): Promise<HermesHealth> {
  const result = await bridgeJson<Partial<HermesHealth>>(
    "/clearclip/health",
    { method: "GET" },
    5_000,
  );
  return {
    connected: result.connected === true,
    groupConfigured: result.groupConfigured === true,
    groupJid: typeof result.groupJid === "string" ? result.groupJid : null,
  };
}

export async function checkHermesGroupMembership(input: {
  phone?: string | null;
  jid?: string | null;
  lid?: string | null;
}): Promise<HermesMembership> {
  const result = await bridgeJson<Partial<HermesMembership>>(
    "/clearclip/membership",
    {
      method: "POST",
      body: JSON.stringify({
        phone: input.phone || undefined,
        jid: input.jid || undefined,
        lid: input.lid || undefined,
      }),
    },
    8_000,
  );
  return {
    member: result.member === true,
    groupJid: typeof result.groupJid === "string" ? result.groupJid : "",
    isAdmin: result.isAdmin === true,
  };
}

export async function deliverClearClipGroupMedia({
  filePath,
  fileName,
  mediaType,
  caption,
  recipient,
}: {
  filePath: string;
  fileName: string;
  mediaType: "image" | "video";
  caption: string;
  recipient: {
    phone: string;
    jid: string;
    displayName: string | null;
  };
}): Promise<HermesDelivery> {
  const info = await stat(filePath);
  if (!info.isFile() || info.size <= 0) {
    throw new HermesBridgeError("File hasil tidak ditemukan.", 404, "FILE_MISSING");
  }
  if (info.size > 24_000_000) {
    throw new HermesBridgeError(
      "File hasil terlalu besar untuk dikirim lewat Hermes.",
      413,
      "MEDIA_TOO_LARGE",
    );
  }
  const { readFile } = await import("node:fs/promises");
  const buffer = await readFile(filePath);
  const response = await bridgeJson<HermesDelivery>(
    "/clearclip/deliver",
    {
      method: "POST",
      body: JSON.stringify({
        fileName: path.basename(fileName),
        mediaType,
        mediaBase64: buffer.toString("base64"),
        caption,
        deleteAfterSeconds: config.groupDeleteSeconds,
        recipient: {
          phone: recipient.phone,
          jid: recipient.jid.endsWith("@lid") ? undefined : recipient.jid,
          lid: recipient.jid.endsWith("@lid") ? recipient.jid : undefined,
          displayName: recipient.displayName || undefined,
        },
      }),
    },
    120_000,
  );
  return response;
}
