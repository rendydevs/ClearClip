import type { Metadata } from "next";
import { CompareSlider } from "@/components/compare-slider";
import { FootageArtwork } from "@/components/footage-artwork";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CompareIcon,
  FilmIcon,
  SlidersIcon,
  UploadIcon,
} from "@/components/icons";
import { LightAmbientBackdrop } from "@/components/light-ambient-backdrop";
import { MotionCard } from "@/components/motion-card";
import { PrivacyPromise } from "@/components/privacy-promise";
import { ProfilePanel } from "@/components/profile-panel";
import { Reveal } from "@/components/reveal";
import { ScrollShowcase } from "@/components/scroll-showcase";
import { SectionLabel } from "@/components/section-label";
import { ServerStatus } from "@/components/server-status";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { TechnicalBackground } from "@/components/technical-background";
import { WordReveal } from "@/components/word-reveal";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const SPECS = [
  { label: "Format", value: "Video · JPG · PNG · WebP · HEIC" },
  { label: "Durasi", value: "90 dtk/bagian · Maks. 180 dtk" },
  { label: "Output", value: "MP4 · JPG · PNG" },
  { label: "Akses", value: "Tanpa daftar akun" },
];

const MODE_TAGS = ["Kecerahan", "Ketajaman", "Noise reduction"];

export default function HomePage() {
  return (
    <div id="top" className="relative min-h-screen bg-paper">
      <SiteHeader />

      <main>
        {/* ───────────────────────────── Hero ───────────────────────────── */}
        <section className="relative overflow-hidden bg-charcoal text-cream">
          <TechnicalBackground variant="hero" />

          <div className="container-wide relative z-10 pb-14 pt-16 sm:pt-20 lg:pb-20 lg:pt-24">
            <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
              <div className="lg:col-span-6">
                <Reveal immediate>
                  <p className="inline-flex items-center gap-3 font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-lime sm:text-[11px]">
                    <span
                      aria-hidden="true"
                      className="inline-block h-1.5 w-1.5 bg-lime"
                    />
                    AI Video &amp; Photo Enhancer / WhatsApp Status · TikTok
                  </p>
                </Reveal>

                <WordReveal
                  as="h1"
                  delay={0.1}
                  className="mt-6 text-balance font-display text-[clamp(2.5rem,6.4vw,5.375rem)] font-normal leading-[1.02] tracking-[-0.025em] text-cream"
                  lines={[
                    [{ text: "Video buram," }],
                    [
                      { text: "jadi " },
                      { text: "jernih.", className: "text-lime" },
                    ],
                  ]}
                />

                <Reveal immediate delay={0.16}>
                  <p className="mt-6 max-w-[47ch] text-base leading-[1.65] text-sand/80 sm:text-[17px]">
                    ClearClip meningkatkan kualitas video dan gambar dari
                    galeri HP-mu agar lebih jernih saat diunggah ke media
                    sosial seperti Status WhatsApp dan TikTok. Kirim file asli
                    lewat web, verifikasi dari WhatsApp, lalu hasilnya dikirim
                    Licita ke grup ClearClip khusus admin dan dihapus otomatis
                    dalam 5 menit. Jalur pribadi sedang disiapkan untuk
                    Premium; integrasi TikTok masih segera hadir.
                  </p>
                </Reveal>

                <Reveal immediate delay={0.24}>
                  <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <a
                      href="/upload"
                      className="group inline-flex h-12 items-center justify-center gap-2 rounded-btn bg-lime px-5 text-sm font-medium text-ink transition-colors duration-300 ease-standard hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime active:translate-y-px"
                    >
                      Unggah Video / Gambar
                      <ArrowRightIcon className="h-4 w-4 transition-transform duration-300 ease-standard group-hover:translate-x-0.5" />
                    </a>
                    <a
                      href="#cara-kerja"
                      className="group inline-flex h-12 items-center justify-center gap-2 rounded-btn border border-cream/25 px-5 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:border-lime hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime active:translate-y-px"
                    >
                      Lihat cara kerja
                      <ArrowRightIcon className="h-4 w-4 transition-transform duration-300 ease-standard group-hover:translate-x-0.5" />
                    </a>
                  </div>
                </Reveal>

                <Reveal immediate delay={0.32}>
                  <ServerStatus />
                </Reveal>
              </div>

              <div className="lg:col-span-6">
                <Reveal immediate delay={0.2} y={28}>
                  <div id="demo" className="mx-auto max-w-[560px] lg:max-w-none">
                    <CompareSlider />
                  </div>
                </Reveal>
              </div>
            </div>
          </div>

          <div className="relative z-10 border-t border-cream/10 bg-charcoal">
            <dl className="container-wide grid grid-cols-2 md:grid-cols-4">
              {SPECS.map((spec, index) => (
                <div
                  key={spec.label}
                  className={cn(
                    "py-5 md:py-6",
                    index % 2 === 0
                      ? "pr-4"
                      : "border-l border-cream/10 pl-5",
                    index >= 2 && "border-t border-cream/10 md:border-t-0",
                    index > 0 && "md:border-l md:border-cream/10 md:pl-6",
                    index === 0 && "md:pr-6",
                  )}
                >
                  <dt className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-sage/80">
                    {String(index + 1).padStart(2, "0")} / {spec.label}
                  </dt>
                  <dd className="mt-2.5 font-mono text-[11px] uppercase leading-none tracking-[0.06em] text-cream md:text-xs">
                    {spec.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ───────────────────────── Cara kerja ───────────────────────── */}
        <section
          id="cara-kerja"
          className="relative overflow-hidden bg-paper py-20 md:py-28 lg:py-32"
        >
          <LightAmbientBackdrop />
          <div className="container-wide relative z-10">
            <div className="max-w-[760px]">
              <Reveal>
                <SectionLabel index="01">Cara Kerja</SectionLabel>
              </Reveal>
              <WordReveal
                as="h2"
                className="mt-5 text-balance font-display text-[clamp(2.1rem,4.4vw,3.4rem)] font-normal leading-[1.06] tracking-[-0.02em] text-ink"
                lines={[
                  [
                    { text: "Dari galeri ke hasil yang " },
                    {
                      text: "lebih jernih.",
                      className: "whitespace-nowrap bg-lime px-1.5",
                    },
                  ],
                ]}
              />
              <Reveal delay={0.12}>
                <p className="mt-5 max-w-[58ch] text-base leading-[1.65] text-ink-soft">
                  Alurnya sengaja dibuat pendek. Tidak ada timeline, tidak ada
                  preset bertumpuk; hanya tiga langkah yang jelas.
                </p>
              </Reveal>
            </div>

            <div className="mt-12 grid gap-4 md:grid-cols-12 md:gap-5 lg:mt-16">
              {/* Step 01 */}
              <MotionCard
                className="group flex h-full flex-col rounded-card border border-rule bg-sand p-6 transition-[border-color,box-shadow] duration-300 ease-standard hover:border-ink hover:shadow-hover md:col-span-7 md:p-8"
                delay={0.05}
              >
                  <div className="flex items-start justify-between gap-4">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-btn bg-charcoal text-lime">
                      <UploadIcon className="h-5 w-5" />
                    </span>
                    <span className="pt-1 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-muted">
                      01 / Input lokal
                    </span>
                  </div>

                  <WordReveal
                    as="h3"
                    className="mt-8 font-display text-[clamp(1.7rem,2.6vw,2.15rem)] font-normal leading-[1.1] tracking-[-0.02em] text-ink"
                    lines={[[{ text: "Pilih video atau gambar." }]]}
                  />
                  <p className="mt-3 max-w-[42ch] text-[15px] leading-[1.65] text-ink-soft">
                    Ambil video MP4/MOV atau gambar JPG, PNG, WebP, atau HEIC
                    dari galeri HP.
                    Video sampai 90 detik diproses utuh; video 90–180 detik
                    dipecah menjadi dua bagian hanya setelah kamu setuju.
                  </p>

                  <div className="mt-auto pt-8" aria-hidden="true">
                    <div className="flex items-center justify-between gap-4 rounded-btn border border-dashed border-rule/70 bg-paper/70 px-4 py-3.5">
                      <span className="inline-flex min-w-0 items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-soft">
                        <FilmIcon className="h-4 w-4 shrink-0 text-ink" />
                        IMG_2041.MOV
                      </span>
                      <span className="hidden shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-muted sm:inline">
                        24 dtk · 34,8 MB
                      </span>
                    </div>
                  </div>
              </MotionCard>

              {/* Step 02 */}
              <MotionCard
                className="group relative flex h-full flex-col overflow-hidden rounded-card border border-rule bg-charcoal p-6 text-cream transition-[border-color,box-shadow] duration-300 ease-standard hover:border-lime hover:shadow-hover md:col-span-5 md:p-8"
                delay={0.1}
              >
                  <div className="flex items-start justify-between gap-4">
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-btn bg-lime text-ink">
                      <SlidersIcon className="h-5 w-5" />
                    </span>
                    <span className="pt-1 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-sage/80">
                      02 / Enhance otomatis
                    </span>
                  </div>

                  <WordReveal
                    as="h3"
                    className="mt-8 font-display text-[clamp(1.7rem,2.6vw,2.15rem)] font-normal leading-[1.1] tracking-[-0.02em] text-cream"
                    lines={[[{ text: "Biarkan AI bekerja." }]]}
                  />
                  <p className="mt-3 max-w-[38ch] text-[15px] leading-[1.65] text-cream/75">
                    Video low-res bisa memakai Real-ESRGAN 4×; sumber HD dan
                    gambar memakai restorasi ringan, kecerahan, ketajaman, dan
                    noise reduction otomatis tanpa perlu kamu atur.
                  </p>

                  <div
                    className="mt-auto flex items-end justify-between gap-4 pt-8"
                    aria-hidden="true"
                  >
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center">
                      <svg viewBox="0 0 96 96" className="h-24 w-24">
                        <circle
                          cx="48"
                          cy="48"
                          r="34"
                          fill="none"
                          stroke="var(--color-rule)"
                          strokeWidth="1"
                        />
                        <g
                          className="animate-spin [animation-duration:30s]"
                          style={{ transformOrigin: "48px 48px" }}
                        >
                          <circle
                            cx="48"
                            cy="48"
                            r="44"
                            fill="none"
                            stroke="var(--color-sage)"
                            strokeOpacity="0.45"
                            strokeWidth="1"
                            strokeDasharray="2 8"
                          />
                        </g>
                        <circle
                          cx="48"
                          cy="48"
                          r="16"
                          fill="none"
                          stroke="var(--color-lime)"
                          strokeOpacity="0.7"
                          strokeWidth="1"
                        />
                        <circle cx="48" cy="48" r="3" fill="var(--color-lime)" />
                        <path
                          d="M48 4v12M48 80v12M4 48h12M80 48h12"
                          stroke="var(--color-sage)"
                          strokeOpacity="0.5"
                          strokeWidth="1"
                        />
                      </svg>
                    </div>

                    <ul className="space-y-2 text-right font-mono text-[10px] uppercase leading-none tracking-[0.14em] text-sage/80">
                      <li>
                        Brightness <span className="text-lime">/ auto</span>
                      </li>
                      <li>
                        Sharpness <span className="text-lime">/ auto</span>
                      </li>
                      <li>
                        Noise <span className="text-lime">/ auto</span>
                      </li>
                    </ul>
                  </div>
              </MotionCard>

              {/* Step 03 */}
              <MotionCard
                className="group grid gap-8 rounded-card border border-rule bg-sand p-6 transition-[border-color,box-shadow] duration-300 ease-standard hover:border-ink hover:shadow-hover md:col-span-12 md:grid-cols-12 md:items-center md:gap-10 md:p-8"
                delay={0.15}
              >
                  <div className="md:col-span-7">
                    <div className="flex items-start justify-between gap-4">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-btn bg-charcoal text-lime">
                        <CompareIcon className="h-5 w-5" />
                      </span>
                      <span className="pt-1 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-muted">
                        03 / Review &amp; simpan
                      </span>
                    </div>

                    <WordReveal
                      as="h3"
                      className="mt-7 font-display text-[clamp(1.7rem,2.6vw,2.15rem)] font-normal leading-[1.1] tracking-[-0.02em] text-ink"
                      lines={[[{ text: "Bandingkan, lalu simpan." }]]}
                    />
                    <p className="mt-3 max-w-[52ch] text-[15px] leading-[1.65] text-ink-soft">
                      Di mode gratis, Licita mengirim hasil ke grup ClearClip
                      lewat Hermes. Nama pengunggah ditandai dengan mention,
                      dan pesan di grup dihapus otomatis dalam 5 menit. Untuk
                      video dua bagian, tiap bagian dikirim berurutan.
                    </p>
                    <a
                      href="#demo"
                      className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink underline decoration-rule/70 underline-offset-4 transition-colors duration-300 ease-standard hover:decoration-orange focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
                    >
                      Coba perbandingannya
                      <ArrowUpRightIcon className="h-4 w-4" />
                    </a>
                  </div>

                  <div className="md:col-span-5" aria-hidden="true">
                    <div className="grid grid-cols-2 gap-3">
                      <figure>
                        <div className="relative aspect-[4/3] overflow-hidden rounded-card border border-rule bg-void">
                          <div
                            className="absolute inset-0 scale-[1.04]"
                            style={{
                              filter:
                                "blur(1.5px) saturate(0.75) contrast(0.86) brightness(0.93)",
                            }}
                          >
                            <FootageArtwork />
                          </div>
                        </div>
                        <figcaption className="mt-2 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-muted">
                          Asli
                        </figcaption>
                      </figure>
                      <figure>
                        <div className="relative aspect-[4/3] overflow-hidden rounded-card border border-rule bg-void">
                          <FootageArtwork />
                        </div>
                        <figcaption className="mt-2 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-ink">
                          Hasil
                        </figcaption>
                      </figure>
                    </div>
                  </div>
              </MotionCard>
            </div>
          </div>
        </section>

        {/* ───────────────────────── Mode standar ───────────────────────── */}
        <section
          id="mode"
          className="relative overflow-hidden border-y border-rule/40 bg-sand py-20 md:py-28 lg:py-32"
        >
          <LightAmbientBackdrop />
          <div className="container-wide relative z-10 grid gap-12 lg:grid-cols-12 lg:items-center lg:gap-16">
            <div className="lg:col-span-5">
              <Reveal>
                <SectionLabel index="02">Mode Standar</SectionLabel>
              </Reveal>
              <WordReveal
                as="h2"
                className="mt-5 font-display text-[clamp(2.1rem,4.2vw,3.25rem)] font-normal leading-[1.06] tracking-[-0.02em] text-ink"
                lines={[
                  [{ text: "Satu mode." }],
                  [{ text: "Tiga penyesuaian." }],
                ]}
              />
              <Reveal delay={0.12}>
                <p className="mt-5 max-w-[46ch] text-base leading-[1.65] text-ink-soft">
                  Tidak ada preset bertumpuk atau slider manual. Setiap video
                  melewati profil yang sama supaya hasilnya konsisten dan tidak
                  berlebihan.
                </p>
              </Reveal>
              <Reveal delay={0.18}>
                <ul
                  aria-label="Penyesuaian otomatis"
                  className="mt-8 flex flex-wrap gap-2"
                >
                  {MODE_TAGS.map((tag) => (
                    <li
                      key={tag}
                      className="inline-flex h-7 items-center rounded-pill border border-rule px-3 font-mono text-[10px] uppercase leading-none tracking-[0.12em] text-ink-soft"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>

            <Reveal className="lg:col-span-6 lg:col-start-7" delay={0.1}>
              <ProfilePanel />
            </Reveal>
          </div>
        </section>

        <ScrollShowcase />

        {/* ───────────────────────── TikTok coming soon ───────────────────────── */}
        <section
          id="tiktok"
          className="border-b border-rule/40 bg-paper py-8 md:py-12"
        >
          <div className="container-wide">
            <MotionCard
              as="div"
              lift={4}
              className="flex flex-col gap-6 rounded-card border border-rule bg-sand p-6 sm:p-8 md:flex-row md:items-center md:justify-between"
            >
                <div className="max-w-[62ch]">
                  <p className="inline-flex items-center gap-3 font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-ink-soft">
                    <span
                      aria-hidden="true"
                      className="inline-flex h-5 items-center rounded-pill border border-rule bg-paper px-2 text-[9px] text-ink-soft"
                    >
                      Segera hadir
                    </span>
                    TikTok / Sistem terpisah
                  </p>
                  <WordReveal
                    as="h2"
                    className="mt-4 font-display text-[clamp(1.7rem,3vw,2.4rem)] font-normal leading-[1.08] tracking-[-0.02em] text-ink"
                    lines={[[{ text: "Integrasi TikTok belum aktif." }]]}
                  />
                  <p className="mt-3 text-[15px] leading-[1.65] text-ink-soft">
                    Kebutuhan dan alur TikTok berbeda dari Status WhatsApp, jadi
                    integrasinya sedang kami siapkan sebagai sistem tersendiri.
                    Sementara ini video dan gambar diproses untuk Status
                    WhatsApp; file HD hasil ClearClip tetap bisa kamu unggah
                    manual ke TikTok.
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className="inline-flex h-11 shrink-0 items-center justify-center rounded-pill border border-rule bg-paper px-5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"
                >
                  Coming soon
                </span>
            </MotionCard>
          </div>
        </section>

        <PrivacyPromise />

        {/* ───────────────────────── Final CTA ───────────────────────── */}
        <section className="relative overflow-hidden bg-charcoal py-16 text-cream md:py-24 lg:py-28">
          <TechnicalBackground variant="cta" />

          <div className="container-wide relative z-10">
            <Reveal>
              <div className="relative overflow-hidden rounded-card bg-lime p-7 text-ink sm:p-10 md:p-14">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-28 -top-28 h-[360px] w-[360px] text-ink/10 md:-right-12 md:top-1/2 md:h-[420px] md:w-[420px] md:-translate-y-1/2"
                >
                  <svg viewBox="0 0 400 400" fill="none" className="h-full w-full">
                    <circle
                      cx="200"
                      cy="200"
                      r="150"
                      stroke="currentColor"
                      strokeWidth="1"
                    />
                    <circle
                      cx="200"
                      cy="200"
                      r="110"
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeDasharray="2 10"
                    />
                    <circle
                      cx="200"
                      cy="200"
                      r="58"
                      stroke="currentColor"
                      strokeWidth="1"
                    />
                    <path
                      d="M200 20v70M200 310v70M20 200h70M310 200h70"
                      stroke="currentColor"
                      strokeWidth="1"
                    />
                  </svg>
                </div>

                <div className="relative grid gap-8 md:grid-cols-12 md:items-end md:gap-10">
                  <div className="md:col-span-8">
                    <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-ink/70">
                      05 / Mulai
                    </p>
                    <WordReveal
                      as="h2"
                      className="mt-5 max-w-[15ch] font-display text-[clamp(2.2rem,5vw,4rem)] font-normal leading-[1.03] tracking-[-0.025em] text-ink"
                      lines={[
                        [{ text: "Media lama layak terlihat jernih lagi." }],
                      ]}
                    />
                    <p className="mt-5 max-w-[50ch] text-[15px] leading-[1.65] text-ink-soft">
                      Pakai video atau gambar yang sudah ada di galerimu.
                      ClearClip merapikan detail yang hilang karena kompresi
                      agar unggahanmu di Status WhatsApp maupun TikTok terlihat
                      lebih jernih.
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-3 md:col-span-4 md:items-end md:text-right">
                    <a
                      href="/upload"
                      className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn bg-charcoal px-5 text-sm font-medium text-cream transition-colors duration-300 ease-standard hover:bg-void focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink active:translate-y-px sm:w-auto"
                    >
                      Unggah Video / Gambar
                      <ArrowRightIcon className="h-4 w-4 transition-transform duration-300 ease-standard group-hover:translate-x-0.5" />
                    </a>
                    <span className="font-mono text-[10px] uppercase leading-relaxed tracking-[0.14em] text-ink/70">
                      Tanpa akun · Video maks. 180 dtk (2 bagian) · Gambar
                    </span>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
