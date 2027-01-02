"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AdminConnection } from "@/components/admin-connection";
import { AdminSendingControl } from "@/components/admin-sending-control";
import { ShieldCheckIcon } from "@/components/icons";

const TOKEN_KEY = "clearclip_admin_token";

interface UsageTotals {
  jobs: number;
  completed: number;
  failed: number;
  active: number;
  videoJobs: number;
  imageJobs: number;
  durationSeconds: number;
  inputBytes: number;
  outputBytes: number;
  mediaDeletedJobs: number;
  mediaDeletedBytes: number;
}

interface UsageWindow {
  jobs: number;
  completed: number;
  failed: number;
  durationSeconds: number;
  inputBytes: number;
  outputBytes: number;
}

interface UsageResponse {
  generatedAt: string;
  total: UsageTotals;
  last24h: UsageWindow;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1000) return `${Math.round(bytes / 1000)} KB`;
  return `${bytes} B`;
}

function formatDuration(seconds: number): string {
  if (!seconds) return "0 dtk";
  const total = Math.round(seconds);
  if (total < 60) return `${total} dtk`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes} mnt`;
  const hours = Math.floor(minutes / 60);
  return `${hours} j ${minutes % 60} mnt`;
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function AdminDashboard() {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [usage, setUsage] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY);
    if (saved) {
      setToken(saved);
      setTokenInput(saved);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || !token) {
      setUsage(null);
      return;
    }
    let cancelled = false;

    const load = async (showLoading: boolean) => {
      if (showLoading) setLoading(true);
      try {
        const response = await fetch("/api/admin/usage", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as Partial<
          UsageResponse
        > & { error?: string };
        if (cancelled) return;
        if (response.status === 401) {
          sessionStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUsage(null);
          setError("Token admin tidak valid atau sudah berubah.");
          return;
        }
        if (!response.ok || !data.total || !data.last24h) {
          throw new Error(data.error || "Gagal memuat penggunaan.");
        }
        setUsage({
          generatedAt: data.generatedAt ?? new Date().toISOString(),
          total: data.total,
          last24h: data.last24h,
        });
        setError(null);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Gagal memuat penggunaan.",
          );
        }
      } finally {
        if (!cancelled && showLoading) setLoading(false);
      }
    };

    void load(true);
    const timer = window.setInterval(() => {
      void load(false);
    }, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [ready, token, refreshTick]);

  function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = tokenInput.trim();
    if (!next) {
      setError("Masukkan token admin.");
      return;
    }
    setError(null);
    sessionStorage.setItem(TOKEN_KEY, next);
    setToken(next);
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setTokenInput("");
    setUsage(null);
    setError(null);
  }

  if (!ready) {
    return (
      <div className="rounded-card border border-rule bg-sand p-6 text-sm text-muted">
        Memuat panel admin…
      </div>
    );
  }

  if (!token) {
    return (
      <form
        onSubmit={handleLogin}
        className="mx-auto w-full max-w-md rounded-card border border-rule bg-sand p-6 md:p-8"
      >
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
          Admin area
        </p>
        <h2 className="mt-3 font-display text-[2rem] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
          Masuk ke panel penggunaan.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          Panel ini hanya menampilkan statistik penggunaan agregat. Token ada
          di file <code>.env.local</code> pada variabel{" "}
          <code>ADMIN_TOKEN</code> dan hanya disimpan di tab browser ini.
        </p>
        <label
          htmlFor="admin-token"
          className="mt-6 block text-sm font-medium text-ink"
        >
          Token admin
        </label>
        <input
          id="admin-token"
          type="password"
          value={tokenInput}
          onChange={(event) => setTokenInput(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="mt-2 h-12 w-full rounded-btn border border-rule bg-paper px-4 font-mono text-sm text-ink transition-colors duration-300 ease-standard focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/25"
        />
        {error && (
          <p role="alert" className="mt-3 text-sm text-orange">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn bg-lime px-5 text-sm font-semibold text-ink transition-colors duration-300 ease-standard hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
        >
          Masuk
        </button>
      </form>
    );
  }

  const totals = usage?.total;
  const recent = usage?.last24h;

  return (
    <div data-admin-usage="">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-[64ch]">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
            Admin / Penggunaan
          </p>
          <h1 className="mt-3 font-display text-[clamp(2rem,4vw,3rem)] font-normal leading-[1.06] tracking-[-0.02em] text-ink">
            Penggunaan sistem.
          </h1>
          <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-ink-soft">
            Panel ini hanya menampilkan statistik agregat. Tidak ada nama file,
            nomor pengguna, riwayat media, atau tombol unduh di sini—semua
            media dihapus otomatis setelah selesai diproses.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshTick((value) => value + 1)}
            disabled={loading}
            className="inline-flex h-10 items-center rounded-btn border border-rule bg-paper px-4 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft transition-colors duration-300 ease-standard hover:border-ink disabled:opacity-50"
          >
            {loading ? "Memuat…" : "Muat ulang"}
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex h-10 items-center rounded-btn border border-rule bg-paper px-4 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft transition-colors duration-300 ease-standard hover:border-ink"
          >
            Keluar
          </button>
        </div>
      </div>

      <AdminConnection token={token} />
      <AdminSendingControl token={token} />

      {error && (
        <p
          role="alert"
          className="mt-6 rounded-btn border border-orange/40 bg-orange/5 px-4 py-3 text-sm leading-relaxed text-orange"
        >
          {error}
        </p>
      )}

      {!usage || !totals || !recent ? (
        <div className="mt-6 rounded-card border border-rule bg-sand p-6 text-sm text-muted">
          {loading ? "Memuat penggunaan…" : "Penggunaan belum tersedia."}
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
              Ringkasan penggunaan
            </p>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted">
              Diperbarui {formatWhen(usage.generatedAt)}
            </p>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-rule bg-rule md:grid-cols-4">
            {[
              ["Total job", String(totals.jobs)],
              ["Terkirim", String(totals.completed)],
              ["Gagal", String(totals.failed)],
              ["Sedang berjalan", String(totals.active)],
            ].map(([label, value]) => (
              <div key={label} className="bg-sand p-4 md:p-5">
                <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
                  {label}
                </dt>
                <dd className="mt-2 font-display text-2xl leading-none tracking-[-0.02em] text-ink">
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-rule bg-rule lg:grid-cols-4">
            {[
              ["Durasi diproses", formatDuration(totals.durationSeconds)],
              [
                "Jenis media",
                `${totals.videoJobs} video · ${totals.imageJobs} gambar`,
              ],
              ["Media dihapus", `${totals.mediaDeletedJobs} job`],
              ["Data dihapus", formatBytes(totals.mediaDeletedBytes)],
            ].map(([label, value]) => (
              <div key={label} className="bg-sand p-4 md:p-5">
                <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
                  {label}
                </dt>
                <dd className="mt-2 text-lg font-medium leading-tight tracking-[-0.01em] text-ink">
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <div className="rounded-card border border-rule bg-sand p-5 md:p-6">
              <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-ink-soft">
                24 jam terakhir
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  ["Job masuk", String(recent.jobs)],
                  ["Terkirim", String(recent.completed)],
                  ["Gagal", String(recent.failed)],
                  ["Durasi", formatDuration(recent.durationSeconds)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                      {label}
                    </dt>
                    <dd className="mt-1.5 text-lg font-medium leading-none text-ink">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 border-t border-rule/40 pt-4 text-xs leading-relaxed text-muted">
                Total {formatBytes(recent.inputBytes + recent.outputBytes)} data
                diproses dalam 24 jam terakhir.
              </p>
            </div>

            <div className="rounded-card border border-rule bg-charcoal p-5 text-cream md:p-6">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-btn bg-lime text-ink">
                  <ShieldCheckIcon className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-lime">
                    Privasi by design
                  </p>
                  <p className="mt-3 max-w-[56ch] text-sm leading-relaxed text-cream/80">
                    Tidak ada nama file, nomor pengguna, riwayat media, atau
                    tautan unduh di panel ini. File asli, master HD, dan preview
                    dihapus otomatis setelah job selesai atau gagal.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
