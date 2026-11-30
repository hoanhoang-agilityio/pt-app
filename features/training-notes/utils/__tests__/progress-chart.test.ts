import { describe, expect, it } from "vitest";

import {
  buildChartScale,
  nearestIndex,
  scaleX,
  scaleY,
  sparkPoints,
} from "@/features/training-notes/utils/progress-chart";

describe("sparkPoints", () => {
  it("spreads points evenly and puts the highest value at the top", () => {
    expect(sparkPoints([10, 20, 30], 72, 28, 4)).toEqual([
      { x: 4, y: 24 },
      { x: 36, y: 14 },
      { x: 68, y: 4 },
    ]);
  });

  it("draws a flat series in the middle and one value centred", () => {
    expect(sparkPoints([5, 5, 5], 72, 28).map((point) => point.y)).toEqual([
      14, 14, 14,
    ]);
    expect(sparkPoints([5], 72, 28)).toEqual([{ x: 36, y: 14 }]);
  });

  it("is empty without values", () => {
    expect(sparkPoints([], 72, 28)).toEqual([]);
  });
});

describe("buildChartScale", () => {
  it("rounds the range to nice ticks around the data", () => {
    expect(buildChartScale([45, 50, 60], 4)).toEqual({
      min: 45,
      max: 60,
      ticks: [45, 50, 55, 60],
    });
    expect(buildChartScale([42, 61])).toEqual({
      min: 40,
      max: 70,
      ticks: [40, 50, 60, 70],
    });
  });

  it("keeps decimals clean", () => {
    expect(buildChartScale([62.5, 65]).ticks).toEqual([62, 63, 64, 65]);
    expect(buildChartScale([0.2, 0.8]).ticks).toEqual([0.2, 0.4, 0.6, 0.8]);
  });

  it("gives a flat or single value a range to draw in", () => {
    const flat = buildChartScale([60, 60]);

    expect(flat.min).toBeLessThan(60);
    expect(flat.max).toBeGreaterThan(60);
    expect(buildChartScale([60]).ticks).toContain(60);
    expect(buildChartScale([])).toEqual({ min: 0, max: 1, ticks: [0, 1] });
  });
});

describe("scales", () => {
  const scale = { min: 40, max: 60, ticks: [40, 50, 60] };

  it("maps values to y, the max at the top", () => {
    expect(scaleY(60, scale, 10, 110)).toBe(10);
    expect(scaleY(40, scale, 10, 110)).toBe(110);
    expect(scaleY(50, scale, 10, 110)).toBe(60);
  });

  it("maps indexes to x and back to the nearest index", () => {
    expect(scaleX(0, 3, 20, 220)).toBe(20);
    expect(scaleX(1, 3, 20, 220)).toBe(120);
    expect(scaleX(0, 1, 20, 220)).toBe(120);
    expect(nearestIndex(130, 3, 20, 220)).toBe(1);
    expect(nearestIndex(-50, 3, 20, 220)).toBe(0);
    expect(nearestIndex(900, 3, 20, 220)).toBe(2);
    expect(nearestIndex(100, 1, 20, 220)).toBe(0);
  });
});
