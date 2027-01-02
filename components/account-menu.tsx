"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MenuIcon } from "@/components/icons";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/profile", label: "Profil", hint: "Sesi & paket" },
  { href: "/upload", label: "Unggah media", hint: "Foto atau video" },
  { href: "/premium", label: "Premium", hint: "Coming soon", soon: true },
  { href: "/", label: "Beranda", hint: "Halaman utama" },
];

/**
 * Compact account/navigation menu. Used in the charcoal site headers; the
 * dropdown closes on route change, outside click, and Escape.
 */
export function AccountMenu({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={open ? "Tutup menu" : "Buka menu akun dan navigasi"}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex h-10 items-center gap-2 rounded-btn border border-cream/20 px-3 font-mono text-[10px] uppercase tracking-[0.12em] text-cream transition-colors duration-300 ease-standard hover:border-lime hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
      >
        <MenuIcon className="h-4 w-4" />
        Menu
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Menu ClearClip"
          className="absolute right-0 top-[calc(100%+10px)] z-[70] w-[280px] overflow-hidden rounded-card border border-cream/15 bg-charcoal p-2 text-cream shadow-modal"
        >
          <p className="px-3 pb-2 pt-1 font-mono text-[9px] uppercase tracking-[0.18em] text-sage/70">
            Akun &amp; halaman
          </p>
          {ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex min-h-12 items-center justify-between gap-3 rounded-btn px-3 py-2 text-sm text-cream transition-colors duration-200 ease-standard hover:bg-cream/8 hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-lime"
            >
              <span>{item.label}</span>
              <span
                className={cn(
                  "font-mono text-[9px] uppercase tracking-[0.1em]",
                  item.soon ? "text-lime" : "text-sage/65",
                )}
              >
                {item.hint}
              </span>
            </Link>
          ))}
          <p className="mt-2 border-t border-cream/10 px-3 pb-1 pt-3 text-[11px] leading-relaxed text-sage/65">
            Profil mengikuti verifikasi di browser ini. Belum ada akun permanen.
          </p>
        </div>
      )}
    </div>
  );
}
