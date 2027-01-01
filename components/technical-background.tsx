"use client";

import { motion } from "framer-motion";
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
