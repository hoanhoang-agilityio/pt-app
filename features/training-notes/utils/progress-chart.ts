// Geometry for the progress charts. Pure, so a native chart can reuse it.

export interface ChartPoint {
  x: number;
  y: number;
}

// Points are spaced evenly by session order, not by days between sessions.
// The y range is the data's own range (not zero based) with a small margin; a
// flat series sits in the middle.
export const sparkPoints = (
  values: readonly number[],
  width: number,
  height: number,
  padding = 3,
): ChartPoint[] => {
  if (values.length === 0) {
    return [];
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2;

  return values.map((value, index) => ({
    x:
      values.length === 1
        ? width / 2
        : padding + (index / (values.length - 1)) * innerWidth,
    y:
      span === 0
        ? height / 2
        : padding + (1 - (value - min) / span) * innerHeight,
  }));
};

// A step of 1, 2, 2.5 or 5 times a power of ten.
const niceStep = (rough: number) => {
  const power = 10 ** Math.floor(Math.log10(rough));
  // Rounded so 0.2 / 0.1 is 2, not 2.0000000000000004.
  const fraction = Math.round((rough / power) * 1e6) / 1e6;
  const factor =
    fraction <= 1
      ? 1
      : fraction <= 2
        ? 2
        : fraction <= 2.5
          ? 2.5
          : fraction <= 5
            ? 5
            : 10;

  return factor * power;
};

export interface ChartScale {
  min: number;
  max: number;
  ticks: number[];
}

// Axis for a series: round tick values around the data, about `tickCount` of
// them. One value (or a flat series) still gets a range to draw in.
export const buildChartScale = (
  values: readonly number[],
  tickCount = 4,
): ChartScale => {
  if (values.length === 0) {
    return { min: 0, max: 1, ticks: [0, 1] };
  }
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || Math.max(Math.abs(high) * 0.2, 1);
  const step = niceStep(span / Math.max(tickCount - 1, 1));
  const min = Math.floor((low - (high === low ? span / 2 : 0)) / step) * step;
  const max = Math.ceil((high + (high === low ? span / 2 : 0)) / step) * step;
  const ticks: number[] = [];

  for (let tick = min; tick <= max + step / 2; tick += step) {
    // Rounded so 0.1 + 0.2 style drift never reaches the labels.
    ticks.push(Math.round(tick * 1000) / 1000);
  }
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
};

// Maps a value to a y in a plot area (top at `max`).
export const scaleY = (
  value: number,
  scale: ChartScale,
  top: number,
  bottom: number,
) =>
  scale.max === scale.min
    ? (top + bottom) / 2
    : bottom - ((value - scale.min) / (scale.max - scale.min)) * (bottom - top);

// X of the index-th of `count` evenly spaced points; one point sits in the
// middle.
export const scaleX = (
  index: number,
  count: number,
  left: number,
  right: number,
) =>
  count <= 1
    ? (left + right) / 2
    : left + (index / (count - 1)) * (right - left);

// The index of the point nearest to x.
export const nearestIndex = (
  x: number,
  count: number,
  left: number,
  right: number,
): number => {
  if (count <= 1) {
    return 0;
  }
  const ratio = (x - left) / (right - left);

  return Math.min(count - 1, Math.max(0, Math.round(ratio * (count - 1))));
};
