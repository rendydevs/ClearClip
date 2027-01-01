"use client";

import { useEffect, type ReactNode } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { LenisOptions } from "lenis";
import { ReactLenis, useLenis } from "lenis/react";

gsap.registerPlugin(ScrollTrigger);

const LENIS_OPTIONS: LenisOptions = {
  autoRaf: false,
  autoToggle: true,
  allowNestedScroll: true,
  lerp: 0.09,
  smoothWheel: true,
  stopInertiaOnNavigate: true,
};

/**
 * Drives Lenis from GSAP's ticker and forwards every Lenis scroll to
 * ScrollTrigger, so the word reveals and card entrances stay in sync with the
 * smoothed scroll position. Lenis itself disables smoothing when the visitor
 * prefers reduced motion.
 */
function LenisScrollSync() {
  const lenis = useLenis();

  useEffect(() => {
    if (!lenis) return;

    const onScroll = () => ScrollTrigger.update();
    lenis.on("scroll", onScroll);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    // Handle in-page anchors ourselves: Lenis' built-in anchors option leaves
    // the browser's native hash jump in place, which causes a jump-then-pull-back
    // when combined with smooth scrolling. Here the native jump is prevented and
    // Lenis (with Lenis' CSS scroll-padding-top offset) does the whole trip.
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const element = event.target;
      if (!(element instanceof Element)) return;
      const anchor = element.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname !== window.location.pathname || !url.hash) return;

      const target = document.getElementById(
        decodeURIComponent(url.hash.slice(1)),
      );
      if (!target) return;

      event.preventDefault();
      lenis.resize();
      lenis.scrollTo(target);
      window.history.pushState(
        null,
        "",
        `${url.pathname}${url.search}${url.hash}`,
      );
    };

    document.addEventListener("click", onClick);
    const frame = window.requestAnimationFrame(() => ScrollTrigger.refresh());

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("click", onClick);
      lenis.off("scroll", onScroll);
      gsap.ticker.remove(tick);
    };
  }, [lenis]);

  return null;
}

export function SmoothScroll({ children }: { children: ReactNode }) {
  return (
    <ReactLenis root options={LENIS_OPTIONS}>
      <LenisScrollSync />
      {children}
    </ReactLenis>
  );
}
