"use client";

import { useFormatter } from "next-intl";
import { type KeyboardEvent, type PointerEvent, useState } from "react";

import { PrBadge } from "@/features/training-notes/components/PrBadge";
import {
  buildChartScale,
  nearestIndex,
  scaleX,
  scaleY,
} from "@/features/training-notes/utils/progress-chart";
import type { ProgressChartPoint } from "@/features/training-notes/utils/progress-points";

interface ProgressChartProps {
  // Oldest first; spaced evenly, not by days between them.
  points: readonly ProgressChartPoint[];
  ariaLabel: string;
  formatValue: (value: number) => string;
  formatDate: (date: string) => string;
  // Text of the record badge shown for a record point.
  getGain?: (point: ProgressChartPoint) => string | undefined;
}

const WIDTH = 320;
const HEIGHT = 190;
const LEFT = 40;
const RIGHT = 14;
const TOP = 14;
const BOTTOM = 160;

// A hand-drawn line chart. Tap or drag to read a point, or use the arrow keys
// when it has focus. The readout above the plot says the value and date.
export const ProgressChart = ({
  points,
  ariaLabel,
  formatValue,
  formatDate,
  getGain,
}: ProgressChartProps) => {
  const format = useFormatter();
  const [picked, setPicked] = useState<number | null>(null);
  const count = points.length;
  const active = Math.min(picked ?? count - 1, count - 1);
  const scale = buildChartScale(points.map((point) => point.value));
  const coords = points.map((point, index) => ({
    x: scaleX(index, count, LEFT, WIDTH - RIGHT),
    y: scaleY(point.value, scale, TOP, BOTTOM),
  }));
  const current = points[active];

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * WIDTH;

    setPicked(nearestIndex(x, count, LEFT, WIDTH - RIGHT));
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const step =
      event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;

    if (step !== 0) {
      event.preventDefault();
      setPicked(Math.min(count - 1, Math.max(0, active + step)));
    }
  };

  if (!current) {
    return null;
  }
  return (
    <div className="space-y-2">
      <p
        aria-live="polite"
        className="flex min-h-7 items-center gap-2 text-sm text-muted tabular-nums"
      >
        <span className="text-2xl font-bold text-fg">
          {formatValue(current.value)}
        </span>
        <span>{formatDate(current.date)}</span>
        {current.isPr && <PrBadge gain={getGain?.(current)} />}
      </p>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        tabIndex={0}
        aria-label={ariaLabel}
        className="block w-full touch-pan-y rounded-lg select-none focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none"
        onPointerDown={pick}
        onPointerMove={(event) => {
          if (event.buttons > 0 || event.pointerType === "mouse") {
            pick(event);
          }
        }}
        onKeyDown={onKeyDown}
      >
        {scale.ticks.map((tick) => {
          const y = scaleY(tick, scale, TOP, BOTTOM);

          return (
            <g key={tick}>
              <line
                x1={LEFT}
                x2={WIDTH - RIGHT}
                y1={y}
                y2={y}
                className="stroke-line"
                strokeWidth={1}
              />
              <text
                x={LEFT - 6}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-muted text-[10px] tabular-nums"
              >
                {format.number(tick)}
              </text>
            </g>
          );
        })}
        {count > 1 && (
          <polyline
            points={coords.map((point) => `${point.x},${point.y}`).join(" ")}
            fill="none"
            className="stroke-accent"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        <line
          x1={coords[active].x}
          x2={coords[active].x}
          y1={TOP}
          y2={BOTTOM}
          className="stroke-accent/40"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
        {coords.map((point, index) => (
          <circle
            key={index}
            cx={point.x}
            cy={point.y}
            r={index === active ? 6 : points[index].isPr ? 5 : 3.5}
            className={
              points[index].isPr || index === active
                ? "fill-accent stroke-surface"
                : "fill-surface stroke-accent"
            }
            strokeWidth={2}
          />
        ))}
        <text
          x={LEFT}
          y={HEIGHT - 6}
          textAnchor="start"
          className="fill-muted text-[10px] tabular-nums"
        >
          {formatDate(points[0].date)}
        </text>
        {count > 1 && (
          <text
            x={WIDTH - RIGHT}
            y={HEIGHT - 6}
            textAnchor="end"
            className="fill-muted text-[10px] tabular-nums"
          >
            {formatDate(points[count - 1].date)}
          </text>
        )}
      </svg>
    </div>
  );
};
