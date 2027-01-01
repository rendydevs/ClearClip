"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";

const ROWS = [
  {
    code: "BRIGHTNESS",
    title: "Kecerahan",
    description: "Cahaya diseimbangkan otomatis, tanpa slider manual.",
    level: 0.68,
  },
  {
    code: "SHARPNESS",
    title: "Ketajaman",
    description: "Detail dipertajam secukupnya, bukan dilebih-lebihkan.",
    level: 0.86,
  },
  {
    code: "NOISE",
    title: "Pengurangan noise",
    description: "Bintik dan blok akibat kompresi ditekan.",
    level: 0.74,
  },
];

function AnimatedPercent({ value, delay }: { value: number; delay: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduceMotion = useReducedMotion();
  const target = Math.round(value * 100);
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView) return;
    if (reduceMotion) {
      setDisplay(target);
      return;
    }
    const controls = animate(0, target, {
      duration: 1.15,
      delay,
      ease: [0.16, 0.9, 0.2, 1],
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [inView, reduceMotion, target, delay]);

  return (
    <span ref={ref} aria-label={`${target}%`}>
      {display}%
    </span>
  );
}

export function ProfilePanel() {
  return (
    <div className="relative overflow-hidden rounded-card border border-rule bg-graphite p-6 text-cream md:p-8">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-4 h-3 w-3 border-l border-t border-rule"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-4 right-4 h-3 w-3 border-b border-r border-rule"
      />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule/60 pb-5">
        <span className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-sage/80">
          Enhance profile / Standard
        </span>
        <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-lime">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-pill bg-lime" />
          Otomatis
        </span>
      </div>

      <div className="divide-y divide-rule/50">
        {ROWS.map((row, index) => (
          <div key={row.code} className="py-5">
            <div className="flex items-center justify-between gap-4">
              <span className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-sage/80">
                {row.code}_
              </span>
              <span className="inline-flex h-5 items-center rounded-pill border border-rule px-2 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-cream/85">
                Auto
              </span>
            </div>
            <p className="mt-2.5 text-[15px] leading-snug text-cream">
              {row.title}
            </p>
            <p className="mt-1 max-w-[42ch] text-[13px] leading-relaxed text-cream/70">
              {row.description}
            </p>
            <div className="mt-4">
              <div className="h-1.5 overflow-hidden rounded-pill bg-cream/10">
                <m.div
                  className="h-full origin-left rounded-pill bg-lime"
                  initial={{ scaleX: 0 }}
                  whileInView={{ scaleX: row.level }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{
                    duration: 0.9,
                    delay: 0.1 + index * 0.12,
                    ease: [0.16, 0.9, 0.2, 1],
                  }}
                />
              </div>
              <div className="mt-2 flex justify-between font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-sage/75">
                <span>0</span>
                <span className="text-cream">
                  <AnimatedPercent value={row.level} delay={0.2 + index * 0.12} />
                </span>
                <span>100</span>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule/60 pt-4 font-mono text-[10px] uppercase leading-none tracking-[0.14em] text-sage/80">
        <span>Satu profil / semua video</span>
        <span>Ilustrasi</span>
      </div>
    </div>
  );
}
