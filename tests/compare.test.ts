import { describe, expect, it } from "vitest";
import {
  COMPARE_DEFAULT,
  adjustComparePosition,
  clampPercent,
  formatCompareValue,
  positionFromClientX,
} from "../lib/compare";

describe("clampPercent", () => {
  it("clamps values to 0..100", () => {
    expect(clampPercent(-10)).toBe(0);
    expect(clampPercent(140)).toBe(100);
    expect(clampPercent(56)).toBe(56);
  });

  it("falls back to the default for non-finite input", () => {
    expect(clampPercent(Number.NaN)).toBe(COMPARE_DEFAULT);
    expect(clampPercent(Number.POSITIVE_INFINITY)).toBe(COMPARE_DEFAULT);
  });
});

describe("positionFromClientX", () => {
  it("maps a pointer position into a percentage of the track", () => {
    expect(positionFromClientX(150, 100, 200)).toBe(25);
    expect(positionFromClientX(100, 100, 200)).toBe(0);
    expect(positionFromClientX(500, 100, 200)).toBe(100);
  });

  it("returns the default when the track has no measurable width", () => {
    expect(positionFromClientX(150, 100, 0)).toBe(COMPARE_DEFAULT);
    expect(positionFromClientX(150, 100, -20)).toBe(COMPARE_DEFAULT);
  });
});

describe("adjustComparePosition", () => {
  it("nudges by 2% and 10% with the arrow keys", () => {
    expect(adjustComparePosition("ArrowLeft", 50)).toBe(48);
    expect(adjustComparePosition("ArrowRight", 50, true)).toBe(60);
    expect(adjustComparePosition("ArrowDown", 50)).toBe(48);
    expect(adjustComparePosition("ArrowUp", 50)).toBe(52);
  });

  it("supports Home and End and never escapes the bounds", () => {
    expect(adjustComparePosition("Home", 65)).toBe(0);
    expect(adjustComparePosition("End", 65)).toBe(100);
    expect(adjustComparePosition("ArrowRight", 99)).toBe(100);
    expect(adjustComparePosition("ArrowLeft", 1)).toBe(0);
  });

  it("ignores unrelated keys", () => {
    expect(adjustComparePosition("Enter", 50)).toBeNull();
  });
});

describe("formatCompareValue", () => {
  it("rounds and describes the visible original share", () => {
    expect(formatCompareValue(56.4)).toBe("56% video asli terlihat");
    expect(formatCompareValue(-4)).toBe("0% video asli terlihat");
    expect(formatCompareValue(300)).toBe("100% video asli terlihat");
  });
});
