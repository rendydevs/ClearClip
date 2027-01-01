"use client";

import type { ReactNode } from "react";
import type { Transition } from "motion/react";
import * as m from "motion/react-m";

type RevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  /** Animate on mount instead of waiting for the element to enter the viewport. */
  immediate?: boolean;
};

export function Reveal({
  children,
  className,
  delay = 0,
  y = 20,
  immediate = false,
}: RevealProps) {
  const hidden = { opacity: 0, y };
  const shown = { opacity: 1, y: 0 };
  const transition: Transition = {
    duration: 0.6,
    delay,
    ease: [0.16, 0.9, 0.2, 1],
  };

  if (immediate) {
    return (
      <m.div
        className={className}
        initial={hidden}
        animate={shown}
        transition={transition}
      >
        {children}
      </m.div>
    );
  }

  return (
    <m.div
      className={className}
      initial={hidden}
      whileInView={shown}
      viewport={{ once: true, amount: 0.2 }}
      transition={transition}
    >
      {children}
    </m.div>
  );
}
