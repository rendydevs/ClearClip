import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon } from "@/components/icons";
import { SiteFooter } from "@/components/site-footer";
import { UploadForm } from "@/components/upload-form";

export const metadata: Metadata = {
  title: "Unggah Video — ClearClip",
  description:
    "Unggah video dari perangkatmu, masukkan nomor WhatsApp, lalu terima video yang lebih jernih lewat WhatsApp.",
};

const STEPS = [
  {
    title: "Pilih file asli",
    body: "Ambil video dari galeri perangkat. File dikirim langsung ke server ClearClip tanpa dikompresi WhatsApp.",
  },
  {
    title: "Server memproses",
    body: "Video divalidasi, dibersihkan dari artefak kompresi, di-upscale ke 1080×1920, lalu di-encode ulang sebagai master HD.",
  },
  {
    title: "Terima di WhatsApp",
    body: "Master HD dikirim sebagai dokumen dan video preview dikirim di chat yang sama dari nomor WhatsApp server.",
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
            <Link
              href="/admin"
              className="inline-flex min-h-11 items-center font-mono text-[11px] uppercase tracking-[0.12em] text-sage/80 transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
            >
              Admin
            </Link>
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
                Unggah Video / Kirim ke WhatsApp
              </p>
              <h1 className="mt-6 max-w-[15ch] text-balance font-display text-[clamp(2.4rem,5.5vw,4.5rem)] font-normal leading-[1.03] tracking-[-0.025em] text-cream">
                Video buram, jadi{" "}
                <span className="text-lime">jernih.</span>
              </h1>
              <p className="mt-5 max-w-[52ch] text-base leading-[1.65] text-sand/80">
                Pilih video dari perangkatmu, masukkan nomor WhatsApp tujuan,
                lalu biarkan server ClearClip memproses dan mengirim hasilnya
                lewat WhatsApp.
              </p>
            </div>

            <div className="lg:col-span-5">
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-rule bg-rule">
                {[
                  ["Format", "MP4 · MOV · 3GP"],
                  ["Durasi", "Maks. 60 detik"],
                  ["Ukuran", "Maks. 100 MB"],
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
                    "Master HD 1080×1920 dikirim sebagai dokumen — file utuh, tanpa kompresi ulang chat.",
                    "Video preview ≤ ±15 MB dikirim untuk ditonton atau di-forward ke Status.",
                    "Sumber low-res ≤30 detik memakai AI super-resolution Real-ESRGAN; sumber HD memakai restorasi ringan + sharpening adaptif.",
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
                  WhatsApp tidak mendukung HD native untuk Status serta tetap
                  mengompres video yang diunggah ke Status. Gunakan file HD
                  dari dokumen untuk hasil terbaik.
                </p>
              </div>

              <p className="text-xs leading-relaxed text-muted">
                Dengan mengunggah, kamu setuju video diproses di server
                ClearClip. Admin dapat menghapus riwayat dan file untuk menjaga
                penyimpanan.
              </p>
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-ink underline decoration-rule underline-offset-4 transition-colors duration-300 ease-standard hover:decoration-orange"
              >
                Buka panel admin
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </aside>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
