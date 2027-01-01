export const COMPARE_MIN = 0;
export const COMPARE_MAX = 100;
export const COMPARE_DEFAULT = 56;

export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return COMPARE_DEFAULT;
  return Math.min(COMPARE_MAX, Math.max(COMPARE_MIN, value));
}

export function positionFromClientX(
  clientX: number,
  left: number,
  width: number,
): number {
  if (!Number.isFinite(clientX) || !Number.isFinite(left) || width <= 0) {
    return COMPARE_DEFAULT;
  }
  return clampPercent(((clientX - left) / width) * 100);
}

export function adjustComparePosition(
  key: string,
  current: number,
  shiftKey = false,
): number | null {
  const step = shiftKey ? 10 : 2;
  const safe = clampPercent(current);

  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return clampPercent(safe - step);
    case "ArrowRight":
    case "ArrowUp":
      return clampPercent(safe + step);
    case "Home":
      return COMPARE_MIN;
    case "End":
      return COMPARE_MAX;
    default:
      return null;
  }
}

export function formatCompareValue(value: number): string {
  return `${Math.round(clampPercent(value))}% video asli terlihat`;
}
