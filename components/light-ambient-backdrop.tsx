"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/cn";

const GRID =
  "linear-gradient(to right, var(--color-rule) 1px, transparent 1px), linear-gradient(to bottom, var(--color-rule) 1px, transparent 1px)";

const FLOATING_CARDS = [
  {
    className: "left-[5%] top-[14%] hidden h-14 w-20 md:block",
    x: [0, 14, -6, 0],
    y: [0, -16, 8, 0],
    rotate: [-6, 4, -2, -6],
    duration: 17,
  },
  {
    className: "right-[6%] top-[22%] hidden h-10 w-14 lg:block",
    x: [0, -10, 8, 0],
    y: [0, 12, -8, 0],
    rotate: [5, -5, 2, 5],
    duration: 19,
  },
  {
    className: "bottom-[12%] right-[18%] hidden h-12 w-16 md:block",
    x: [0, 10, -8, 0],
    y: [0, -12, 6, 0],
    rotate: [-3, 5, -1, -3],
    duration: 15,
  },
  {
    className: "bottom-[18%] left-[38%] hidden h-8 w-12 lg:block",
    x: [0, -8, 8, 0],
    y: [0, 10, -8, 0],
    rotate: [4, -4, 3, 4],
    duration: 14,
  },
];

const FLOATING_DOTS = [
  {
    className: "left-[16%] top-[26%] h-1.5 w-1.5 bg-lime/60",
    x: [0, 8, -4, 0],
    y: [0, -12, 6, 0],
    duration: 8,
  },
  {
    className: "right-[14%] top-[14%] h-2 w-2 bg-ink/20",
    x: [0, -8, 6, 0],
    y: [0, 10, -6, 0],
    duration: 10,
  },
  {
    className: "bottom-[26%] left-[8%] hidden h-1.5 w-1.5 bg-lime/50 md:block",
    x: [0, 10, -6, 0],
    y: [0, -10, 8, 0],
    duration: 9,
  },
  {
    className: "right-[34%] top-[8%] hidden h-1 w-1 bg-ink/25 lg:block",
    x: [0, -8, 6, 0],
    y: [0, 12, -6, 0],
    duration: 11,
  },
];

/**
 * Light-section counterpart to TechnicalBackground. It follows the theme
 * tokens so the same moving frames stay subtle on paper, sand, and dark mode.
 */
export function LightAmbientBackdrop({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
    >
      <motion.div
        className="absolute -inset-24 opacity-[0.16] will-change-transform"
        style={{
          backgroundImage: GRID,
          backgroundSize: "84px 84px",
          maskImage:
            "radial-gradient(ellipse 65% 55% at 78% 28%, black 0%, transparent 72%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 65% 55% at 78% 28%, black 0%, transparent 72%)",
        }}
        animate={{ x: [0, 84], y: [0, 84] }}
        transition={{ duration: 38, ease: "linear", repeat: Infinity }}
      />

      <motion.div
        className="absolute -right-28 top-10 h-[360px] w-[360px] rounded-pill border border-rule/60 will-change-transform"
        animate={{ rotate: 360, scale: [1, 1.04, 1] }}
        transition={{
          rotate: { duration: 58, repeat: Infinity, ease: "linear" },
          scale: { duration: 16, repeat: Infinity, ease: "easeInOut" },
        }}
      />
      <motion.div
        className="absolute -left-16 bottom-0 hidden h-64 w-64 rounded-pill border border-dashed border-ink/10 will-change-transform md:block"
        animate={{ rotate: -360, scale: [1, 1.06, 1] }}
        transition={{
          rotate: { duration: 48, repeat: Infinity, ease: "linear" },
          scale: { duration: 12, repeat: Infinity, ease: "easeInOut" },
        }}
      />

      <motion.div
        className="absolute left-[22%] top-[8%] hidden h-48 w-48 rounded-pill will-change-transform md:block"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--color-lime) 18%, transparent), transparent 68%)",
        }}
        animate={{
          x: [0, 48, -20, 0],
          y: [0, -26, 18, 0],
          scale: [0.9, 1.12, 1, 0.9],
          opacity: [0.4, 0.8, 0.4],
        }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        className="absolute bottom-[10%] right-[26%] hidden h-56 w-56 rounded-pill will-change-transform lg:block"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--color-sage) 20%, transparent), transparent 68%)",
        }}
        animate={{
          x: [0, -40, 22, 0],
          y: [0, 24, -20, 0],
          opacity: [0.35, 0.7, 0.35],
        }}
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
      />

      {FLOATING_CARDS.map((card) => (
        <motion.div
          key={card.className}
          className={cn(
            "absolute rounded-card border border-ink/10 bg-paper/40 will-change-transform",
            card.className,
          )}
          animate={{
            x: card.x,
            y: card.y,
            rotate: card.rotate,
            opacity: [0.5, 0.95, 0.5],
          }}
          transition={{
            duration: card.duration,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          <span className="absolute left-2 top-2 h-px w-4 bg-ink/15" />
          <span className="absolute bottom-2 right-2 h-1 w-1 bg-lime/70" />
        </motion.div>
      ))}

      {FLOATING_DOTS.map((dot) => (
        <motion.span
          key={dot.className}
          className={cn(
            "absolute block rounded-pill will-change-transform",
            dot.className,
          )}
          animate={{ x: dot.x, y: dot.y, opacity: [0.35, 1, 0.35] }}
          transition={{
            duration: dot.duration,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      ))}

      <motion.div
        className="pointer-events-none absolute left-[-20%] top-[30%] h-px w-[50%] will-change-transform"
        style={{
          background:
            "linear-gradient(to right, transparent, color-mix(in srgb, var(--color-ink) 14%, transparent), transparent)",
        }}
        animate={{ x: ["0%", "240%"], y: ["0vh", "22vh"], rotate: -8 }}
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: "easeInOut",
          repeatDelay: 4,
        }}
      />
    </div>
  );
}
