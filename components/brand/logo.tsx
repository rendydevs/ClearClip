import type { SVGProps } from "react";
import { cn } from "@/lib/cn";

export function LogoMark({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={cn("h-8 w-8 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {/* Lime plate with a clipped top-right corner: a frame that has been trimmed. */}
      <path
        fill="var(--color-lime)"
        d="M0 5a5 5 0 0 1 5-5h17l10 10v17a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5V5Z"
      />
      {/* Open frame: the "C" of ClearClip. */}
      <path
        d="M20.75 7.75h-9.5v16.5h9.5"
        fill="none"
        stroke="var(--color-charcoal)"
        strokeWidth="2.75"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      {/* Play mark sitting in the opening of the frame. */}
      <path fill="var(--color-charcoal)" d="M22.5 12.25 27 16l-4.5 3.75z" />
    </svg>
  );
}

export function Logo({
  className,
  wordmarkClassName,
}: {
  className?: string;
  wordmarkClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span
        className={cn(
          "font-display text-[1.1875rem] font-semibold leading-none tracking-[-0.03em] text-current",
          wordmarkClassName,
        )}
      >
        ClearClip
      </span>
    </span>
  );
}
