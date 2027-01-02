"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

interface ConnectionInfo {
  status: string;
  selfName: string | null;
  selfNumber: string | null;
  connectedAt: string | null;
  lastError: string | null;
  lastMessageAt: string | null;
  qrAvailable: boolean;
  qrUpdatedAt: number | null;
  serverName: string;
}

const STATUS_LABEL: Record<string, string> = {
  starting: "Menyiapkan…",
  waiting_qr: "Menunggu QR",
  connecting: "Menghubungkan…",
  open: "Terhubung",
  reconnecting: "Menyambung ulang…",
  replaced: "Sesi diganti",
  stopped: "Berhenti",
};

const STATUS_STYLE: Record<string, string> = {
  open: "bg-charcoal text-lime",
  waiting_qr: "bg-orange/10 text-orange",
  replaced: "bg-orange/10 text-orange",
  stopped: "bg-orange/10 text-orange",
  unreachable: "bg-orange/10 text-orange",
  starting: "bg-sage/40 text-ink",
  connecting: "bg-sage/40 text-ink",
  reconnecting: "bg-sage/40 text-ink",
};

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function AdminConnection({ token }: { token: string }) {
  const [connection, setConnection] = useState<ConnectionInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<"refresh" | "restart" | "reset" | null>(
    null,
  );
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const qrUrlRef = useRef<string | null>(null);
  const qrStampRef = useRef<number | null>(null);

  const loadConnection = useCallback(
    async (showBusy = false) => {
      if (showBusy) setBusy("refresh");
      try {
        const response = await fetch("/api/admin/connection", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as {
          connection?: ConnectionInfo;
          error?: string;
        };
        if (!response.ok || !data.connection) {
          throw new Error(data.error || "Server bot tidak bisa dihubungi.");
        }
        setConnection(data.connection);
        setLoadError(null);
      } catch (error) {
        setLoadError(
          error instanceof Error
            ? error.message
            : "Server bot tidak bisa dihubungi.",
        );
      } finally {
        if (showBusy) setBusy(null);
      }
    },
    [token],
  );

  useEffect(() => {
    void loadConnection();
    const interval = window.setInterval(() => {
      void loadConnection();
    }, 3000);
    return () => window.clearInterval(interval);
  }, [loadConnection]);

  useEffect(() => {
    return () => {
      if (qrUrlRef.current) URL.revokeObjectURL(qrUrlRef.current);
    };
  }, []);

  useEffect(() => {
    const stamp = connection?.qrUpdatedAt ?? null;
    if (
      !connection?.qrAvailable ||
      stamp === null ||
      connection.status === "open"
    ) {
      if (qrUrlRef.current) {
        URL.revokeObjectURL(qrUrlRef.current);
        qrUrlRef.current = null;
      }
      qrStampRef.current = null;
      setQrUrl(null);
      setQrError(null);
      return;
    }
    if (qrStampRef.current === stamp) return;
    qrStampRef.current = stamp;
    let cancelled = false;
    setQrError(null);

    const loadQr = async () => {
      try {
        const response = await fetch(`/api/admin/connection/qr?t=${stamp}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(data.error || "QR belum tersedia.");
        }
        const blob = await response.blob();
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        if (qrUrlRef.current) URL.revokeObjectURL(qrUrlRef.current);
        qrUrlRef.current = url;
        setQrUrl(url);
      } catch (error) {
        if (cancelled) return;
        qrStampRef.current = null;
        setQrUrl(null);
        setQrError(
          error instanceof Error ? error.message : "Gagal memuat QR.",
        );
      }
    };

    void loadQr();
    return () => {
      cancelled = true;
    };
  }, [connection?.qrAvailable, connection?.qrUpdatedAt, connection?.status, token]);

  async function runAction(kind: "restart" | "reset") {
    if (kind === "reset") {
      const confirmed = window.confirm(
        "Putuskan tautan WhatsApp server ini? Kamu perlu memindai QR baru dari HP. Statistik penggunaan tidak terpengaruh dan media tetap dihapus otomatis setelah job selesai.",
      );
      if (!confirmed) return;
    }
    setBusy(kind);
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/connection/${kind}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as {
        connection?: ConnectionInfo;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "Aksi koneksi gagal.");
      }
      if (data.connection) setConnection(data.connection);
      setLoadError(null);
      setNotice(
        kind === "reset"
          ? "Tautan diputuskan. QR baru akan muncul dalam beberapa detik."
          : "Koneksi sedang dimulai ulang. Status akan diperbarui otomatis.",
      );
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Aksi koneksi gagal.",
      );
    } finally {
      setBusy(null);
    }
  }

  const status = loadError ? "unreachable" : (connection?.status ?? "unknown");
  const statusLabel = loadError
    ? "Tidak terhubung"
    : connection
      ? (STATUS_LABEL[status] ?? status)
      : "Memeriksa…";
  const qrNeeded = Boolean(
    connection?.qrAvailable ||
      status === "waiting_qr" ||
      status === "connecting" ||
      status === "starting",
  );
  const accountLabel =
    connection?.selfName ||
    (connection && connection.status !== "open"
      ? "Belum ada akun tertaut"
      : connection?.serverName || "Server WhatsApp");

  return (
    <section className="mt-8 rounded-card border border-rule bg-sand p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
            Koneksi server
          </p>
          <h2 className="mt-2 font-display text-[clamp(1.6rem,3vw,2rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
            WhatsApp &amp; bot
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex h-6 items-center rounded-pill px-2.5 font-mono text-[9px] uppercase tracking-[0.12em]",
              STATUS_STYLE[status] ?? "bg-paper text-ink-soft",
            )}
          >
            {statusLabel}
          </span>
          <button
            type="button"
            onClick={() => void loadConnection(true)}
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
            Setelah bot aktif kembali, status akan diperbarui otomatis. Kamu
            juga bisa mengecek ulang dengan tombol Cek status.
          </p>
        </div>
      ) : !connection ? (
        <p className="mt-5 text-sm text-ink-soft">
          Memeriksa koneksi server…
        </p>
      ) : (
        <>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <div className="rounded-btn border border-rule/60 bg-paper p-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
                Akun tertaut
              </p>
              <p className="mt-2 text-sm font-medium text-ink">
                {accountLabel}
              </p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
                {connection.selfNumber
                  ? `Nomor bot ${connection.selfNumber}`
                  : `Server ${connection.serverName}`}
              </p>
              {connection.connectedAt && (
                <p className="mt-2 text-xs text-ink-soft">
                  Tersambung sejak {formatWhen(connection.connectedAt)}
                </p>
              )}
              {connection.lastMessageAt && (
                <p className="mt-1 text-xs text-muted">
                  Pesan terakhir {formatWhen(connection.lastMessageAt)}
                </p>
              )}
            </div>
            <div className="rounded-btn border border-rule/60 bg-paper p-4">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
                Sesi WhatsApp
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                Pakai tombol ini bila koneksi bermasalah atau nomor perlu
                ditautkan ulang.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void runAction("restart")}
                  disabled={busy !== null}
                  className="inline-flex h-10 items-center rounded-btn border border-rule bg-sand px-3.5 text-xs font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink disabled:opacity-50"
                >
                  {busy === "restart" ? "Menyambung…" : "Sambung ulang"}
                </button>
                <button
                  type="button"
                  onClick={() => void runAction("reset")}
                  disabled={busy !== null}
                  className="inline-flex h-10 items-center rounded-btn border border-orange/40 bg-paper px-3.5 text-xs font-medium text-orange transition-colors duration-300 ease-standard hover:border-orange hover:bg-orange/5 disabled:opacity-50"
                >
                  {busy === "reset"
                    ? "Memutuskan…"
                    : "Putuskan tautan & QR baru"}
                </button>
              </div>
            </div>
          </div>

          {connection.lastError && (
            <p
              role="alert"
              className="mt-3 rounded-btn border border-orange/40 bg-orange/5 px-4 py-3 text-sm leading-relaxed text-orange"
            >
              {connection.lastError}
            </p>
          )}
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

          {qrNeeded && (
            <div className="mt-5 grid gap-5 rounded-btn border border-rule/60 bg-paper p-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
              <div className="flex h-[220px] w-[220px] items-center justify-center overflow-hidden rounded-btn border border-rule/60 bg-paper">
                {qrUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrUrl}
                    alt="Kode QR untuk menautkan perangkat WhatsApp ke server"
                    width={220}
                    height={220}
                    className="h-[220px] w-[220px]"
                  />
                ) : (
                  <span className="px-4 text-center font-mono text-[10px] uppercase leading-relaxed tracking-[0.1em] text-muted">
                    {qrError ?? "Menyiapkan kode QR…"}
                  </span>
                )}
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                  Tautkan perangkat
                </p>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">
                  Di HP: buka{" "}
                  <strong className="font-medium text-ink">
                    WhatsApp → Pengaturan → Perangkat Tertaut → Tautkan
                    Perangkat
                  </strong>
                  , lalu pindai QR di samping. QR berganti otomatis.
                </p>
                {qrError && qrUrl && (
                  <p className="mt-2 text-xs text-orange">{qrError}</p>
                )}
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Jangan bagikan QR atau folder sesi. Setelah tertaut, QR
                  hilang dan status menjadi Terhubung.
                </p>
              </div>
            </div>
          )}

          {!qrNeeded && status !== "open" && (
            <p className="mt-4 text-sm leading-relaxed text-ink-soft">
              Koneksi belum terbuka. Klik <strong>Sambung ulang</strong> untuk
              mencoba lagi, atau{" "}
              <strong>Putuskan tautan &amp; QR baru</strong> untuk menautkan
              ulang nomor.
            </p>
          )}
          {status === "open" && !connection.qrAvailable && (
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Butuh menautkan ulang? Tombol{" "}
              <strong>Putuskan tautan &amp; QR baru</strong> memutus sesi ini
              dan menampilkan QR untuk dipindai.
            </p>
          )}
        </>
      )}

      <p className="mt-5 border-t border-rule/30 pt-4 text-xs leading-relaxed text-muted">
        Perubahan dari panel ini hanya memengaruhi koneksi WhatsApp bot di
        server. Statistik penggunaan tidak berubah dan media tetap dihapus
        otomatis setelah job selesai.
      </p>
    </section>
  );
}
