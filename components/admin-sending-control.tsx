"use client";

import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/cn";

interface SendingState {
  sendingPaused: boolean;
  forcedByEnv: boolean;
}

export function AdminSendingControl({ token }: { token: string }) {
  const [state, setState] = useState<SendingState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<"refresh" | "toggle" | null>(null);

  const load = useCallback(
    async (showBusy = false) => {
      if (showBusy) setBusy("refresh");
      try {
        const response = await fetch("/api/admin/sending", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as {
          sendingPaused?: boolean;
          forcedByEnv?: boolean;
          error?: string;
        };
        if (
          !response.ok ||
          typeof data.sendingPaused !== "boolean" ||
          typeof data.forcedByEnv !== "boolean"
        ) {
          throw new Error(data.error || "Status pengiriman tidak tersedia.");
        }
        setState({
          sendingPaused: data.sendingPaused,
          forcedByEnv: data.forcedByEnv,
        });
        setLoadError(null);
      } catch (error) {
        setLoadError(
          error instanceof Error
            ? error.message
            : "Status pengiriman tidak tersedia.",
        );
      } finally {
        if (showBusy) setBusy(null);
      }
    },
    [token],
  );

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => {
      void load();
    }, 5000);
    return () => window.clearInterval(interval);
  }, [load]);

  async function toggle() {
    if (!state || busy) return;
    const nextPaused = !state.sendingPaused;
    if (
      nextPaused &&
      !window.confirm(
        "Jeda pengiriman hasil? Job yang belum terkirim akan menunggu sampai pengiriman dilanjutkan.",
      )
    ) {
      return;
    }
    setBusy("toggle");
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/sending", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ paused: nextPaused }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        sendingPaused?: boolean;
        forcedByEnv?: boolean;
        error?: string;
      };
      if (
        !response.ok ||
        typeof data.sendingPaused !== "boolean" ||
        typeof data.forcedByEnv !== "boolean"
      ) {
        throw new Error(data.error || "Gagal mengubah status pengiriman.");
      }
      setState({
        sendingPaused: data.sendingPaused,
        forcedByEnv: data.forcedByEnv,
      });
      setLoadError(null);
      setNotice(
        data.sendingPaused
          ? "Pengiriman hasil dijeda. Upload baru ditolak sampai dilanjutkan."
          : "Pengiriman hasil dilanjutkan. Antrean akan diproses kembali otomatis.",
      );
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Gagal mengubah status pengiriman.",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mt-4 rounded-card border border-rule bg-sand p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
            Kontrol pengiriman
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.6rem,3vw,2rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
            Antrean pengiriman
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {state && (
            <span
              className={cn(
                "inline-flex h-6 items-center rounded-pill px-2.5 font-mono text-[9px] uppercase tracking-[0.12em]",
                state.sendingPaused
                  ? "bg-orange/10 text-orange"
                  : "bg-charcoal text-lime",
              )}
            >
              {state.sendingPaused ? "Dijeda" : "Aktif"}
            </span>
          )}
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={busy !== null}
            className="inline-flex h-8 items-center rounded-btn border border-rule bg-paper px-3 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-soft transition-colors duration-300 ease-standard hover:border-ink disabled:opacity-50"
          >
            {busy === "refresh" ? "Memuat…" : "Cek status"}
          </button>
        </div>
      </div>

      {loadError ? (
        <div className="mt-5 rounded-btn border border-orange/40 bg-orange/5 p-4">
          <p role="alert" className="text-sm leading-relaxed text-orange">
            {loadError}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-ink-soft">
            Status akan dicoba lagi otomatis. Jika bot mati, pengiriman juga
            berhenti karena tidak ada proses yang mengirim.
          </p>
        </div>
      ) : !state ? (
        <p className="mt-5 text-sm text-ink-soft">
          Memeriksa status pengiriman…
        </p>
      ) : (
        <>
          <p className="mt-5 max-w-[72ch] text-sm leading-relaxed text-ink-soft">
            Menjeda antrean pengiriman hasil upload dan video dari WhatsApp.
            Bot tetap mengirim kode verifikasi dan membalas perintah STOP/MULAI.
            Upload baru ditolak selama jeda; job yang sudah selesai diproses
            tetap menunggu sampai dilanjutkan.
          </p>
          {state.forcedByEnv && (
            <p className="mt-3 rounded-btn border border-orange/40 bg-orange/5 px-4 py-3 text-sm leading-relaxed text-orange">
              CLEARCLIP_PAUSE_SENDS aktif di environment bot, jadi pengiriman
              tidak dapat dilanjutkan dari panel sampai variabel itu dihapus
              dan bot di-restart.
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void toggle()}
              disabled={busy !== null || (state.forcedByEnv && state.sendingPaused)}
              className={cn(
                "inline-flex h-10 items-center justify-center rounded-btn px-4 text-xs font-medium transition-colors duration-300 ease-standard disabled:cursor-not-allowed disabled:opacity-50",
                state.sendingPaused
                  ? "bg-lime text-ink hover:bg-sage"
                  : "border border-orange/40 bg-paper text-orange hover:border-orange hover:bg-orange/5",
              )}
            >
              {busy === "toggle"
                ? "Menyimpan…"
                : state.sendingPaused
                  ? "Lanjutkan pengiriman"
                  : "Jeda pengiriman"}
            </button>
            <p className="text-xs leading-relaxed text-muted">
              {state.sendingPaused
                ? "Pengiriman hasil sedang dihentikan sementara."
                : "Pengiriman hasil berjalan normal."}
            </p>
          </div>
          {actionError && (
            <p
              role="alert"
              className="mt-3 rounded-btn border border-orange/40 bg-orange/5 px-4 py-3 text-sm leading-relaxed text-orange"
            >
              {actionError}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className="mt-3 text-sm leading-relaxed text-ink-soft"
            >
              {notice}
            </p>
          )}
        </>
      )}
    </section>
  );
}
