"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/cn";
import {
  COMPARE_DEFAULT,
  adjustComparePosition,
  formatCompareValue,
  positionFromClientX,
} from "@/lib/compare";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { FootageArtwork } from "@/components/footage-artwork";

const SOFT_FILTER =
  "blur(2.4px) saturate(0.72) contrast(0.84) brightness(0.92)";

export function CompareSlider({ className }: { className?: string }) {
  const [position, setPosition] = useState(COMPARE_DEFAULT);
  const [dragging, setDragging] = useState(false);

  const trackRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const pendingX = useRef<number | null>(null);

  const updateFromClientX = useCallback((clientX: number) => {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    setPosition(positionFromClientX(clientX, rect.left, rect.width));
  }, []);

  const scheduleUpdate = useCallback(
    (clientX: number) => {
      pendingX.current = clientX;
      if (frameRef.current !== null) return;

      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        if (pendingX.current !== null) {
          updateFromClientX(pendingX.current);
          pendingX.current = null;
        }
      });
    },
    [updateFromClientX],
  );

  useEffect(() => {
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    updateFromClientX(event.clientX);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    scheduleUpdate(event.clientX);
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = adjustComparePosition(event.key, position, event.shiftKey);
    if (next === null) return;
    event.preventDefault();
    setPosition(next);
  };

  const rounded = Math.round(position);

  return (
    <div
      className={cn(
        "rounded-card border border-rule bg-graphite p-2.5 shadow-hover sm:p-3",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-4 px-2.5 pb-3 pt-1.5">
        <span className="font-mono text-[10px] uppercase leading-none tracking-[0.18em] text-sage/80">
          ClearClip / Preview
        </span>
        <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-lime">
          <motion.span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-pill bg-lime"
            animate={{ opacity: [1, 0.35, 1], scale: [1, 0.8, 1] }}
            transition={{
              duration: 2.6,
              ease: "easeInOut",
              repeat: Infinity,
            }}
          />
          Enhanced
        </span>
      </div>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Perbandingan video sebelum dan sesudah"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={rounded}
        aria-valuetext={formatCompareValue(position)}
        aria-orientation="horizontal"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={handleKeyDown}
        className={cn(
          "relative aspect-[4/3] w-full touch-pan-y select-none overflow-hidden rounded-frame border border-rule/60 outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime",
          dragging ? "cursor-grabbing" : "cursor-ew-resize",
        )}
      >
        {/* Enhanced frame (right side, always underneath). */}
        <div className="absolute inset-0">
          <FootageArtwork />
        </div>

        {/* Original frame, clipped to the left of the divider. */}
        <div
          className="absolute inset-0"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          aria-hidden="true"
        >
          <div
            className="absolute inset-0 scale-[1.035]"
            style={{ filter: SOFT_FILTER }}
          >
            <FootageArtwork />
          </div>
        </div>

        <span className="pointer-events-none absolute left-4 top-4 inline-flex h-7 items-center rounded-pill border border-cream/20 bg-void px-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-cream">
          Sebelum
        </span>
        <span className="pointer-events-none absolute right-4 top-4 inline-flex h-7 items-center rounded-pill bg-lime px-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-ink">
          Sesudah
        </span>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10"
          style={{ left: `${position}%` }}
        >
          <div className="absolute inset-y-0 w-px -translate-x-1/2 bg-cream" />
          <div
            className={cn(
              "absolute left-0 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-pill border border-cream bg-cream text-ink shadow-hover transition-transform duration-300 ease-standard",
              dragging && "scale-95",
            )}
          >
            <ChevronLeftIcon className="-mr-1 h-4 w-4" />
            <ChevronRightIcon className="-ml-1 h-4 w-4" />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 px-2.5 pb-1.5 pt-3">
        <span className="inline-flex items-center gap-2 font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-cream/70">
          <span aria-hidden="true" className="hidden h-px w-5 bg-lime sm:block" />
          Geser untuk membandingkan
        </span>
        <span className="hidden font-mono text-[10px] uppercase leading-none tracking-[0.16em] text-sage/70 sm:inline">
          Ilustrasi
        </span>
      </div>
    </div>
  );
}
