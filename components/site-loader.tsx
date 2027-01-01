"use client";

import { useEffect, useState } from "react";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useTransform,
} from "motion/react";
import { useLenis } from "lenis/react";
import { Logo } from "@/components/brand/logo";

/** 2.6 s visible + 0.45 s fade ≈ three seconds total. */
const LOADER_MS = 2600;
const GRID =
  "linear-gradient(to right, var(--color-rule) 1px, transparent 1px), linear-gradient(to bottom, var(--color-rule) 1px, transparent 1px)";

/**
 * Full-screen first-visit loader. It covers the page for three seconds,
 * animates a progress bar with Motion, then fades away. Scrolling is paused
 * while the loader is visible; a noscript fallback in the layout hides it.
 */
export function SiteLoader() {
  const [visible, setVisible] = useState(true);
  const [percent, setPercent] = useState(0);
  const progress = useMotionValue(0);
  const scaleX = useTransform(progress, [0, 100], [0, 1]);
  const lenis = useLenis();

  useEffect(() => {
    let lastPercent = -1;
    const controls = animate(progress, 100, {
      duration: LOADER_MS / 1000,
      ease: [0.22, 0.8, 0.2, 1],
      onUpdate: (value) => {
        const next = Math.round(value);
        if (next !== lastPercent) {
          lastPercent = next;
          setPercent(next);
        }
      },
    });
    const timer = window.setTimeout(() => setVisible(false), LOADER_MS);
    return () => {
      controls.stop();
      window.clearTimeout(timer);
    };
  }, [progress]);

  useEffect(() => {
    if (!visible) return;
    const previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    lenis?.stop();
    return () => {
      document.documentElement.style.overflow = previousOverflow;
      lenis?.start();
    };
  }, [visible, lenis]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          data-site-loader
          role="status"
          aria-live="polite"
          aria-label="Memuat ClearClip"
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-void text-cream"
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: { duration: 0.45, ease: [0.4, 0, 0.2, 1] },
          }}
        >
          <motion.div
            aria-hidden="true"
            className="absolute -inset-24 opacity-[0.22]"
            style={{ backgroundImage: GRID, backgroundSize: "64px 64px" }}
            animate={{ x: [0, 64], y: [0, 64] }}
            transition={{ duration: 18, ease: "linear", repeat: Infinity }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(60% 55% at 50% 45%, color-mix(in srgb, var(--color-lime) 9%, transparent), transparent 70%)",
            }}
          />

          <motion.div
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 -ml-[210px] -mt-[210px] h-[420px] w-[420px] rounded-pill border border-dashed border-lime/15"
            animate={{ rotate: 360, scale: [1, 1.04, 1] }}
            transition={{
              rotate: { duration: 40, repeat: Infinity, ease: "linear" },
              scale: { duration: 8, repeat: Infinity, ease: "easeInOut" },
            }}
          />
          <motion.div
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 -ml-[130px] -mt-[130px] h-[260px] w-[260px] rounded-pill border border-sage/15"
            animate={{ rotate: -360 }}
            transition={{ duration: 32, repeat: Infinity, ease: "linear" }}
          />
          <motion.div
            aria-hidden="true"
            className="absolute left-[9%] top-[17%] hidden h-24 w-36 rounded-card border border-sage/20 sm:block"
            animate={{ y: [0, 22, -8, 0], rotate: [-6, 4, -2, -6] }}
            transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            aria-hidden="true"
            className="absolute right-[8%] top-[24%] hidden h-16 w-16 rounded-pill border border-lime/20 md:block"
            animate={{ y: [0, -18, 8, 0], x: [0, 12, -6, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            aria-hidden="true"
            className="absolute bottom-[18%] left-[14%] hidden h-2 w-2 rotate-45 bg-lime/70 md:block"
            animate={{ y: [0, -18, 0], opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            aria-hidden="true"
            className="absolute bottom-[24%] right-[16%] hidden h-1.5 w-1.5 bg-sage/70 md:block"
            animate={{ y: [0, 14, 0], x: [0, -10, 0], opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
          />

          <div className="relative z-10 flex w-full max-w-[600px] flex-col items-center px-6 text-center">
            <motion.div
              animate={{ y: [0, -7, 0] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
            >
              <Logo wordmarkClassName="text-[1.45rem]" />
            </motion.div>
            <motion.p
              className="mt-8 font-mono text-[10px] uppercase leading-none tracking-[0.2em] text-lime"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.15 }}
            >
              Menyiapkan ruang kerja
            </motion.p>
            <motion.h2
              className="mt-4 text-balance font-display text-[clamp(2rem,5vw,3.3rem)] font-normal leading-[1.05] tracking-[-0.025em] text-cream"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.25 }}
            >
              Momen tajam, siap diunggah.
            </motion.h2>

            <div className="mt-10 w-full max-w-[360px]">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-sand/65">
                <span>Menyiapkan</span>
                <span className="text-cream">{percent}%</span>
              </div>
              <div className="mt-3 h-[2px] overflow-hidden rounded-pill bg-cream/10">
                <motion.div
                  className="h-full origin-left rounded-pill bg-lime"
                  style={{ scaleX }}
                />
              </div>
              <div className="mt-3 flex justify-between font-mono text-[9px] uppercase leading-none tracking-[0.12em] text-sage/60">
                <span>Status WhatsApp</span>
                <span>TikTok · segera</span>
              </div>
            </div>
          </div>

          <motion.div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px bg-lime/35"
            animate={{ y: ["0vh", "100vh"] }}
            transition={{ duration: 3, ease: "easeInOut", repeat: Infinity }}
          />
          <div
            aria-hidden="true"
            className="grain-overlay absolute inset-0 opacity-[0.05] mix-blend-soft-light"
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
