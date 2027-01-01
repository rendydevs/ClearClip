import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import QRCode from "qrcode";
import { config } from "./config";
import { errorMessage } from "./errors";
import type { BotState } from "./state";

export interface ConnectionApiDeps {
  getState: () => BotState;
  restartConnection: () => Promise<void>;
  resetConnection: () => Promise<void>;
}

function sendJson(
  response: ServerResponse,
  status: number,
  payload: unknown,
): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}

function sameSecret(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function isAuthorized(request: IncomingMessage): boolean {
  const expected = config.internalToken;
  if (!expected || expected.length < 16) return false;
  const header = request.headers["x-clearclip-token"];
  const token = Array.isArray(header) ? header[0] : header;
  return typeof token === "string" && token.length > 0
    ? sameSecret(token, expected)
    : false;
}

function publicConnection(state: BotState) {
  return {
    status: state.status,
    selfName: state.selfName,
    selfNumber: state.selfNumber,
    connectedAt: state.connectedAt,
    lastError: state.lastError,
    lastMessageAt: state.lastMessageAt,
    qrAvailable: Boolean(state.qr && state.qrUpdatedAt),
    qrUpdatedAt: state.qrUpdatedAt,
    serverName: config.serverName,
  };
}

let cachedQr: { stamp: number; buffer: Buffer } | null = null;

export function isConnectionApiPath(pathname: string): boolean {
  return (
    pathname === "/api/admin/connection" ||
    pathname.startsWith("/api/admin/connection/")
  );
}

export async function handleConnectionApi({
  request,
  response,
  url,
  deps,
}: {
  request: IncomingMessage;
  response: ServerResponse;
  url: URL;
  deps: ConnectionApiDeps;
}): Promise<boolean> {
  const pathname = url.pathname;
  if (!isConnectionApiPath(pathname)) return false;
  const method = request.method ?? "GET";

  try {
    if (!config.internalToken || config.internalToken.length < 16) {
      sendJson(response, 503, {
        error: "Token API internal bot belum dikonfigurasi.",
      });
      return true;
    }
    if (!isAuthorized(request)) {
      sendJson(response, 401, { error: "Token API internal tidak valid." });
      return true;
    }

    if (pathname === "/api/admin/connection") {
      if (method !== "GET") {
        sendJson(response, 405, { error: "Metode tidak didukung." });
        return true;
      }
      sendJson(response, 200, { connection: publicConnection(deps.getState()) });
      return true;
    }

    if (pathname === "/api/admin/connection/qr") {
      if (method !== "GET" && method !== "HEAD") {
        sendJson(response, 405, { error: "Metode tidak didukung." });
        return true;
      }
      const state = deps.getState();
      if (!state.qr || !state.qrUpdatedAt) {
        sendJson(response, 404, { error: "QR belum tersedia." });
        return true;
      }
      if (!cachedQr || cachedQr.stamp !== state.qrUpdatedAt) {
        cachedQr = {
          stamp: state.qrUpdatedAt,
          buffer: await QRCode.toBuffer(state.qr, {
            type: "png",
            width: 360,
            margin: 1,
            errorCorrectionLevel: "M",
            color: { dark: "#13110d", light: "#fffffa" },
          }),
        };
      }
      response.writeHead(200, {
        "Content-Type": "image/png",
        "Content-Length": cachedQr.buffer.length,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(method === "HEAD" ? undefined : cachedQr.buffer);
      return true;
    }

    if (
      pathname === "/api/admin/connection/restart" ||
      pathname === "/api/admin/connection/reset"
    ) {
      if (method !== "POST") {
        sendJson(response, 405, { error: "Metode tidak didukung." });
        return true;
      }
      if (pathname.endsWith("/reset")) {
        await deps.resetConnection();
      } else {
        await deps.restartConnection();
      }
      sendJson(response, 202, { connection: publicConnection(deps.getState()) });
      return true;
    }

    sendJson(response, 404, { error: "Endpoint tidak ditemukan." });
    return true;
  } catch (error) {
    console.error(`[connection-api] ${errorMessage(error)}`);
    if (!response.headersSent) {
      const busy = errorMessage(error).includes("sedang berjalan");
      sendJson(response, busy ? 409 : 500, {
        error: busy
          ? "Aksi koneksi sedang berjalan. Tunggu sebentar lalu coba lagi."
          : "Aksi koneksi gagal. Periksa log server bot.",
      });
    } else {
      response.destroy();
    }
    return true;
  }
}
