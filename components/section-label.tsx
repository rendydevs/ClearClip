import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function SectionLabel({
  index,
  children,
  tone = "light",
}: {
  index: string;
  children: ReactNode;
  tone?: "light" | "dark";
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-3 font-mono text-[10px] uppercase leading-none tracking-[0.18em] sm:text-[11px]",
        tone === "dark" ? "text-lime" : "text-ink-soft",
      )}
    >
      <span
        className={cn(
          "inline-flex h-6 min-w-8 items-center justify-center rounded-btn px-1.5 font-mono text-[10px] tracking-[0.08em]",
          tone === "dark"
            ? "bg-lime text-ink"
            : "bg-charcoal text-lime",
        )}
      >
        {index}
      </span>
      <span>{children}</span>
      <span
        aria-hidden="true"
        className={cn(
          "hidden h-px w-10 sm:block",
          tone === "dark" ? "bg-cream/25" : "bg-rule/40",
        )}
      />
    </p>
  );
}
