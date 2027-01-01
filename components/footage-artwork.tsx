import { cn } from "@/lib/cn";

/**
 * A bespoke, self-contained "footage" frame used for the before/after demo:
 * a campsite at a mountain lake at dusk, drawn only in ClearClip tokens so it
 * stays crisp at every size and needs no external image asset.
 */

function pinePath(
  cx: number,
  top: number,
  height: number,
  halfWidth: number,
): string {
  const base = top + height;
  const points: Array<[number, number]> = [
    [cx, top],
    [cx - halfWidth * 0.42, top + height * 0.36],
    [cx - halfWidth * 0.2, top + height * 0.36],
    [cx - halfWidth * 0.66, top + height * 0.62],
    [cx - halfWidth * 0.32, top + height * 0.62],
    [cx - halfWidth, base],
    [cx + halfWidth, base],
    [cx + halfWidth * 0.32, top + height * 0.62],
    [cx + halfWidth * 0.66, top + height * 0.62],
    [cx + halfWidth * 0.2, top + height * 0.36],
    [cx + halfWidth * 0.42, top + height * 0.36],
  ];

  return (
    points
      .map(
        ([x, y], index) =>
          `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`,
      )
      .join(" ") + "Z"
  );
}

const STARS: Array<[number, number, number]> = [
  [78, 66, 1],
  [142, 108, 0.9],
  [214, 62, 1.1],
  [288, 124, 0.8],
  [352, 84, 1],
  [436, 58, 0.8],
  [486, 118, 0.7],
  [654, 82, 0.9],
  [722, 128, 0.8],
  [762, 58, 1],
];

const WATER_LINES = [
  "M70 414h96",
  "M294 424h62",
  "M642 436h88",
  "M104 446h66",
  "M616 462h112",
  "M420 470h48",
];

const REFLECTION: Array<[number, number, number, number, number]> = [
  [430, 404, 80, 4, 0.82],
  [416, 416, 108, 4, 0.6],
  [438, 428, 64, 3.5, 0.5],
  [404, 440, 132, 4, 0.42],
  [442, 454, 56, 3.5, 0.32],
  [416, 468, 108, 3.5, 0.26],
  [448, 484, 44, 3, 0.2],
];

export function FootageArtwork({ className }: { className?: string }) {
  return (
    <div
      className={cn("absolute inset-0 overflow-hidden bg-void", className)}
      aria-hidden="true"
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(to bottom, var(--color-void) 0%, var(--color-charcoal) 46%, var(--color-rule) 76%, var(--color-void) 100%)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(70% 55% at 58% 42%, color-mix(in srgb, var(--color-lime) 12%, transparent) 0%, transparent 70%)",
        }}
      />

      <svg
        viewBox="0 0 800 600"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full"
      >
        {/* Stars and birds: small, crisp details the "before" layer loses. */}
        <g fill="var(--color-cream)" opacity="0.5">
          {STARS.map(([cx, cy, r]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />
          ))}
        </g>
        <g
          fill="none"
          stroke="var(--color-cream)"
          strokeWidth="1.3"
          strokeLinecap="round"
          opacity="0.6"
        >
          <path d="M528 140c5-5 10-5 15 0 5-5 10-5 15 0" />
          <path d="M566 168c4-4 8-4 12 0 4-4 8-4 12 0" />
        </g>

        {/* Low sun. */}
        <circle cx="470" cy="224" r="80" fill="var(--color-lime)" />

        {/* Distant ridge. */}
        <path
          d="M0 350 64 326 122 338 198 300 268 334 338 310 402 330 468 288 534 320 596 302 660 330 724 308 800 328V600H0Z"
          fill="var(--color-charcoal)"
          opacity="0.92"
        />
        <path
          d="M0 350 64 326 122 338 198 300 268 334 338 310 402 330 468 288 534 320 596 302 660 330 724 308 800 328"
          fill="none"
          stroke="var(--color-sage)"
          strokeOpacity="0.28"
          strokeWidth="1.2"
        />

        {/* Near ridge and lake. */}
        <path
          d="M0 392 84 362 152 382 232 344 306 378 392 356 468 392 552 360 628 388 708 362 800 386V600H0Z"
          fill="var(--color-void)"
        />
        <path
          d="M0 392 84 362 152 382 232 344 306 378 392 356 468 392 552 360 628 388 708 362 800 386"
          fill="none"
          stroke="var(--color-sage)"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <rect
          x="0"
          y="392"
          width="800"
          height="208"
          fill="var(--color-void)"
        />
        <path
          d="M0 392H800"
          stroke="var(--color-rule)"
          strokeWidth="1"
          opacity="0.7"
        />

        {/* Sun reflection and ripples. */}
        <g fill="var(--color-lime)">
          {REFLECTION.map(([x, y, width, height, opacity]) => (
            <rect
              key={y}
              x={x}
              y={y}
              width={width}
              height={height}
              rx={height / 2}
              opacity={opacity}
            />
          ))}
        </g>
        <g
          stroke="var(--color-sage)"
          strokeOpacity="0.24"
          strokeWidth="1"
          strokeLinecap="round"
        >
          {WATER_LINES.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>

        {/* Small rowboat. */}
        <g
          fill="var(--color-void)"
          stroke="var(--color-sage)"
          strokeOpacity="0.4"
          strokeWidth="0.9"
        >
          <path d="M640 452c10 6 34 6 48 0-6 8-14 10-24 10s-18-2-24-10Z" />
          <path
            d="M664 452v-15M657 438h14"
            fill="none"
            strokeLinecap="round"
          />
        </g>

        {/* Foreground shore and trees. */}
        <path
          d="M0 486c48-20 102-20 150-8 46 12 94 12 142 2V600H0Z"
          fill="var(--color-void)"
        />
        <path
          d="M0 486c48-20 102-20 150-8 46 12 94 12 142 2"
          fill="none"
          stroke="var(--color-sage)"
          strokeOpacity="0.26"
          strokeWidth="1.2"
        />

        {/* A tiny orange tent: the one warm accent in the scene. */}
        <g>
          <path d="M132 478 166 432 200 478Z" fill="var(--color-orange)" />
          <path
            d="M166 432 166 478 188 478Z"
            fill="var(--color-void)"
            opacity="0.55"
          />
          <path
            d="M166 432 162 420"
            stroke="var(--color-cream)"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          <path
            d="m134 473-16 7M198 473l16 7"
            stroke="var(--color-cream)"
            strokeOpacity="0.25"
            strokeWidth="0.8"
          />
          <circle cx="154" cy="470" r="2.2" fill="var(--color-lime)" />
        </g>

        <g
          fill="var(--color-void)"
          stroke="var(--color-sage)"
          strokeOpacity="0.16"
          strokeWidth="1"
        >
          <path d={pinePath(42, 372, 190, 44)} />
          <path d={pinePath(94, 414, 158, 37)} />
          <path d={pinePath(756, 386, 184, 42)} />
          <path d={pinePath(794, 424, 150, 33)} />
        </g>
      </svg>

      {/* Vignette. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 100% at 50% 45%, transparent 52%, color-mix(in srgb, var(--color-void) 75%, transparent) 100%)",
        }}
      />
    </div>
  );
}
