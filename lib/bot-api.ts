export class BotUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BotUnavailableError";
  }
}

export function botBaseUrl(): string {
  return (process.env.WA_BOT_URL || "http://127.0.0.1:3999").replace(/\/$/, "");
}

/** Host-only bot target for admin diagnostics; never includes credentials. */
export function botTargetHost(): string {
  const base = botBaseUrl();
  try {
    return new URL(base).host;
  } catch {
    return base;
  }
}

/** Admin-only error message that names the configured bot target. */
export function adminBotUnavailableMessage(): string {
  return `Server bot WhatsApp tidak bisa dihubungi dari web (target: ${botTargetHost()}). Pastikan proses bot berjalan dan WA_BOT_URL dapat dijangkau dari deployment.`;
}

/** Server-to-server request to the local bot control API. Never expose the token. */
export async function botRequest(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = process.env.CLEARCLIP_INTERNAL_TOKEN;
  if (!token) {
    throw new Error("CLEARCLIP_INTERNAL_TOKEN belum dikonfigurasi.");
  }
  const headers = new Headers(init.headers);
  headers.set("x-clearclip-token", token);
  try {
    return await fetch(`${botBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new BotUnavailableError(
      "Server pemroses ClearClip sedang tidak aktif atau tidak bisa dihubungi. Coba lagi beberapa saat lagi.",
    );
  }
}

export function jsonError(
  status: number,
  message: string,
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store", ...headers },
    },
  );
}

export async function relayJson(upstream: Response): Promise<Response> {
  const text = await upstream.text();
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  if (!upstream.ok) {
    return new Response(text, { status: upstream.status, headers });
  }
  return new Response(text, { status: upstream.status, headers });
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
