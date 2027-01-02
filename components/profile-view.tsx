"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRightIcon, CheckIcon, ShieldCheckIcon } from "@/components/icons";
import { normalizeWhatsAppPhone } from "@/lib/whatsapp";

const VERIFICATION_STORAGE_KEY = "clearclip_upload_verification";

type ProfilePhase = "loading" | "guest" | "expired" | "verified" | "error";

interface VerifiedProfile {
  phone: string;
  displayName: string | null;
  remainingUploads: number;
  expiresAt: number;
  uploadLimit: number;
}

function formatCountdown(milliseconds: number): string {
  const total = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatDeleteWindow(seconds: number): string {
  if (seconds > 0 && seconds % 60 === 0) return `${seconds / 60} menit`;
  return `${seconds} detik`;
}

export function ProfileView({
  groupInviteUrl,
  deleteAfterSeconds,
}: {
  groupInviteUrl: string | null;
  deleteAfterSeconds: number;
}) {
  const [phase, setPhase] = useState<ProfilePhase>("loading");
  const [profile, setProfile] = useState<VerifiedProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(VERIFICATION_STORAGE_KEY);
    } catch {
      raw = null;
    }
    if (!raw) {
      setPhase("guest");
      return;
    }

    let saved: {
      phone?: unknown;
      token?: unknown;
      expiresAt?: unknown;
      remainingUploads?: unknown;
      uploadLimit?: unknown;
    };
    try {
      saved = JSON.parse(raw) as typeof saved;
    } catch {
      setPhase("expired");
      return;
    }
    const phone =
      typeof saved.phone === "string"
        ? normalizeWhatsAppPhone(saved.phone)
        : null;
    const token = typeof saved.token === "string" ? saved.token : "";
    const storedExpiry =
      typeof saved.expiresAt === "number" ? saved.expiresAt : 0;
    if (!phone || !token || token.length > 512) {
      setPhase("expired");
      return;
    }

    const check = async () => {
      try {
        const response = await fetch("/api/verify/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone,
            verificationToken: token,
          }),
          signal: AbortSignal.timeout(8000),
        });
        const data = (await response.json().catch(() => ({}))) as {
          status?: string;
          expiresAt?: number;
          remainingUploads?: number;
          identity?: { displayName?: string };
        };
        if (cancelled) return;
        if (
          response.ok &&
          data.status === "verified" &&
          typeof data.expiresAt === "number" &&
          data.expiresAt > Date.now()
        ) {
          setProfile({
            phone,
            displayName:
              typeof data.identity?.displayName === "string"
                ? data.identity.displayName
                : null,
            remainingUploads:
              typeof data.remainingUploads === "number"
                ? data.remainingUploads
                : typeof saved.remainingUploads === "number"
                  ? saved.remainingUploads
                  : 0,
            expiresAt: data.expiresAt,
            uploadLimit:
              typeof saved.uploadLimit === "number" ? saved.uploadLimit : 4,
          });
          setError(null);
          setPhase("verified");
          setClock(Date.now());
          return;
        }
        if (response.ok && (data.status === "expired" || data.status === "invalid")) {
          setPhase("expired");
          return;
        }
        if (!storedExpiry || storedExpiry <= Date.now()) {
          setPhase("expired");
          return;
        }
        setError("Sesi belum bisa diperiksa. Coba muat ulang sebentar lagi.");
        setPhase("error");
      } catch {
        if (cancelled) return;
        if (storedExpiry > Date.now()) {
          setError(
            "Server verifikasi belum bisa dihubungi. Coba muat ulang sebentar lagi.",
          );
          setPhase("error");
        } else {
          setPhase("expired");
        }
      }
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (phase !== "verified" || !profile) return;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [phase, profile]);

  const shownPhase: ProfilePhase =
    phase === "verified" && profile && clock >= profile.expiresAt
      ? "expired"
      : phase;
  const deleteWindow = formatDeleteWindow(deleteAfterSeconds);

  return (
    <>
      <section className="border-b border-rule/40 bg-charcoal text-cream">
        <div className="container-wide grid gap-10 pb-14 pt-12 lg:grid-cols-12 lg:items-end lg:gap-12 lg:pb-16 lg:pt-16">
          <div className="lg:col-span-8">
            <p className="inline-flex items-center gap-3 font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-lime sm:text-[11px]">
              <span aria-hidden="true" className="h-1.5 w-1.5 bg-lime" />
              Profil / Gratis
            </p>
            <h1 className="mt-6 max-w-[14ch] text-balance font-display text-[clamp(2.4rem,5.5vw,4.5rem)] font-normal leading-[1.03] tracking-[-0.025em] text-cream">
              Profil &amp; paket <span className="text-lime">kamu.</span>
            </h1>
            <p className="mt-5 max-w-[56ch] text-base leading-[1.65] text-sand/80">
              ClearClip belum memakai akun permanen. Profil ini membaca sesi
              verifikasi di browser yang sama, lalu menampilkan paket aktif,
              sisa kuota, dan jalur pengiriman kamu.
            </p>
          </div>
          <div className="lg:col-span-4">
            <div className="rounded-card border border-cream/15 bg-cream/5 p-5">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sage/75">
                Paket saat ini
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex h-8 items-center rounded-pill bg-lime px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink">
                  Gratis
                </span>
                <span className="inline-flex h-8 items-center rounded-pill border border-cream/20 px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-cream">
                  Mode Grup
                </span>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-cream/75">
                Pengiriman lewat grup ClearClip, diatur Hermes/Licita. Hasil
                ditandai nama pengunggah dan dihapus otomatis {deleteWindow}.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-paper py-12 md:py-16">
        <div className="container-wide grid gap-7 lg:grid-cols-12 lg:gap-9">
          <div className="space-y-7 lg:col-span-8">
            <article className="rounded-card border border-rule bg-sand p-6 md:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                    Identitas sesi
                  </p>
                  <h2 className="mt-3 font-display text-[clamp(1.75rem,3vw,2.4rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
                    {shownPhase === "verified"
                      ? profile?.displayName || "Anggota ClearClip"
                      : "Verifikasi di browser ini"}
                  </h2>
                </div>
                <span
                  className={[
                    "inline-flex h-7 items-center gap-1.5 rounded-pill px-3 font-mono text-[9px] uppercase tracking-[0.12em]",
                    shownPhase === "verified"
                      ? "bg-charcoal text-lime"
                      : "border border-rule text-ink-soft",
                  ].join(" ")}
                >
                  {shownPhase === "verified" ? (
                    <>
                      <CheckIcon className="h-3 w-3" />
                      Terverifikasi
                    </>
                  ) : shownPhase === "loading" ? (
                    "Memeriksa"
                  ) : shownPhase === "expired" ? (
                    "Sesi berakhir"
                  ) : (
                    "Belum terverifikasi"
                  )}
                </span>
              </div>

              {shownPhase === "loading" ? (
                <div className="mt-6 space-y-3" aria-live="polite">
                  <div className="h-4 w-2/3 animate-pulse rounded-btn bg-rule/20" />
                  <div className="h-4 w-1/2 animate-pulse rounded-btn bg-rule/20" />
                  <p className="pt-2 text-sm text-muted">
                    Memeriksa sesi verifikasi browser…
                  </p>
                </div>
              ) : shownPhase === "verified" && profile ? (
                <>
                  <dl className="mt-6 grid gap-px overflow-hidden rounded-btn border border-rule bg-rule sm:grid-cols-3">
                    <div className="bg-paper px-4 py-4">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                        Nomor
                      </dt>
                      <dd className="mt-2 font-mono text-sm text-ink">
                        +{profile.phone}
                      </dd>
                    </div>
                    <div className="bg-paper px-4 py-4">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                        Sisa unggahan
                      </dt>
                      <dd className="mt-2 font-mono text-sm text-ink">
                        {profile.remainingUploads} / {profile.uploadLimit}
                      </dd>
                    </div>
                    <div className="bg-paper px-4 py-4">
                      <dt className="font-mono text-[9px] uppercase tracking-[0.14em] text-muted">
                        Berlaku
                      </dt>
                      <dd className="mt-2 font-mono text-sm text-ink">
                        {formatCountdown(profile.expiresAt - clock)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-4 max-w-[60ch] text-sm leading-relaxed text-ink-soft">
                    Nomor ini sudah diverifikasi lewat pesan masuk dari
                    WhatsApp-nya dan tercatat sebagai anggota grup ClearClip.
                    Sesi berlaku 10 menit dengan kuota 4 unggahan. Setelah itu,
                    buat verifikasi baru dari halaman unggah.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Link
                      href="/upload"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-btn bg-charcoal px-4 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                    >
                      Unggah media
                      <ArrowRightIcon className="h-4 w-4" />
                    </Link>
                    {groupInviteUrl ? (
                      <a
                        href={groupInviteUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-11 items-center justify-center rounded-btn border border-rule bg-paper px-4 text-sm font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                      >
                        Buka grup ClearClip
                      </a>
                    ) : null}
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-5 max-w-[60ch] text-sm leading-relaxed text-ink-soft">
                    {shownPhase === "error"
                      ? error
                      : shownPhase === "expired"
                        ? "Sesi verifikasi di browser ini sudah berakhir. Buat kode baru untuk mendapatkan 4 unggahan lagi."
                        : "Belum ada sesi terverifikasi di browser ini. Masuk grup ClearClip, buat kode di halaman unggah, lalu kirim pesan verifikasi dari WhatsApp nomormu ke Licita."}
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Link
                      href="/upload"
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-btn bg-charcoal px-4 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                    >
                      Mulai verifikasi
                      <ArrowRightIcon className="h-4 w-4" />
                    </Link>
                    {groupInviteUrl ? (
                      <a
                        href={groupInviteUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-11 items-center justify-center rounded-btn border border-rule bg-paper px-4 text-sm font-medium text-ink transition-colors duration-300 ease-standard hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                      >
                        Gabung grup ClearClip
                      </a>
                    ) : null}
                  </div>
                </>
              )}

              <p className="mt-5 border-t border-rule/50 pt-4 text-xs leading-relaxed text-muted">
                Profil ini hanya hidup selama sesi browser terverifikasi.
                Tidak ada akun permanen, belum ada login, dan tidak ada data
                pembayaran yang disimpan.
              </p>
            </article>

            <article className="rounded-card border border-rule bg-sand p-6 md:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                    Paket aktif
                  </p>
                  <h2 className="mt-3 font-display text-[clamp(1.65rem,2.7vw,2.2rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
                    Gratis — Mode Grup
                  </h2>
                </div>
                <span className="inline-flex h-7 items-center rounded-pill bg-charcoal px-3 font-mono text-[9px] uppercase tracking-[0.12em] text-lime">
                  Aktif
                </span>
              </div>
              <p className="mt-4 max-w-[62ch] text-sm leading-relaxed text-ink-soft">
                Pada tahap ini semua pengguna memakai jalur gratis lewat grup
                ClearClip. Licita menjadi admin dan pengendali pengiriman,
                sedangkan ClearClip tetap memproses media di server.
              </p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                {[
                  "Hasil dikirim oleh Hermes/Licita ke grup ClearClip.",
                  "Nama pengunggah ditandai dengan mention asli.",
                  `Pesan hasil dihapus otomatis dalam ${deleteWindow}.`,
                  "4 unggahan per verifikasi; verifikasi berlaku 10 menit.",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5 text-[13px] leading-relaxed text-ink-soft">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="rounded-card border border-rule bg-sand p-6 md:p-8">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                Grup pengiriman
              </p>
              <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-[clamp(1.65rem,2.7vw,2.2rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink">
                    ClearClip
                  </h2>
                  <p className="mt-2 max-w-[55ch] text-sm leading-relaxed text-ink-soft">
                    Grup siaran khusus admin. Pengguna tidak bisa mengirim
                    pesan di grup; hanya Hermes dan admin yang bisa
                    mempublikasikan hasil. Setiap pesan hasil mencantumkan
                    mention nama pengunggah dan pemberitahuan retensi.
                  </p>
                </div>
                {groupInviteUrl ? (
                  <a
                    href={groupInviteUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 shrink-0 items-center justify-center rounded-btn border border-ink bg-ink px-4 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                  >
                    Gabung grup
                  </a>
                ) : null}
              </div>
              <p className="mt-5 flex items-start gap-2.5 border-t border-rule/50 pt-4 text-xs leading-relaxed text-muted">
                <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                <span>
                  Grup hanya untuk pengiriman gratis. Anggota grup dapat saling
                  melihat nomor; jangan unggah media sensitif. Hasil di grup
                  dihapus otomatis {deleteWindow} setelah dikirim.
                </span>
              </p>
            </article>
          </div>

          <aside className="space-y-7 lg:col-span-4">
            <nav
              aria-label="Menu profil"
              className="rounded-card border border-rule bg-sand p-6"
            >
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                Menu
              </p>
              <div className="mt-4 space-y-1">
                {[
                  { href: "/profile", label: "Profil", hint: "Kamu di sini" },
                  { href: "/upload", label: "Unggah media", hint: "Mulai kirim" },
                  { href: "/premium", label: "Premium", hint: "Coming soon", soon: true },
                  { href: "/", label: "Beranda", hint: "Halaman utama" },
                ].map((item, index) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={item.href === "/profile" ? "page" : undefined}
                    className="flex min-h-12 items-center justify-between gap-3 border-b border-rule/40 px-1 py-2 text-sm text-ink transition-colors duration-200 ease-standard last:border-b-0 hover:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-[9px] text-muted">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {item.label}
                    </span>
                    <span
                      className={[
                        "font-mono text-[9px] uppercase tracking-[0.08em]",
                        item.soon ? "text-ink-soft" : "text-muted",
                      ].join(" ")}
                    >
                      {item.hint}
                    </span>
                  </Link>
                ))}
              </div>
            </nav>

            <div className="rounded-card border border-rule bg-charcoal p-6 text-cream">
              <div className="flex items-center justify-between gap-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-sage/75">
                  Rencana berikutnya
                </p>
                <span className="inline-flex h-6 items-center rounded-pill border border-lime/35 px-2.5 font-mono text-[8px] uppercase tracking-[0.1em] text-lime">
                  Coming soon
                </span>
              </div>
              <h2 className="mt-3 font-display text-[clamp(1.65rem,2.7vw,2.2rem)] font-normal leading-[1.08] tracking-[-0.02em] text-cream">
                Premium
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-cream/75">
                Pengiriman pribadi tanpa grup sedang disiapkan. Paket dan
                harga belum dibuka, dan belum ada pembayaran yang bisa
                dilakukan di sini.
              </p>
              <Link
                href="/premium"
                className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-btn bg-lime px-4 text-sm font-semibold text-ink transition-colors duration-300 ease-standard hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
              >
                Lihat halaman Premium
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>

            <p className="text-xs leading-relaxed text-muted">
              Data di halaman ini berasal dari sesi verifikasi yang tersimpan
              di browser kamu. Server bot tetap menyimpan status verifikasi
              untuk mengatur kuota dan keamanan pengiriman.
            </p>
          </aside>
        </div>
      </section>
    </>
  );
}
