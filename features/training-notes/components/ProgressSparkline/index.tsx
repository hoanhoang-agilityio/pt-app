import { sparkPoints } from "@/features/training-notes/utils/progress-chart";
import { cn } from "@/utils/cn";

const WIDTH = 72;
const HEIGHT = 28;
const DOT_RADIUS = 2.5;

interface ProgressSparklineProps {
  values: readonly number[];
  className?: string;
}

// A tiny trend line (72 x 28) in the current text colour. Decorative: the row
// that holds it already says the numbers.
export const ProgressSparkline = ({
  values,
  className,
}: ProgressSparklineProps) => {
  const points = sparkPoints(values, WIDTH, HEIGHT, DOT_RADIUS + 1);
  const last = points.at(-1);

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      aria-hidden
      className={cn("shrink-0 overflow-visible", className)}
    >
      {points.length > 1 && (
        <polyline
          points={points.map((point) => `${point.x},${point.y}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {last && (
        <circle cx={last.x} cy={last.y} r={DOT_RADIUS} fill="currentColor" />
      )}
    </svg>
  );
};
