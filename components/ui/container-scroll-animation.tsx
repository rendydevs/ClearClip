"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";
import * as m from "motion/react-m";
import { cn } from "@/lib/cn";

export interface ContainerScrollProps {
  titleComponent: ReactNode;
  children: ReactNode;
  className?: string;
  cardClassName?: string;
}

/**
 * Scroll-linked 3D frame based on the 21st.dev Container Scroll Animation
 * by @manuarora700. Motion's `motion/react` API is used instead of adding a
 * second Framer Motion dependency, and transforms are disabled for visitors
 * who prefer reduced motion.
 */
export function ContainerScroll({
  titleComponent,
  children,
  className,
  cardClassName,
}: ContainerScrollProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    // Start as the section enters and settle when its top reaches the page's
    // 6rem scroll-padding offset, so the frame is upright at rest and after
    // an in-page anchor jump.
    offset: ["start end", "start 96px"],
  });
  const [isMobile, setIsMobile] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    // Match Tailwind's `md` breakpoint so layout and scale switch together.
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setIsMobile(!query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const rotate = useTransform(scrollYProgress, [0, 1], [20, 0]);
  const scale = useTransform(
    scrollYProgress,
    [0, 1],
    isMobile ? [0.7, 0.9] : [1.05, 1],
  );
  const translate = useTransform(scrollYProgress, [0, 1], [0, -100]);
  const still = Boolean(reduceMotion);

  return (
    <div
      ref={containerRef}
      data-container-scroll=""
      className={cn(
        "relative flex h-[60rem] items-center justify-center p-2 pt-32 md:h-[80rem] md:p-20",
        className,
      )}
    >
      <div
        className="relative w-full py-10 md:py-40"
        style={{ perspective: "1000px" }}
      >
        <Header
          translate={translate}
          titleComponent={titleComponent}
          reduceMotion={still}
        />
        <Card
          rotate={rotate}
          scale={scale}
          translate={translate}
          reduceMotion={still}
          className={cardClassName}
        >
          {children}
        </Card>
      </div>
    </div>
  );
}

export function Header({
  translate,
  titleComponent,
  reduceMotion = false,
}: {
  translate: MotionValue<number>;
  titleComponent: ReactNode;
  reduceMotion?: boolean;
}) {
  return (
    <m.div
      style={{ y: reduceMotion ? 0 : translate }}
      className="relative z-20 mx-auto max-w-5xl text-center"
    >
      {titleComponent}
    </m.div>
  );
}

export function Card({
  rotate,
  scale,
  translate,
  children,
  className,
  reduceMotion = false,
}: {
  rotate: MotionValue<number>;
  scale: MotionValue<number>;
  translate: MotionValue<number>;
  children: ReactNode;
  className?: string;
  reduceMotion?: boolean;
}) {
  return (
    <m.div
      data-container-scroll-card=""
      style={{
        rotateX: reduceMotion ? 0 : rotate,
        scale: reduceMotion ? 1 : scale,
        y: reduceMotion ? 0 : translate,
      }}
      className={cn(
        "relative z-10 mx-auto mt-5 h-[30rem] w-full max-w-5xl rounded-frame border border-cream/15 bg-graphite p-2 shadow-stage will-change-transform md:h-[37rem] md:p-3",
        className,
      )}
    >
      <div className="h-full w-full overflow-hidden rounded-frame bg-void">
        {children}
      </div>
    </m.div>
  );
}
