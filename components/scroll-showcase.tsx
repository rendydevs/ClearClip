import Image from "next/image";
import { Reveal } from "@/components/reveal";
import { SectionLabel } from "@/components/section-label";
import { ContainerScroll } from "@/components/ui/container-scroll-animation";
import { WordReveal } from "@/components/word-reveal";

/**
 * Landing showcase for the scroll-linked frame. The stock photograph is
 * illustrative ("Ilustrasi") and is stored locally in /public/images.
 */
export function ScrollShowcase() {
  return (
    <section
      id="hasil"
      className="relative overflow-hidden border-b border-cream/10 bg-charcoal text-cream"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
      >
        <div className="absolute left-1/2 top-[56%] h-[36rem] w-[64rem] -translate-x-1/2 -translate-y-1/2 rounded-pill bg-lime/10 blur-[160px]" />
      </div>

      <div className="relative z-10">
        <ContainerScroll
          titleComponent={
            <div className="mx-auto max-w-4xl px-2">
              <div className="flex justify-center">
                <SectionLabel index="03" tone="dark">
                  Di layar kecil
                </SectionLabel>
              </div>
              <WordReveal
                as="h2"
                className="mt-6 text-balance font-display text-[clamp(2.2rem,5vw,4.35rem)] font-normal leading-[1.04] tracking-[-0.025em] text-cream"
                lines={[
                  [{ text: "Galeri HP-mu," }],
                  [
                    { text: "siap untuk " },
                    { text: "layar kecil.", className: "text-lime" },
                  ],
                ]}
              />
              <Reveal delay={0.1}>
                <p className="mx-auto mt-5 max-w-[54ch] text-sm leading-relaxed text-sand/75 sm:text-base">
                  Bukan filter baru. Detail yang hilang karena kompresi
                  dirapikan sebelum file dikirim Licita ke grup ClearClip,
                  supaya unggahan tetap terlihat seperti niatmu.
                </p>
              </Reveal>
            </div>
          }
        >
          <figure className="relative h-full w-full overflow-hidden bg-void">
            <Image
              src="/images/clearclip-scroll-showcase.jpg"
              alt="Ponsel di tripod merekam lanskap pegunungan saat matahari terbenam"
              fill
              sizes="(max-width: 768px) 100vw, 1024px"
              quality={85}
              draggable={false}
              className="object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-void/60 via-void/0 to-void/85"
            />

            <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-4 md:p-6">
              <span className="inline-flex h-7 items-center rounded-pill border border-cream/15 bg-void/55 px-3 font-mono text-[9px] uppercase tracking-[0.16em] text-cream backdrop-blur-md">
                Frame 01 / Sumber
              </span>
              <span className="inline-flex h-7 items-center rounded-pill bg-lime px-3 font-mono text-[9px] uppercase tracking-[0.14em] text-ink">
                Ilustrasi
              </span>
            </div>

            <figcaption className="absolute inset-x-0 bottom-0 hidden items-end justify-between gap-6 p-6 md:flex md:p-8">
              <div className="max-w-[20rem] rounded-card border border-cream/15 bg-void/70 p-4 backdrop-blur-md">
                <p className="font-mono text-[9px] uppercase leading-none tracking-[0.18em] text-lime">
                  ClearClip / Detail
                </p>
                <p className="mt-2 text-sm leading-snug text-cream/85">
                  Cahaya, tepi, dan tekstur dirapikan sebelum masuk ke chat.
                </p>
              </div>
              <span className="inline-flex h-8 items-center rounded-pill border border-cream/20 bg-void/40 px-3 font-mono text-[9px] uppercase tracking-[0.16em] text-sand/80 backdrop-blur-md">
                1080 × 1920
              </span>
            </figcaption>
          </figure>
        </ContainerScroll>
      </div>
    </section>
  );
}
