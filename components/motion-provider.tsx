"use client";

import type { ReactNode } from "react";
import { domAnimation, LazyMotion, MotionConfig } from "motion/react";

/**
 * Motion's reduced-motion handling skips transform and layout animations for
 * visitors who ask for less motion while keeping opacity fades. LazyMotion
 * loads only the DOM animation feature set used by ClearClip, instead of the
 * full `motion` component feature bundle. Handled on the client so server and
 * client markup match.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
