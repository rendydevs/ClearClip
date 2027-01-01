"use client";

import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "@/components/icons";
import { cn } from "@/lib/cn";

type Theme = "light" | "dark";

/**
 * Cycles the explicit theme stored in localStorage. The inline script in the
 * root layout applies the saved/system theme before first paint.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(
      document.documentElement.dataset.theme === "dark" ? "dark" : "light",
    );
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    root.dataset.theme = next;
    root.style.colorScheme = next;
    setTheme(next);
    try {
      window.localStorage.setItem("clearclip-theme", next);
    } catch {
      // Storage can be blocked; the theme still changes for this page view.
    }
  }

  const label =
    theme === null
      ? "Ganti mode warna"
      : theme === "dark"
        ? "Ganti ke mode terang"
        : "Ganti ke mode malam";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-pill border border-cream/20 bg-cream/5 text-cream transition-colors duration-300 ease-standard hover:border-lime hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime active:translate-y-px",
        className,
      )}
    >
      {theme === "dark" ? (
        <SunIcon className="h-4 w-4" />
      ) : (
        <MoonIcon className="h-4 w-4" />
      )}
    </button>
  );
}
