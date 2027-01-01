"use client";

import type { ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";

type MotionCardProps = {
  children: ReactNode;
  className?: string;
  /** Seconds before the card starts entering. */
  delay?: number;
  as?: "article" | "div";
  /** Vertical hover lift in pixels. Set 0 to disable the lift. */
  lift?: number;
};

/**
 * Card entrance and hover motion built on Motion (motion/react). The global
 * MotionConfig reducedMotion="user" setting handles the entrance transforms,
 * and useReducedMotion below removes the hover lift for the same visitors.
 */
export function MotionCard({
  children,
  className,
  delay = 0,
  as = "article",
  lift = 6,
}: MotionCardProps) {
  const Component = as === "div" ? m.div : m.article;
  const reduceMotion = useReducedMotion();

  return (
    <Component
      className={className}
      initial={{ opacity: 0, y: 28, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={
        lift > 0 && !reduceMotion
          ? {
              y: -lift,
              transition: {
                duration: 0.28,
                ease: [0.16, 0.9, 0.2, 1],
              },
            }
          : undefined
      }
      viewport={{ once: true, amount: 0.2 }}
      transition={{
        duration: 0.6,
        delay,
        ease: [0.16, 0.9, 0.2, 1],
      }}
    >
      {children}
    </Component>
  );
}
