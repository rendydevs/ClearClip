import { ShieldCheckIcon } from "@/components/icons";
import { Reveal } from "@/components/reveal";
import { SectionLabel } from "@/components/section-label";
import { WordReveal } from "@/components/word-reveal";

const PRIVACY_POINTS = [
  {
    title: "Hapus otomatis",
    body: "File asli, master, dan preview dihapus dari server setelah pengiriman selesai—atau jika proses gagal. Pesan hasil di grup ClearClip dihapus 5 menit kemudian.",
  },
  {
    title: "Grup khusus admin",
    body: "Hanya Hermes dan admin yang bisa mempublikasikan hasil. Nama pengunggah ditandai; anggota grup dapat saling melihat nomor, jadi hindari media sensitif.",
  },
  {
    title: "Statistik tanpa identitas",
    body: "Yang tersisa hanya catatan teknis anonim: status, jenis media, durasi, dan ukuran untuk kuota serta laporan penggunaan.",
  },
];

export function PrivacyPromise() {
  return (
    <section
      id="privasi"
      aria-labelledby="privacy-heading"
      className="relative overflow-hidden border-y border-rule/40 bg-sand py-20 text-ink md:py-28 lg:py-32"
    >
      <div className="container-wide relative z-10">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="lg:col-span-6">
            <Reveal>
              <SectionLabel index="04">Privasi</SectionLabel>
            </Reveal>
            <WordReveal
              as="h2"
              id="privacy-heading"
              className="mt-5 max-w-[17ch] font-display text-[clamp(2.1rem,4.2vw,3.25rem)] font-normal leading-[1.06] tracking-[-0.02em] text-ink"
              lines={[
                [{ text: "Selesai terkirim," }],
                [
                  { text: "langsung " },
                  {
                    text: "terhapus.",
                    className: "whitespace-nowrap bg-lime px-1.5",
                  },
                ],
              ]}
            />
            <Reveal delay={0.12}>
              <p className="mt-5 max-w-[52ch] text-base leading-[1.65] text-ink-soft">
                File yang kamu kirim hanya disimpan selama diperlukan untuk
                diproses dan dikirim ke grup ClearClip. Begitu selesai, file
                asli, master, dan preview dihapus otomatis dari server; pesan
                di grup dihapus dalam 5 menit. Grup bersifat khusus admin,
                tetapi anggotanya dapat saling melihat nomor.
              </p>
            </Reveal>
            <Reveal delay={0.18}>
              <p className="mt-4 flex items-start gap-2.5 font-mono text-[10px] uppercase leading-relaxed tracking-[0.12em] text-ink-soft">
                <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
                Privasi adalah bagian dari cara ClearClip bekerja.
              </p>
            </Reveal>
          </div>

          <div className="lg:col-span-6">
            <Reveal delay={0.08}>
              <div className="relative overflow-hidden rounded-card border border-cream/15 bg-charcoal p-6 text-cream md:p-8">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-pill bg-lime/10 blur-3xl"
                />
                <div className="relative">
                  <div className="flex items-center justify-between gap-4">
                    <p className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-lime">
                      Privasi / ClearClip
                    </p>
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-pill border border-lime/30 bg-lime/10 text-lime">
                      <ShieldCheckIcon className="h-5 w-5" />
                    </span>
                  </div>
                  <h3 className="mt-6 max-w-[19ch] font-display text-[clamp(1.75rem,3vw,2.35rem)] font-normal leading-[1.1] tracking-[-0.02em] text-cream">
                    Ditandai, lalu dihapus.
                  </h3>
                  <ul className="mt-7">
                    {PRIVACY_POINTS.map((point, index) => (
                      <li
                        key={point.title}
                        className="grid gap-3 border-t border-cream/10 py-4 first:border-t-0 first:pt-0 sm:grid-cols-[2.5rem_minmax(0,1fr)] sm:gap-4"
                      >
                        <span className="font-mono text-[10px] leading-none tracking-[0.14em] text-lime">
                          0{index + 1}
                        </span>
                        <div>
                          <p className="text-sm font-semibold text-cream">
                            {point.title}
                          </p>
                          <p className="mt-1.5 text-[13px] leading-relaxed text-cream/65">
                            {point.body}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </div>
    </section>
  );
}
