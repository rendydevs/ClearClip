"use client";

import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { AnimatePresence, useScroll } from "motion/react";
import * as m from "motion/react-m";
import { useLenis } from "lenis/react";
import { Logo } from "@/components/brand/logo";
import { AccountMenu } from "@/components/account-menu";
import { CloseIcon, MenuIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV_LINKS = [
  { href: "#cara-kerja", label: "Cara Kerja" },
  { href: "#mode", label: "Mode Standar" },
  { href: "#demo", label: "Demo" },
  { href: "#hasil", label: "Galeri" },
];

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const pendingScroll = useRef<number | null>(null);
  const lenis = useLenis();
  const { scrollYProgress } = useScroll();

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1280px)");
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };

    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    return () => {
      if (pendingScroll.current !== null) {
        window.clearTimeout(pendingScroll.current);
      }
    };
  }, []);

  /**
   * The menu is closed with an exit animation. Let that finish before
   * scrolling so the browser's smooth scroll is not cancelled halfway.
   */
  const handleMobileNavigate =
    (href: string) => (event: ReactMouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      setOpen(false);

      if (pendingScroll.current !== null) {
        window.clearTimeout(pendingScroll.current);
      }

      pendingScroll.current = window.setTimeout(() => {
        pendingScroll.current = null;
        const target = document.querySelector<HTMLElement>(href);
        if (target) {
          if (lenis) {
            lenis.resize();
            lenis.scrollTo(target);
          } else {
            target.scrollIntoView({ block: "start" });
          }
        }
      }, 330);
    };

  const handleBackToTop = () => {
    setOpen(false);
    if (pendingScroll.current !== null) {
      window.clearTimeout(pendingScroll.current);
      pendingScroll.current = null;
    }
    if (lenis) {
      lenis.resize();
      lenis.scrollTo(0);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <header className="sticky top-0 z-50 border-b border-cream/10 bg-charcoal text-cream">
      <m.div
        aria-hidden="true"
        data-scroll-progress=""
        style={{ scaleX: scrollYProgress }}
        className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 origin-left bg-lime"
      />
      <div className="container-wide relative flex h-[72px] items-center justify-between gap-3">
        <button
          type="button"
          aria-label="ClearClip — kembali ke atas"
          className="rounded-btn focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
          onClick={handleBackToTop}
        >
          <Logo />
        </button>

        <nav
          aria-label="Navigasi utama"
          className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-6 xl:flex xl:gap-7"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center font-mono text-xs uppercase tracking-[0.12em] text-sand transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <a
            href="/upload"
            onClick={() => setOpen(false)}
            className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-pill bg-lime px-4 text-xs font-semibold tracking-[-0.01em] text-ink transition-colors duration-300 ease-standard hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime active:translate-y-px sm:px-5"
          >
            <span className="sm:hidden">Unggah</span>
            <span className="hidden sm:inline">Unggah Video / Gambar</span>
          </a>
          <AccountMenu className="hidden xl:block" />
          <ThemeToggle />
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Tutup menu" : "Buka menu"}
            onClick={() => setOpen((value) => !value)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-btn border border-cream/20 text-cream transition-colors duration-300 ease-standard hover:border-lime hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime xl:hidden"
          >
            {open ? (
              <CloseIcon className="h-5 w-5" />
            ) : (
              <MenuIcon className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <m.div
            id="mobile-menu"
            key="mobile-menu"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{
              duration: 0.3,
              ease: [0.4, 0, 0.2, 1],
            }}
            className="absolute inset-x-0 top-full overflow-hidden border-y border-cream/10 bg-charcoal shadow-modal xl:hidden"
          >
            <nav
              aria-label="Navigasi mobile"
              className="container-wide flex flex-col pb-6 pt-2"
            >
              {NAV_LINKS.map((link, index) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={handleMobileNavigate(link.href)}
                  className="flex min-h-[52px] items-center justify-between border-b border-cream/10 font-mono text-xs uppercase tracking-[0.14em] text-sand transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
                >
                  {link.label}
                  <span className="font-mono text-[10px] text-lime">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </a>
              ))}
              <Link
                href="/profile"
                onClick={() => setOpen(false)}
                className="flex min-h-[52px] items-center justify-between border-b border-cream/10 font-mono text-xs uppercase tracking-[0.14em] text-sand transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
              >
                Profil
                <span className="font-mono text-[9px] text-sage/70">
                  Akun sesi
                </span>
              </Link>
              <Link
                href="/premium"
                onClick={() => setOpen(false)}
                className="flex min-h-[52px] items-center justify-between border-b border-cream/10 font-mono text-xs uppercase tracking-[0.14em] text-sand transition-colors duration-300 ease-standard hover:text-lime focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
              >
                Premium
                <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-lime">
                  Coming soon
                </span>
              </Link>
              <a
                href="/upload"
                onClick={() => setOpen(false)}
                className="mt-5 inline-flex h-12 items-center justify-center rounded-btn bg-lime px-5 text-sm font-semibold text-ink transition-colors duration-300 ease-standard hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime active:translate-y-px"
              >
                Unggah Video / Gambar
              </a>
            </nav>
          </m.div>
        )}
      </AnimatePresence>
    </header>
  );
}
