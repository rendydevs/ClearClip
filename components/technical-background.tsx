"use client";

import { motion } from "motion/react";
import { cn } from "@/lib/cn";

const GRID_SIZE = 72;

/**
 * Decorative "drafting table" backdrop: a drifting blueprint grid, a slow
 * sharpen-beam sweep, and a filmstrip lane. Only transforms and opacity are
 * animated so the effect stays smooth on mobile.
 */

function StripLane() {
  const frames = [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="flex w-max">
      {[0, 1].map((copy) => (
        <div
          key={copy}
          className="flex shrink-0 items-center gap-4 pr-4"
        >
          {frames.map((frame) => (
            <div
              key={frame}
              className="relative h-[86px] w-[138px] shrink-0 rounded-card border border-rule/70"
            >
              <span className="absolute left-3 top-2.5 font-mono text-[9px] leading-none tracking-[0.18em] text-sage/50">
                {String(frame + 1).padStart(2, "0")}
              </span>
              <span className="absolute right-3 top-3 h-1.5 w-1.5 bg-lime/40" />
              <span className="absolute inset-x-3 bottom-3 h-px bg-rule/60" />
              <span className="absolute bottom-3 right-3 h-2 w-2 border-b border-r border-sage/40" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

const GRID_IMAGE =
  "linear-gradient(to right, var(--color-rule) 1px, transparent 1px), linear-gradient(to bottom, var(--color-rule) 1px, transparent 1px)";

const HERO_GRID_MASK =
  "radial-gradient(ellipse 85% 80% at 55% 38%, black 12%, transparent 78%)";

const CTA_GRID_MASK =
  "radial-gradient(ellipse 85% 90% at 50% 50%, black 10%, transparent 80%)";

const STRIP_MASK =
  "linear-gradient(to right, transparent, black 16%, black 84%, transparent)";

const FLOATING_FRAMES = [
  {
    className: "left-[4%] top-[13%] hidden h-20 w-28 md:block",
    x: [0, 18, -8, 0],
    y: [0, -18, 10, 0],
    rotate: [-7, 5, -2, -7],
    duration: 16,
    delay: 0,
  },
  {
    className: "left-[37%] top-[8%] hidden h-12 w-20 lg:block",
    x: [0, -12, 8, 0],
    y: [0, 16, -8, 0],
    rotate: [4, -5, 3, 4],
    duration: 19,
    delay: 1.5,
  },
  {
    className: "right-[3%] top-[56%] hidden h-16 w-24 md:block",
    x: [0, -16, 10, 0],
    y: [0, 14, -10, 0],
    rotate: [5, -6, 2, 5],
    duration: 21,
    delay: 0.8,
  },
  {
    className: "bottom-[10%] left-[15%] hidden h-10 w-16 lg:block",
    x: [0, 14, -6, 0],
    y: [0, -12, 8, 0],
    rotate: [-4, 6, -2, -4],
    duration: 15,
    delay: 2.2,
  },
  {
    className: "right-[31%] top-[5%] hidden h-8 w-12 xl:block",
    x: [0, 10, -8, 0],
    y: [0, 12, -6, 0],
    rotate: [8, -4, 5, 8],
    duration: 13,
    delay: 0.4,
  },
];

const FLOATING_DOTS = [
  {
    className: "left-[22%] top-[17%] h-1.5 w-1.5 bg-lime/60",
    x: [0, 10, -6, 0],
    y: [0, -14, 8, 0],
    duration: 8,
    delay: 0,
  },
  {
    className: "left-[52%] top-[24%] h-2 w-2 bg-sage/40",
    x: [0, -10, 8, 0],
    y: [0, 12, -8, 0],
    duration: 10,
    delay: 1.2,
  },
  {
    className: "bottom-[23%] right-[12%] h-1.5 w-1.5 bg-lime/50",
    x: [0, -8, 10, 0],
    y: [0, -12, 8, 0],
    duration: 9,
    delay: 0.6,
  },
  {
    className: "left-[72%] top-[11%] hidden h-1 w-1 bg-sage/50 sm:block",
    x: [0, 10, -5, 0],
    y: [0, 14, -8, 0],
    duration: 7,
    delay: 2,
  },
  {
    className: "bottom-[29%] left-[8%] hidden h-2 w-2 rotate-45 bg-lime/30 md:block",
    x: [0, 12, -8, 0],
    y: [0, -12, 10, 0],
    duration: 11,
    delay: 0.9,
  },
  {
    className: "bottom-[7%] right-[37%] hidden h-1 w-1 bg-cream/45 lg:block",
    x: [0, -12, 8, 0],
    y: [0, 10, -8, 0],
    duration: 12,
    delay: 1.8,
  },
];

const DRAW_MARKS = [
  { className: "left-[30%] top-[22%] hidden md:block", duration: 10 },
  { className: "right-[8%] top-[14%] hidden lg:block", duration: 12 },
  { className: "bottom-[16%] left-[46%] hidden lg:block", duration: 9 },
];

function FloatingFrame({
  frame,
}: {
  frame: (typeof FLOATING_FRAMES)[number];
}) {
  return (
    <motion.div
      aria-hidden="true"
      className={cn(
        "absolute rounded-card border border-sage/15 bg-charcoal/25 will-change-transform",
        frame.className,
      )}
      animate={{
        x: frame.x,
        y: frame.y,
        rotate: frame.rotate,
        opacity: [0.45, 0.92, 0.45],
      }}
      transition={{
        duration: frame.duration,
        delay: frame.delay,
        repeat: Infinity,
        ease: "easeInOut",
      }}
    >
      <span className="absolute left-2 top-2 h-px w-5 bg-sage/35" />
      <span className="absolute bottom-2 right-2 h-1.5 w-1.5 bg-lime/50" />
    </motion.div>
  );
}

export function TechnicalBackground({
  variant = "hero",
  className,
}: {
  variant?: "hero" | "cta";
  className?: string;
}) {
  const isHero = variant === "hero";
  const gridMask = isHero ? HERO_GRID_MASK : CTA_GRID_MASK;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden bg-charcoal",
        className,
      )}
    >
      {/* Soft light washes keep the charcoal from reading as flat black. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 95% at 12% 0%, color-mix(in srgb, var(--color-cream) 9%, transparent) 0%, transparent 58%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(80% 70% at 92% 76%, color-mix(in srgb, var(--color-sage) 11%, transparent) 0%, transparent 65%)",
        }}
      />

      {/* Drifting blueprint grid. */}
      <motion.div
        className="absolute -inset-24 will-change-transform"
        style={{
          backgroundImage: GRID_IMAGE,
          backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`,
          maskImage: gridMask,
          WebkitMaskImage: gridMask,
          opacity: 0.38,
        }}
        animate={{ x: [0, GRID_SIZE], y: [0, GRID_SIZE] }}
        transition={{ duration: 32, ease: "linear", repeat: Infinity }}
      />

      {/* A dense field of floating frames, marks, rings, orbs, and light beams. */}
      <motion.div
        aria-hidden="true"
        className="absolute left-[28%] top-[10%] h-64 w-64 rounded-pill will-change-transform"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--color-lime) 11%, transparent), transparent 68%)",
        }}
        animate={{
          x: [0, 70, -30, 0],
          y: [0, -35, 25, 0],
          scale: [1, 1.15, 0.92, 1],
          opacity: [0.45, 0.85, 0.45],
        }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        aria-hidden="true"
        className="absolute bottom-[14%] right-[22%] h-72 w-72 rounded-pill will-change-transform"
        style={{
          background:
            "radial-gradient(circle, color-mix(in srgb, var(--color-sage) 11%, transparent), transparent 68%)",
        }}
        animate={{
          x: [0, -50, 25, 0],
          y: [0, 30, -24, 0],
          scale: [0.9, 1.12, 1, 0.9],
          opacity: [0.35, 0.7, 0.35],
        }}
        transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        aria-hidden="true"
        className="absolute left-[10%] top-[30%] hidden h-36 w-36 rounded-pill border border-dashed border-sage/15 will-change-transform lg:block"
        animate={{ rotate: 360 }}
        transition={{ duration: 46, repeat: Infinity, ease: "linear" }}
      />
      <motion.div
        aria-hidden="true"
        className="absolute bottom-[12%] right-[24%] hidden h-24 w-24 rounded-pill border border-lime/15 will-change-transform md:block"
        animate={{ rotate: -360, scale: [1, 1.08, 1] }}
        transition={{
          rotate: { duration: 34, repeat: Infinity, ease: "linear" },
          scale: { duration: 9, repeat: Infinity, ease: "easeInOut" },
        }}
      />
      <motion.div
        aria-hidden="true"
        className="absolute right-[6%] top-[8%] hidden h-44 w-44 border border-sage/10 will-change-transform lg:block"
        animate={{ rotate: [0, 90, 180, 270, 360] }}
        transition={{ duration: 52, repeat: Infinity, ease: "linear" }}
      />
      {FLOATING_FRAMES.map((frame) => (
        <FloatingFrame key={frame.className} frame={frame} />
      ))}
      {FLOATING_DOTS.map((dot) => (
        <motion.span
          key={dot.className}
          aria-hidden="true"
          className={cn(
            "absolute block rounded-pill will-change-transform",
            dot.className,
          )}
          animate={{
            x: dot.x,
            y: dot.y,
            opacity: [0.35, 1, 0.35],
          }}
          transition={{
            duration: dot.duration,
            delay: dot.delay,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        />
      ))}
      {DRAW_MARKS.map((mark) => (
        <motion.span
          key={mark.className}
          aria-hidden="true"
          className={cn(
            "absolute font-mono text-base leading-none text-sage/20 will-change-transform",
            mark.className,
          )}
          animate={{
            rotate: [0, 90, 180, 270, 360],
            opacity: [0.25, 0.8, 0.25],
          }}
          transition={{
            duration: mark.duration,
            repeat: Infinity,
            ease: "easeInOut",
          }}
        >
          +
        </motion.span>
      ))}
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute left-[-25%] top-[26%] h-px w-[55%] will-change-transform"
        style={{
          background:
            "linear-gradient(to right, transparent, color-mix(in srgb, var(--color-sage) 40%, transparent), transparent)",
        }}
        animate={{ x: ["0%", "260%"], y: ["0vh", "34vh"], rotate: -12 }}
        transition={{
          duration: 16,
          repeat: Infinity,
          ease: "easeInOut",
          repeatDelay: 3,
        }}
      />
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute left-[72%] top-[-20%] hidden h-[45%] w-px will-change-transform lg:block"
        style={{
          background:
            "linear-gradient(to bottom, transparent, color-mix(in srgb, var(--color-lime) 28%, transparent), transparent)",
        }}
        animate={{ y: ["0%", "320%"], opacity: [0, 0.8, 0] }}
        transition={{
          duration: 11,
          repeat: Infinity,
          ease: "easeInOut",
          repeatDelay: 2,
        }}
      />

      {isHero && (
        <>
          {/* Lens rings behind the preview card. */}
          <div className="absolute -right-40 top-14 hidden h-[560px] w-[560px] rounded-pill border border-sage/10 md:block" />
          <div className="absolute -right-20 top-36 hidden h-[400px] w-[400px] rounded-pill border border-sage/10 md:block" />
          <motion.div
            className="absolute -bottom-44 -left-36 hidden h-[420px] w-[420px] rounded-pill border border-lime/10 lg:block"
            animate={{ scale: [1, 1.06, 1], opacity: [0.6, 1, 0.6] }}
            transition={{
              duration: 14,
              ease: "easeInOut",
              repeat: Infinity,
            }}
          />

          {/* Two filmstrip lanes, one along the bottom and a faint one top-right. */}
          <div
            className="absolute bottom-10 left-0 hidden w-full overflow-hidden opacity-25 md:block"
            style={{ maskImage: STRIP_MASK, WebkitMaskImage: STRIP_MASK }}
          >
            <motion.div
              className="w-max will-change-transform"
              animate={{ x: ["0%", "-50%"] }}
              transition={{ duration: 52, ease: "linear", repeat: Infinity }}
            >
              <StripLane />
            </motion.div>
          </div>
          <div
            className="absolute right-0 top-[18%] hidden w-[54%] overflow-hidden opacity-[0.13] lg:block"
            style={{ maskImage: STRIP_MASK, WebkitMaskImage: STRIP_MASK }}
          >
            <motion.div
              className="w-max will-change-transform"
              animate={{ x: ["-50%", "0%"] }}
              transition={{ duration: 68, ease: "linear", repeat: Infinity }}
            >
              <StripLane />
            </motion.div>
          </div>
        </>
      )}

      {/* Sharpen beam: one thin lime scan line sweeping down the section. */}
      <motion.div
        className="absolute inset-x-0 top-0 h-full will-change-transform"
        initial={false}
        animate={{ y: ["-100%", "100%"] }}
        transition={{
          duration: 12,
          ease: "easeInOut",
          repeat: Infinity,
          repeatDelay: 2.5,
        }}
      >
        <div
          className="absolute inset-x-0 bottom-0 h-56"
          style={{
            background:
              "linear-gradient(to top, color-mix(in srgb, var(--color-lime) 7%, transparent), transparent)",
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-px bg-lime/50" />
      </motion.div>

      {/* Film grain for an editorial, non-plastic finish. */}
      <div className="grain-overlay absolute inset-0 opacity-[0.05] mix-blend-soft-light" />
    </div>
  );
}
