"use client";

import {
  Fragment,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { cn } from "@/lib/cn";

gsap.registerPlugin(ScrollTrigger);

export type WordRevealSegment = {
  text: string;
  className?: string;
};

type WordRevealProps = {
  as?: "h1" | "h2" | "h3" | "p";
  /** Each inner array is one visual line; segments keep inline styling. */
  lines: WordRevealSegment[][];
  className?: string;
  id?: string;
  /** Seconds before the first word appears. */
  delay?: number;
  /** Seconds between consecutive words. */
  stagger?: number;
  /** ScrollTrigger start position. */
  start?: string;
};

function renderSegment(
  segment: WordRevealSegment,
  keyPrefix: string,
): ReactNode {
  const tokens = segment.text.split(/(\s+)/).filter(Boolean);
  const content = tokens.map((token, index) =>
    /^\s+$/.test(token) ? (
      <Fragment key={`${keyPrefix}-space-${index}`}>{token}</Fragment>
    ) : (
      <span
        key={`${keyPrefix}-word-${index}`}
        data-word
        className="inline-block will-change-transform"
      >
        {token}
      </span>
    ),
  );

  if (!segment.className) {
    return <Fragment key={keyPrefix}>{content}</Fragment>;
  }

  return (
    <span key={keyPrefix} className={cn("inline", segment.className)}>
      {content}
    </span>
  );
}

/**
 * Splits a heading into word spans on the server and animates them with GSAP
 * when the heading scrolls into view. Users who prefer reduced motion see
 * the complete heading immediately.
 */
export function WordReveal({
  as: Tag = "h2",
  lines,
  className,
  id,
  delay = 0,
  stagger = 0.055,
  start = "top 88%",
}: WordRevealProps) {
  const rootRef = useRef<HTMLElement | null>(null);
  const setRoot = useCallback((node: HTMLElement | null) => {
    rootRef.current = node;
  }, []);

  useGSAP(
    () => {
      const root = rootRef.current;
      if (!root) return;

      const media = gsap.matchMedia();
      media.add("(prefers-reduced-motion: no-preference)", () => {
        const words = root.querySelectorAll<HTMLElement>("[data-word]");
        if (words.length === 0) return;

        gsap.set(words, { y: 22, opacity: 0 });
        const timeline = gsap.timeline({
          paused: true,
          defaults: { duration: 0.62, ease: "power3.out" },
        });
        timeline.to(words, { y: 0, opacity: 1, stagger, delay });

        let started = false;
        const play = () => {
          if (started) return;
          started = true;
          timeline.play();
        };

        const trigger = ScrollTrigger.create({
          trigger: root,
          start,
          once: true,
          onEnter: play,
        });

        // Covers headings already visible after hydration, back/forward
        // navigation, or a direct anchor load. ScrollTrigger handles the rest.
        const frame = window.requestAnimationFrame(() => {
          if (root.getBoundingClientRect().top <= window.innerHeight) play();
        });

        return () => {
          window.cancelAnimationFrame(frame);
          trigger.kill();
          timeline.kill();
        };
      });

      return () => media.revert();
    },
    { scope: rootRef },
  );

  return (
    <Tag ref={setRoot} id={id} className={className}>
      {lines.map((line, lineIndex) => (
        <Fragment key={`line-${lineIndex}`}>
          {lineIndex > 0 && (
            <>
              {" "}
              <br />
            </>
          )}
          {line.map((segment, segmentIndex) =>
            renderSegment(
              segment,
              `line-${lineIndex}-segment-${segmentIndex}`,
            ),
          )}
        </Fragment>
      ))}
    </Tag>
  );
}
