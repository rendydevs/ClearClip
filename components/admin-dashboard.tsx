"use client";

import { useEffect, useState, type FormEvent } from "react";
import { cn } from "@/lib/cn";
import { formatDuration } from "@/lib/whatsapp";
import { DownloadIcon, TrashIcon } from "@/components/icons";
import { AdminConnection } from "@/components/admin-connection";
import { AdminSendingControl } from "@/components/admin-sending-control";

const TOKEN_KEY = "clearclip_admin_token";

interface AdminJob {
  id: string;
  status: string;
  source: "web" | "whatsapp";
  chatJid: string;
  senderJid: string;
  senderName: string | null;
  originalName: string | null;
  mimeType: string | null;
  inputBytes: number | null;
  outputBytes: number | null;
  durationSeconds: number | null;
  outputPath: string | null;
  mediaType: "video" | "image";
  parts: number;
  splitConsent: boolean;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  canDelete: boolean;
  hasOutput: boolean;
}

const STATUS_LABEL: Record<string, string> = {
  receiving: "Menerima",
  queued: "Antre",
  processing: "Memproses",
  ready: "Siap dikirim",
  sending: "Mengirim",
  completed: "Terkirim",
  failed: "Gagal",
};

const STATUS_STYLE: Record<string, string> = {
  completed: "bg-charcoal text-lime",
  failed: "bg-orange/10 text-orange",
  processing: "bg-sage/40 text-ink",
  sending: "bg-sage/40 text-ink",
  ready: "bg-sage/40 text-ink",
  queued: "bg-paper text-ink-soft",
  receiving: "bg-paper text-ink-soft",
};

function formatBytes(bytes: number | null): string {
  if (!bytes) return "—";
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function formatWhen(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function recipientOf(job: AdminJob): string {
  const jid = job.chatJid || job.senderJid;
  const [user, server] = jid.split("@");
  if (server === "s.whatsapp.net" || server === "c.us") {
    return `+${user.split(":")[0]}`;
  }
  return job.senderName || jid;
}

export function AdminDashboard() {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [jobs, setJobs] = useState<AdminJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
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
      setJobs([]);
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const response = await fetch("/api/admin/jobs", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const data = (await response.json().catch(() => ({}))) as {
          jobs?: AdminJob[];
          error?: string;
        };
        if (cancelled) return;
        if (response.status === 401) {
          sessionStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setJobs([]);
        }
        if (!response.ok) {
          throw new Error(data.error || "Gagal memuat riwayat.");
        }
        setJobs(data.jobs ?? []);
        setError(null);
      } catch (loadError) {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Gagal memuat riwayat.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    const timer = window.setInterval(load, 6000);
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
    setNotice(null);
    sessionStorage.setItem(TOKEN_KEY, next);
    setToken(next);
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setTokenInput("");
    setJobs([]);
    setError(null);
    setNotice(null);
  }

  async function deleteJob(job: AdminJob) {
    const confirmed = window.confirm(
      `Hapus riwayat dan semua file job ${job.id.slice(0, 8)}? Tindakan ini tidak bisa dibatalkan.`,
    );
    if (!confirmed) return;
    setBusy(job.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/admin/jobs/${job.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        freedBytes?: number;
      };
      if (!response.ok) {
        throw new Error(data.error || "Gagal menghapus job.");
      }
      setNotice(
        `Job ${job.id.slice(0, 8)} dan filenya dihapus (${formatBytes(data.freedBytes ?? 0)} dibebaskan).`,
      );
      setRefreshTick((value) => value + 1);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Gagal menghapus job.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function cleanupJobs() {
    const confirmed = window.confirm(
      "Hapus semua job berstatus Terkirim/Gagal beserta file medianya? Tindakan ini tidak bisa dibatalkan.",
    );
    if (!confirmed) return;
    setBusy("cleanup");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/jobs/cleanup", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        deleted?: number;
        freedBytes?: number;
      };
      if (!response.ok) {
        throw new Error(data.error || "Gagal membersihkan riwayat.");
      }
      setNotice(
        `${data.deleted ?? 0} job dihapus, ${formatBytes(data.freedBytes ?? 0)} dibebaskan.`,
      );
      setRefreshTick((value) => value + 1);
    } catch (cleanupError) {
      setError(
        cleanupError instanceof Error
          ? cleanupError.message
          : "Gagal membersihkan riwayat.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function downloadJob(job: AdminJob, part: number) {
    setBusy(`download:${job.id}:${part}`);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/jobs/${job.id}/file?part=${part}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        },
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(data.error || "Gagal mengunduh file.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      const extension = /\.png$/i.test(job.outputPath ?? "")
        ? ".png"
        : /\.jpe?g$/i.test(job.outputPath ?? "")
          ? ".jpg"
          : ".mp4";
      const suffix = part > 1 ? `-bagian-${part}` : "";
      anchor.download =
        job.originalName && job.originalName.length > 0
          ? `ClearClip-HD-${job.originalName.replace(/\.[^.]+$/, "")}${suffix}${extension}`
          : `ClearClip-HD-${job.id.slice(0, 8)}${suffix}${extension}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (downloadError) {
      setError(
          downloadError instanceof Error
            ? downloadError.message
            : "Gagal mengunduh file.",
      );
    } finally {
      setBusy(null);
    }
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
          Masukkan token admin.
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          Token ada di file <code>.env.local</code> pada variabel{" "}
          <code>ADMIN_TOKEN</code>. Token hanya disimpan di tab browser ini
          (sessionStorage).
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

  const completed = jobs.filter((job) => job.status === "completed").length;
  const failed = jobs.filter((job) => job.status === "failed").length;
  const clearable = jobs.filter(
    (job) => job.status === "completed" || job.status === "failed",
  ).length;
  const totalBytes = jobs.reduce(
    (sum, job) => sum + (job.inputBytes ?? 0) + (job.outputBytes ?? 0),
    0,
  );

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
            Admin / Riwayat
          </p>
          <h1 className="mt-3 font-display text-[clamp(2rem,4vw,3rem)] font-normal leading-[1.06] tracking-[-0.02em] text-ink">
             Media pengguna.
          </h1>
          <p className="mt-3 max-w-[58ch] text-sm leading-relaxed text-ink-soft">
             Semua video dan gambar yang diunggah lewat web (dan video yang
             masuk lewat bot) tercatat di sini. Hapus riwayat untuk sekaligus
             menghapus file asli dan file hasil dari server.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshTick((value) => value + 1)}
            disabled={loading || busy !== null}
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

      <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-card border border-rule bg-rule md:grid-cols-4">
        {[
          ["Total job", String(jobs.length)],
          ["Terkirim", String(completed)],
          ["Gagal", String(failed)],
          ["Tersimpan", formatBytes(totalBytes)],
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

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p
          aria-live="polite"
          className="min-h-5 text-sm leading-relaxed text-ink-soft"
        >
          {notice ?? (error ? "" : "")}
        </p>
        {clearable > 0 && (
          <button
            type="button"
            onClick={cleanupJobs}
            disabled={busy !== null}
            className="inline-flex h-10 items-center gap-2 rounded-btn border border-orange/40 bg-paper px-4 text-xs font-medium text-orange transition-colors duration-300 ease-standard hover:border-orange hover:bg-orange/5 disabled:opacity-50"
          >
            <TrashIcon className="h-4 w-4" />
            {busy === "cleanup"
              ? "Membersihkan…"
              : `Hapus ${clearable} job selesai/gagal`}
          </button>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-btn border border-orange/40 bg-orange/5 px-4 py-3 text-sm leading-relaxed text-orange"
        >
          {error}
        </p>
      )}

      <div className="mt-4 overflow-hidden rounded-card border border-rule bg-sand">
        {jobs.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-ink-soft">
               Belum ada media yang diunggah.
            </p>
            <p className="mt-2 text-xs text-muted">
              Riwayat akan muncul otomatis setelah pengguna mengunggah lewat
               halaman Unggah.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-rule/40">
            {jobs.map((job) => {
              const isBusy =
                busy === job.id ||
                (busy?.startsWith(`download:${job.id}:`) ?? false);
              return (
                <li
                  key={job.id}
                  className="grid gap-4 p-4 sm:p-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.2fr)_auto] md:items-center md:gap-6"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
                        {formatWhen(job.createdAt)}
                      </span>
                      <span className="inline-flex h-5 items-center rounded-pill border border-rule px-2 font-mono text-[9px] uppercase tracking-[0.14em] text-ink-soft">
                        {job.source === "web" ? "Web upload" : "WhatsApp"}
                      </span>
                      <span className="inline-flex h-5 items-center rounded-pill border border-rule px-2 font-mono text-[9px] uppercase tracking-[0.14em] text-ink-soft">
                        {job.mediaType === "image" ? "Gambar" : "Video"}
                      </span>
                      {job.parts > 1 && (
                        <span className="inline-flex h-5 items-center rounded-pill border border-rule px-2 font-mono text-[9px] uppercase tracking-[0.14em] text-ink-soft">
                          {job.parts} bagian
                        </span>
                      )}
                      <span
                        className={cn(
                          "inline-flex h-5 items-center rounded-pill px-2 font-mono text-[9px] uppercase tracking-[0.12em]",
                          STATUS_STYLE[job.status] ??
                            "bg-paper text-ink-soft",
                        )}
                      >
                        {STATUS_LABEL[job.status] ?? job.status}
                      </span>
                    </div>
                    <p className="mt-2 truncate text-sm font-medium text-ink">
                      {job.originalName ||
                        `Job ${job.id.slice(0, 8)} (WhatsApp)`}
                    </p>
                    <p className="mt-1.5 font-mono text-[10px] uppercase leading-relaxed tracking-[0.08em] text-muted">
                      {recipientOf(job)} ·{" "}
                      {job.mediaType === "image"
                        ? "Gambar"
                        : formatDuration(job.durationSeconds ?? 0)}{" "}
                      ·{" "}
                      {formatBytes(job.inputBytes)} → {formatBytes(job.outputBytes)}
                    </p>
                    {job.error && (
                      <p className="mt-2 max-w-[64ch] text-xs leading-relaxed text-orange">
                        {job.error}
                      </p>
                    )}
                  </div>

                  <div className="min-w-0">
                    <p className="truncate font-mono text-[10px] uppercase tracking-[0.1em] text-muted">
                      ID {job.id}
                    </p>
                    <p className="mt-1.5 text-xs text-ink-soft">
                      Diperbarui {formatWhen(job.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 md:justify-end">
                    {job.hasOutput && job.status === "completed" && (
                      <>
                        {Array.from(
                          { length: Math.max(1, job.parts) },
                          (_, index) => index + 1,
                        ).map((part) => (
                          <button
                            key={part}
                            type="button"
                            onClick={() => downloadJob(job, part)}
                            disabled={isBusy || busy !== null}
                            className="inline-flex h-10 items-center gap-2 rounded-btn border border-rule bg-paper px-3 text-xs font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink disabled:opacity-50"
                          >
                            <DownloadIcon className="h-4 w-4" />
                            {busy === `download:${job.id}:${part}`
                              ? "Mengunduh…"
                              : job.parts > 1
                                ? `Unduh HD ${part}/${job.parts}`
                                : "Unduh HD"}
                          </button>
                        ))}
                      </>
                    )}
                    {job.canDelete ? (
                      <button
                        type="button"
                        onClick={() => deleteJob(job)}
                        disabled={isBusy || busy !== null}
                        className="inline-flex h-10 items-center gap-2 rounded-btn border border-orange/40 bg-paper px-3 text-xs font-medium text-orange transition-colors duration-300 ease-standard hover:border-orange hover:bg-orange/5 disabled:opacity-50"
                      >
                        <TrashIcon className="h-4 w-4" />
                        {busy === job.id ? "Menghapus…" : "Hapus"}
                      </button>
                    ) : (
                      <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-muted">
                        Hapus setelah selesai
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
