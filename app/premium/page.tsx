import type { Metadata } from "next";
import Link from "next/link";
import { CheckIcon, ShieldCheckIcon } from "@/components/icons";
import { PageHeader } from "@/components/page-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Premium — Segera Hadir — ClearClip",
  description:
    "ClearClip Premium masih disiapkan. Pengiriman pribadi tanpa grup belum dibuka; paket dan harga belum tersedia.",
  alternates: { canonical: "/premium" },
};

export default function PremiumPage() {
  return (
    <div className="min-h-screen bg-paper">
      <PageHeader active="premium" />
      <main>
        <section className="border-b border-rule/40 bg-charcoal text-cream">
          <div className="container-wide grid gap-10 pb-16 pt-14 lg:grid-cols-12 lg:items-end lg:gap-12 lg:pb-20 lg:pt-20">
            <div className="lg:col-span-8">
              <p className="inline-flex items-center gap-3 font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-lime sm:text-[11px]">
                <span aria-hidden="true" className="h-1.5 w-1.5 bg-lime" />
                Premium / Coming soon
              </p>
              <h1 className="mt-6 max-w-[12ch] text-balance font-display text-[clamp(2.8rem,7vw,5.8rem)] font-normal leading-[0.96] tracking-[-0.03em] text-cream">
                Masih <span className="text-lime">disiapkan.</span>
              </h1>
              <p className="mt-6 max-w-[56ch] text-base leading-[1.7] text-sand/80">
                ClearClip Premium direncanakan untuk pengiriman pribadi tanpa
                grup. Halaman ini sengaja belum membuka paket, harga, atau
                pembayaran apa pun.
              </p>
            </div>
            <div className="lg:col-span-4">
              <div className="rounded-card border border-cream/15 bg-cream/5 p-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-sage/75">
                  Status
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="inline-flex h-8 items-center rounded-pill bg-lime px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-ink">
                    Coming soon
                  </span>
                  <span className="inline-flex h-8 items-center rounded-pill border border-cream/20 px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-cream">
                    Belum ada pembayaran
                  </span>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-cream/75">
                  Sampai Premium dibuka, semua pengiriman gratis berjalan lewat
                  grup ClearClip dan dihapus otomatis setelah 5 menit.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-paper py-14 md:py-20">
          <div className="container-wide grid gap-7 lg:grid-cols-12 lg:gap-9">
            <article className="rounded-card border border-rule bg-sand p-6 md:p-8 lg:col-span-7">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                Yang sedang direncanakan
              </p>
              <h2 className="mt-3 font-display text-[clamp(1.9rem,3.3vw,2.8rem)] font-normal leading-[1.05] tracking-[-0.02em] text-ink">
                Gratis dulu, pribadi nanti.
              </h2>
              <ul className="mt-6 space-y-4">
                {[
                  "Pengiriman hasil langsung ke nomor pribadi, tanpa dipublikasikan ke grup.",
                  "Verifikasi tetap memakai nomor WhatsApp pengguna, sehingga identitas tidak bisa ditukar.",
                  "Detail paket, batas penggunaan, dan harga belum ditentukan. Kami tidak membuka pendaftaran atau pembayaran sebelum siap.",
                ].map((item) => (
                  <li key={item} className="flex gap-3 text-sm leading-relaxed text-ink-soft">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-rule/50 pt-4 text-xs leading-relaxed text-muted">
                Tidak ada formulir pembayaran, harga, atau tombol berlangganan
                di halaman ini. Jika nanti dibuka, pengumumannya akan lewat
                halaman profil dan chat Hermes.
              </p>
            </article>

            <aside className="space-y-6 lg:col-span-5">
              <div className="rounded-card border border-rule bg-charcoal p-6 text-cream md:p-7">
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-sage/75">
                  Tetap bisa dipakai sekarang
                </p>
                <h2 className="mt-3 font-display text-[clamp(1.75rem,2.8vw,2.3rem)] font-normal leading-[1.08] tracking-[-0.02em] text-cream">
                  Gratis — Mode Grup
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-cream/75">
                  Kirim video atau gambar lewat situs, verifikasi dengan pesan
                  ke WhatsApp Licita, lalu hasilnya dipublikasikan Hermes ke
                  grup ClearClip. Nama kamu ditandai dan pesan dihapus otomatis
                  dalam 5 menit.
                </p>
                <Link
                  href="/upload"
                  className="mt-5 inline-flex h-11 items-center justify-center rounded-btn bg-lime px-4 text-sm font-semibold text-ink transition-colors duration-300 ease-standard hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
                >
                  Mulai unggah gratis
                </Link>
              </div>
              <p className="flex items-start gap-2.5 rounded-card border border-rule bg-paper p-5 text-xs leading-relaxed text-muted">
                <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                <span>
                  Halaman Premium ini hanya informasi. Belum ada fitur berbayar
                  yang aktif atau data pembayaran yang dikumpulkan.
                </span>
              </p>
              <Link
                href="/profile"
                className="inline-flex min-h-11 items-center text-sm font-medium text-ink underline decoration-rule underline-offset-4 transition-colors duration-300 ease-standard hover:decoration-ink"
              >
                Kembali ke profil
              </Link>
            </aside>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
