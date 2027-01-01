"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

const NAME_KEY = "clearclip_server_name";
const REFRESH_MS = 30_000;

interface ServerStatusPayload {
  online: boolean;
  status: string;
  serverName: string;
  accountName: string | null;
  qrRequired: boolean;
  checkedAt: string;
}

type ViewState =
  | { phase: "loading" }
  | { phase: "ok"; data: ServerStatusPayload }
  | { phase: "error" };

function labelFor(data: ServerStatusPayload | null): string {
  if (!data) return "Offline";
  switch (data.status) {
    case "open":
      return "Online";
    case "waiting_qr":
      return "Menunggu QR";
    case "starting":
    case "connecting":
    case "reconnecting":
      return "Menyambung…";
    case "replaced":
    case "stopped":
      return "Gangguan";
    case "unreachable":
      return "Offline";
    default:
      return data.online ? "Online" : "Gangguan";
  }
}

function toneFor(
  data: ServerStatusPayload | null,
): "ok" | "warn" | "muted" {
  if (!data) return "warn";
  if (data.status === "open" || data.online) return "ok";
  if (
    data.status === "starting" ||
    data.status === "connecting" ||
    data.status === "reconnecting"
  ) {
    return "muted";
  }
  return "warn";
}

/**
 * Live public server badge. Polls a sanitized Next.js endpoint so the bot's
 * internal token and chat data never reach the browser.
 */
export function ServerStatus() {
  const [state, setState] = useState<ViewState>({ phase: "loading" });
  const [savedName, setSavedName] = useState<string | null>(null);
  const [knownServerName, setKnownServerName] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let controller: AbortController | null = null;

    try {
      const saved = window.localStorage.getItem(NAME_KEY);
      if (saved) setSavedName(saved);
    } catch {
      // Storage can be disabled; the badge still works.
    }

    const load = async () => {
      controller?.abort();
      controller = new AbortController();
      try {
        const response = await fetch("/api/server-status", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("status unavailable");
        const payload = (await response.json()) as ServerStatusPayload;
        if (
          typeof payload?.status !== "string" ||
          typeof payload?.online !== "boolean"
        ) {
          throw new Error("invalid status payload");
        }
        if (cancelled) return;
        setState({ phase: "ok", data: payload });
        if (payload.serverName) setKnownServerName(payload.serverName);
        if (payload.accountName) {
          setSavedName(payload.accountName);
          try {
            window.localStorage.setItem(NAME_KEY, payload.accountName);
          } catch {
            // Ignore storage restrictions.
          }
        }
      } catch (error) {
        if (cancelled) return;
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setState({ phase: "error" });
      }
      if (!cancelled) timer = window.setTimeout(load, REFRESH_MS);
    };

    void load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      controller?.abort();
    };
  }, []);

  if (state.phase === "loading") {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Memeriksa status server"
        className="mt-6 inline-flex items-center gap-2 rounded-pill border border-cream/15 bg-cream/5 px-3.5 py-2 font-mono text-[10px] uppercase leading-none tracking-[0.12em] text-sand/65"
      >
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 animate-pulse rounded-pill bg-sage/70"
        />
        Memeriksa server…
      </div>
    );
  }

  const data = state.phase === "ok" ? state.data : null;
  const tone = toneFor(data);
  const label = labelFor(data);
  const displayName =
    data?.accountName ||
    savedName ||
    data?.serverName ||
    knownServerName ||
    "ClearClip";
  const dotClass =
    tone === "ok"
      ? "bg-lime ring-2 ring-lime/20"
      : tone === "warn"
        ? "bg-orange"
        : "bg-sage/70";
  const labelClass =
    tone === "ok"
      ? "text-lime"
      : tone === "warn"
        ? "text-orange"
        : "text-sage/80";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Server ${displayName}, status ${label}`}
      className="mt-6 inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-pill border border-cream/15 bg-cream/5 px-3.5 py-2 font-mono text-[10px] uppercase leading-none tracking-[0.12em] text-sand/65"
    >
      <span aria-hidden="true" className={cn("h-1.5 w-1.5 rounded-pill", dotClass)} />
      <span>Server</span>
      <span className="normal-case tracking-[0.02em] text-cream">
        {displayName}
      </span>
      <span aria-hidden="true" className="text-cream/25">
        /
      </span>
      <span className={labelClass}>{label}</span>
    </div>
  );
}
