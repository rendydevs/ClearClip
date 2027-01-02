import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ArrowLeftIcon, CheckIcon } from "@/components/icons";
import { SiteFooter } from "@/components/site-footer";
import { ThemeToggle } from "@/components/theme-toggle";
import { UploadForm } from "@/components/upload-form";
import { WordReveal } from "@/components/word-reveal";

export const metadata: Metadata = {
  title: "Unggah Video atau Gambar — ClearClip",
  description:
    "Tingkatkan kualitas video dan gambar untuk unggahan di Status WhatsApp dan TikTok. Format JPG, PNG, WebP, dan HEIC didukung. Verifikasi nomor lewat WhatsApp sebelum mengirim, lalu terima hasil HD.",
  alternates: { canonical: "/upload" },
};

const STEPS = [
  {
    title: "Pilih file dan verifikasi nomor",
    body: "Ambil file asli dari galeri, masukkan nomor WhatsApp tujuan, lalu minta kode. Bot ClearClip mengirim kode 6 digit ke WhatsApp; masukkan kode itu di halaman ini. Kode berlaku 3 menit dan verifikasi nomor + koneksi berlaku 10 menit untuk maksimal 4 unggahan.",
  },
  {
    title: "Server memproses",
    body: "Video divalidasi, dibersihkan dari artefak kompresi, lalu di-encode ulang sebagai master 1080×1920. Gambar dirapikan dan di-resize ke sisi terpanjang 1080–1920 piksel.",
  },
  {
    title: "Terima di WhatsApp",
    body: "Master HD dikirim sebagai dokumen, lalu preview di chat yang sama dari nomor WhatsApp server. Video di atas 90 detik dikirim dalam dua bagian berurutan.",
  },
  {
    title: "File langsung dihapus",
    body: "Setelah hasil terkirim—atau jika proses gagal—file asli, master HD, dan preview dihapus otomatis dari server. Panel hanya menampilkan statistik penggunaan.",
  },
];

export default function UploadPage() {
  return (
    <div className="min-h-screen bg-paper">
      <header className="border-b border-cream/10 bg-charcoal text-cream">
        <div className="container-wide flex h-[72px] items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="ClearClip — beranda"
            className="rounded-btn focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
          >
            <Logo />
          </Link>
          <nav
            aria-label="Navigasi halaman unggah"
            className="flex items-center gap-2 sm:gap-4"
          >
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-sand transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Beranda
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main>
        <section className="border-b border-rule/40 bg-charcoal text-cream">
          <div className="container-wide grid gap-10 pb-14 pt-12 lg:grid-cols-12 lg:items-end lg:gap-12 lg:pb-16 lg:pt-16">
            <div className="lg:col-span-7">
              <p className="inline-flex items-center gap-3 font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-lime sm:text-[11px]">
                <span
                  aria-hidden="true"
                  className="inline-block h-1.5 w-1.5 bg-lime"
                />
                 Unggah Video &amp; Gambar / Kirim ke WhatsApp
              </p>
              <WordReveal
                as="h1"
                delay={0.08}
                className="mt-6 max-w-[15ch] text-balance font-display text-[clamp(2.4rem,5.5vw,4.5rem)] font-normal leading-[1.03] tracking-[-0.025em] text-cream"
                lines={[
                  [
                    { text: "Media buram, jadi " },
                    { text: "jernih.", className: "text-lime" },
                  ],
                ]}
              />
              <p className="mt-5 max-w-[52ch] text-base leading-[1.65] text-sand/80">
                 Pilih video atau gambar dari perangkatmu, masukkan nomor
                  WhatsApp tujuan, lalu masukkan kode 6 digit yang dikirim bot
                  ClearClip ke WhatsApp. Biarkan server memproses dan mengirim
                  hasilnya.
                  Video yang lebih dari 90 detik dipecah menjadi dua bagian
                  setelah kamu setuju.
              </p>
            </div>

            <div className="lg:col-span-5">
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-rule bg-rule">
                {[
                   ["Format", "Video & gambar"],
                   ["Durasi", "90 dtk/bagian"],
                   ["Ukuran", "100 MB video · 25 MB gambar"],
                   ["Pengiriman", "WhatsApp server"],
                ].map(([label, value], index) => (
                  <div
                    key={label}
                    className="bg-charcoal px-4 py-4 md:px-5"
                  >
                    <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-sage/80">
                      {String(index + 1).padStart(2, "0")} / {label}
                    </dt>
                    <dd className="mt-2 font-mono text-[11px] uppercase tracking-[0.05em] text-cream">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        <section className="bg-paper py-14 md:py-20">
          <div className="container-wide grid gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <UploadForm />
            </div>

            <aside className="space-y-5 lg:col-span-5">
              <div className="rounded-card border border-rule bg-sand p-6 md:p-7">
                <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-ink-soft">
                  Cara kerjanya
                </p>
                <ol className="mt-5 space-y-5">
                  {STEPS.map((step, index) => (
                    <li key={step.title} className="flex gap-4">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-btn bg-charcoal font-mono text-[10px] text-lime">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <div>
                        <h2 className="text-sm font-semibold text-ink">
                          {step.title}
                        </h2>
                        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                          {step.body}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="rounded-card border border-rule bg-charcoal p-6 text-cream md:p-7">
                <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-sage/80">
                  Kualitas &amp; pengiriman
                </p>
                <ul className="mt-5 space-y-3.5">
                  {[
                    "Master HD 1080×1920 dikirim sebagai dokumen — file utuh, tanpa kompresi ulang chat. Gambar dikirim sebagai JPG/PNG kualitas tinggi plus preview.",
                    "Video preview ≤ ±15 MB dikirim untuk ditonton atau di-forward ke Status. Video di atas 90 detik dibagi dua bagian setelah kamu menyetujui.",
                    "Video sumber low-res ≤30 detik memakai AI super-resolution Real-ESRGAN; sumber HD memakai restorasi ringan + sharpening adaptif. Gambar dipertajam ringan tanpa mengubah rasio.",
                  ].map((item) => (
                    <li key={item} className="flex gap-3">
                      <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-lime" />
                      <span className="text-[13px] leading-relaxed text-cream/80">
                        {item}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-5 border-t border-rule/60 pt-4 text-xs leading-relaxed text-sage/75">
                   WhatsApp membatasi satu Status maksimal 90 detik dan tetap
                   mengompres video yang diunggah. Gunakan file HD dari dokumen
                   untuk hasil terbaik.
                </p>
              </div>

              <div className="rounded-card border border-rule bg-paper p-5">
                <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-ink-soft">
                  TikTok / Segera hadir
                </p>
                <p className="mt-3 text-sm font-semibold text-ink">
                  Video TikTok belum diproses di sini.
                </p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-soft">
                  Alur dan syarat TikTok berbeda dari Status WhatsApp, jadi
                  fiturnya sedang disiapkan terpisah. Untuk sekarang, halaman
                  ini khusus video dan gambar untuk Status WhatsApp.
                </p>
              </div>
              <p className="text-xs leading-relaxed text-muted">
                Dengan mengunggah, kamu setuju file diproses di server
                ClearClip. File dihapus otomatis setelah terkirim atau gagal
                diproses; panel hanya menampilkan statistik penggunaan.
              </p>
            </aside>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
