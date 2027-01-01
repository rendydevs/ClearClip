"use client";

import type { ReactNode } from "react";
import { MotionConfig } from "framer-motion";

/**
 * Framer Motion's own reduced-motion handling: when the visitor prefers
 * reduced motion, transform/layout animations are skipped while opacity
 * fades still run. Handled on the client so server and client markup match.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
