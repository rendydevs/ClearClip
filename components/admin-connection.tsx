"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

interface PairingInfo {
  phone: string;
  code: string;
  createdAt: number;
}

interface BrandingInfo {
  status: "idle" | "pending" | "applied" | "failed";
  profilePicture: boolean;
  bio: boolean;
  appliedAt: string | null;
  error: string | null;
}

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
  pairing?: PairingInfo | null;
  branding?: BrandingInfo;
  deliveryMode?: string;
  managedBy?: "hermes" | "clearclip";
}

const STATUS_LABEL: Record<string, string> = {
  starting: "Menyiapkan…",
  waiting_qr: "Menunggu QR",
  waiting_pairing: "Menunggu kode pairing",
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
  const [busy, setBusy] = useState<
    "refresh" | "restart" | "reset" | "pair" | null
  >(null);
  const [method, setMethod] = useState<"pairing" | "qr">("pairing");
  const [newPhone, setNewPhone] = useState("");
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const qrUrlRef = useRef<string | null>(null);
  const qrStampRef = useRef<number | null>(null);
  const wasLinkingRef = useRef(false);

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
    const linking =
      Boolean(connection?.pairing) ||
      connection?.status === "waiting_pairing" ||
      connection?.status === "waiting_qr" ||
      connection?.status === "connecting";
    if (linking) {
      wasLinkingRef.current = true;
      return;
    }
    if (wasLinkingRef.current && connection?.status === "open") {
      wasLinkingRef.current = false;
      setNotice(
        `Nomor ${connection.selfNumber ?? connection.selfName ?? "baru"} berhasil terhubung. Foto profil dan bio ClearClip diterapkan otomatis.`,
      );
      setActionError(null);
    }
  }, [
    connection?.pairing,
    connection?.selfName,
    connection?.selfNumber,
    connection?.status,
  ]);

  useEffect(() => {
    if (connection?.pairing?.phone) {
      setNewPhone(connection.pairing.phone);
    }
  }, [connection?.pairing?.phone]);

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
        "Ganti nomor lewat QR? Sesi WhatsApp nomor lama akan diputuskan dan kamu perlu memindai QR dari HP dengan nomor baru. Statistik penggunaan tidak terpengaruh dan media tetap dihapus otomatis setelah job selesai.",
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
          ? "Sesi lama diputuskan. QR untuk nomor baru akan muncul dalam beberapa detik."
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

  async function runPairing() {
    const phone = normalizeWhatsAppPhone(newPhone);
    if (!phone || busy !== null) {
      setActionError(
        "Masukkan nomor WhatsApp baru yang valid. Contoh: 08123456789 atau +628123456789.",
      );
      return;
    }
    const current =
      connection?.selfName || connection?.selfNumber || "nomor yang sekarang";
    const confirmed = window.confirm(
      `Ganti nomor WhatsApp dari ${current} ke +${phone}? Sesi lama akan diputuskan, lalu kode pairing dibuat untuk nomor baru.`,
    );
    if (!confirmed) return;
    setBusy("pair");
    setActionError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/connection/pair", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ phone }),
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as {
        connection?: ConnectionInfo;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          data.error ||
            "Gagal membuat kode pairing. Periksa status koneksi lalu coba lagi.",
        );
      }
      if (data.connection) setConnection(data.connection);
      setLoadError(null);
      setNewPhone(phone);
      if (data.connection?.pairing) {
        setNotice(
          "Kode pairing siap. Masukkan kode tersebut di HP dengan nomor baru melalui menu Perangkat Tertaut.",
        );
      } else if (data.connection?.status === "open") {
        setNotice(
          `Nomor ${data.connection.selfNumber ?? data.connection.selfName ?? "baru"} sudah terhubung.`,
        );
      } else {
        setNotice(
          "Permintaan pairing diproses. Status akan diperbarui otomatis.",
        );
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Gagal membuat kode pairing.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function copyPairingCode() {
    if (!connection?.pairing?.code) return;
    try {
      await navigator.clipboard.writeText(connection.pairing.code);
      setNotice("Kode pairing disalin.");
    } catch {
      setActionError("Kode tidak bisa disalin otomatis. Salin secara manual.");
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
      status === "waiting_pairing" ||
      status === "connecting" ||
      status === "starting",
  );
  const accountLabel =
    connection?.selfName ||
    (connection && connection.status !== "open"
      ? "Belum ada akun tertaut"
      : connection?.serverName || "Server WhatsApp");

  if (connection?.managedBy === "hermes" && !loadError) {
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
            <span className="inline-flex h-6 items-center rounded-pill border border-ink/20 bg-paper px-2.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ink">
              Dikelola Hermes
            </span>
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

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-btn border border-rule/60 bg-paper p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
              Akun tertaut
            </p>
            <p className="mt-2 text-sm font-medium text-ink">{accountLabel}</p>
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.08em] text-muted">
              {connection.selfNumber
                ? `Nomor bot ${connection.selfNumber}`
                : `Server ${connection.serverName}`}
            </p>
          </div>
          <div className="rounded-btn border border-rule/60 bg-paper p-4">
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
              Sesi WhatsApp
            </p>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">
              Hermes memegang satu-satunya sesi WhatsApp. ClearClip berjalan
              sebagai worker dan mengirim hasil lewat bridge Hermes, tanpa
              membuka koneksi WhatsApp kedua.
            </p>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Kontrol on/off, restart, status, traffic, dan mode algoritma
              dilakukan lewat chat Hermes.
            </p>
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
        <p className="mt-5 border-t border-rule/30 pt-4 text-xs leading-relaxed text-muted">
          Panel ini hanya menampilkan status. Penggantian nomor, QR, dan
          branding WhatsApp sengaja dikunci agar tidak menimpa sesi Licita.
        </p>
      </section>
    );
  }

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
                Pakai tombol ini bila koneksi bermasalah. Untuk mengganti
                nomor, gunakan kartu Ganti nomor WhatsApp di bawah.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void runAction("restart")}
                  disabled={busy !== null || Boolean(connection.pairing)}
                  className="inline-flex h-10 items-center rounded-btn border border-rule bg-sand px-3.5 text-xs font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink disabled:opacity-50"
                >
                  {busy === "restart" ? "Menyambung…" : "Sambung ulang"}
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

          {connection.status === "open" && connection.branding && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-btn border border-rule/60 bg-paper px-4 py-3">
              <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
                Branding ClearClip
              </p>
              {connection.branding.status === "applied" ? (
                <p className="text-xs leading-relaxed text-ink-soft">
                  Foto profil &amp; bio aktif
                  {connection.branding.appliedAt
                    ? ` · ${formatWhen(connection.branding.appliedAt)}`
                    : ""}
                </p>
              ) : connection.branding.status === "pending" ? (
                <p className="text-xs leading-relaxed text-ink-soft">
                  Menerapkan foto profil &amp; bio…
                </p>
              ) : connection.branding.status === "failed" ? (
                <p className="text-xs leading-relaxed text-orange">
                  Gagal diterapkan: {connection.branding.error ?? "tidak diketahui"}.
                  Sambung ulang untuk mencoba lagi.
                </p>
              ) : (
                <p className="text-xs leading-relaxed text-muted">
                  Menunggu akun terhubung.
                </p>
              )}
            </div>
          )}

          <div
            data-whatsapp-replace
            className="mt-5 rounded-btn border border-rule/60 bg-paper p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                  Ganti nomor WhatsApp
                </p>
                <h3 className="mt-2 font-display text-[clamp(1.35rem,2.4vw,1.65rem)] font-normal leading-tight tracking-[-0.02em] text-ink">
                  Nomor baru, tanpa mulai dari nol.
                </h3>
                <p className="mt-2 max-w-[62ch] text-sm leading-relaxed text-ink-soft">
                  Pilih kode pairing atau QR. Bot akan memutus sesi nomor lama,
                  menautkan nomor baru, lalu otomatis mengganti foto profil dan
                  bio WhatsApp ke branding ClearClip.
                </p>
              </div>
              <span className="inline-flex h-6 items-center rounded-pill border border-rule bg-sand px-2.5 font-mono text-[9px] uppercase tracking-[0.1em] text-ink-soft">
                Foto + bio otomatis
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Metode ganti nomor WhatsApp"
              className="mt-4 inline-flex rounded-pill border border-rule bg-sand p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={method === "pairing"}
                onClick={() => setMethod("pairing")}
                className={cn(
                  "inline-flex h-8 items-center rounded-pill px-3.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors duration-300 ease-standard",
                  method === "pairing"
                    ? "bg-charcoal text-lime"
                    : "text-ink-soft hover:text-ink",
                )}
              >
                Kode pairing
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={method === "qr"}
                onClick={() => setMethod("qr")}
                className={cn(
                  "inline-flex h-8 items-center rounded-pill px-3.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-colors duration-300 ease-standard",
                  method === "qr"
                    ? "bg-charcoal text-lime"
                    : "text-ink-soft hover:text-ink",
                )}
              >
                Kode QR
              </button>
            </div>

            {method === "pairing" ? (
              connection.pairing ? (
                <div className="mt-4 rounded-btn border border-ink/20 bg-sand p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
                        Kode pairing untuk +{connection.pairing.phone}
                      </p>
                      <p
                        data-pairing-code
                        className="mt-2 font-mono text-[clamp(1.8rem,4vw,2.4rem)] font-semibold leading-none tracking-[0.18em] text-ink"
                      >
                        {connection.pairing.code}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void copyPairingCode()}
                        className="inline-flex h-9 items-center rounded-btn border border-rule bg-paper px-3 text-xs font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink"
                      >
                        Salin kode
                      </button>
                      <button
                        type="button"
                        onClick={() => void runPairing()}
                        disabled={busy !== null}
                        className="inline-flex h-9 items-center rounded-btn border border-rule bg-paper px-3 text-xs font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink disabled:opacity-50"
                      >
                        {busy === "pair" ? "Menyiapkan…" : "Minta kode baru"}
                      </button>
                    </div>
                  </div>
                  <ol className="mt-4 space-y-2 text-sm leading-relaxed text-ink-soft">
                    <li>
                      <strong className="font-medium text-ink">1.</strong> Buka
                      WhatsApp di HP dengan nomor{" "}
                      <span className="font-mono text-ink">
                        +{connection.pairing.phone}
                      </span>
                      .
                    </li>
                    <li>
                      <strong className="font-medium text-ink">2.</strong>{" "}
                      Pengaturan → Perangkat Tertaut → Tautkan Perangkat →
                      Tautkan dengan nomor telepon.
                    </li>
                    <li>
                      <strong className="font-medium text-ink">3.</strong>{" "}
                      Masukkan 8 karakter kode di atas. Status akan berubah
                      menjadi Terhubung.
                    </li>
                  </ol>
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    Kode dimasukkan di HP, bukan di website ini. Jika kode
                    ditolak atau sudah tidak berlaku, minta kode baru atau
                    gunakan QR di bawah.
                  </p>
                </div>
              ) : (
                <form
                  className="mt-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void runPairing();
                  }}
                >
                  <label
                    htmlFor="replacement-phone"
                    className="block text-sm font-medium text-ink"
                  >
                    Nomor WhatsApp baru
                  </label>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                    <input
                      id="replacement-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="08123456789 atau +628123456789"
                      value={newPhone}
                      onChange={(event) => setNewPhone(event.target.value)}
                      disabled={busy !== null}
                      className="h-11 w-full rounded-btn border border-rule bg-sand px-4 text-base text-ink placeholder:text-muted/70 transition-colors duration-300 ease-standard focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/25 disabled:opacity-60 sm:max-w-[330px]"
                    />
                    <button
                      type="submit"
                      disabled={
                        busy !== null || !normalizeWhatsAppPhone(newPhone)
                      }
                      className="inline-flex h-11 items-center justify-center rounded-btn bg-charcoal px-4 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {busy === "pair"
                        ? "Menyiapkan kode…"
                        : "Minta kode pairing"}
                    </button>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    Masukkan nomor dalam format Indonesia atau awali dengan
                    kode negara. Setelah kode dibuat, buka WhatsApp di HP baru:
                    Perangkat Tertaut → Tautkan dengan nomor telepon, lalu
                    masukkan kodenya.
                  </p>
                </form>
              )
            ) : (
              <div className="mt-4">
                <p className="max-w-[62ch] text-sm leading-relaxed text-ink-soft">
                  QR cocok bila nomor baru sudah aktif di HP. Bot akan memutus
                  sesi lama dan menyiapkan QR baru. Di HP: WhatsApp → Pengaturan
                  → Perangkat Tertaut → Tautkan Perangkat, lalu pindai QR.
                </p>
                <button
                  type="button"
                  onClick={() => void runAction("reset")}
                  disabled={busy !== null}
                  className="mt-3 inline-flex h-10 items-center rounded-btn border border-orange/40 bg-sand px-4 text-sm font-medium text-orange transition-colors duration-300 ease-standard hover:border-orange hover:bg-orange/5 disabled:opacity-50"
                >
                  {busy === "reset"
                    ? "Menyiapkan QR…"
                    : "Putuskan sesi lama & tampilkan QR"}
                </button>
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  Jangan bagikan QR atau folder sesi. Setelah tertaut, QR hilang
                  dan nomor baru langsung memakai branding ClearClip.
                </p>
              </div>
            )}
          </div>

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
                  {connection.pairing ? "Atau pindai QR" : "Tautkan perangkat"}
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
              mencoba lagi, atau gunakan kartu{" "}
              <strong>Ganti nomor WhatsApp</strong> untuk menautkan ulang
              nomor.
            </p>
          )}
          {status === "open" && !connection.qrAvailable && (
            <p className="mt-4 text-xs leading-relaxed text-muted">
              Butuh menautkan ulang? Gunakan kartu{" "}
              <strong>Ganti nomor WhatsApp</strong> di atas. Sesi lama akan
              diputus dan nomor baru bisa ditautkan lewat kode pairing atau QR.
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
