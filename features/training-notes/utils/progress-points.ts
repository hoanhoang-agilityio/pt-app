import type {
  ProgressKind,
  ProgressMetric,
  ProgressSession,
} from "@/features/training-notes/types/exercise-progress";
import { getPrimaryMetric } from "@/features/training-notes/utils/exercise-progress";

// The chart metrics an exercise offers, the default first: heaviest kg, then
// the estimated 1RM and reps for weighted ones.
export type ChartMetric = ProgressMetric | "e1rm";

export const CHART_METRICS: Record<ProgressKind, readonly ChartMetric[]> = {
  weighted: ["kg", "e1rm", "reps"],
  bodyweight: ["reps"],
  timed: ["sec"],
};

export interface ProgressChartPoint {
  // The session's id: two sessions on one day stay apart.
  id: string;
  date: string;
  value: number;
  // A record on the chart's own metric.
  isPr: boolean;
  pr: ProgressMetric | null;
  prDelta: number;
}

const getSessionValue = (session: ProgressSession, metric: ChartMetric) =>
  metric === "kg"
    ? session.kg
    : metric === "e1rm"
      ? session.e1rm
      : metric === "reps"
        ? session.reps
        : session.seconds;

// One point per session that has a value for the metric (a 15-rep set has no
// estimate, a bodyweight set no kg). Records are flagged only on the exercise's
// primary metric.
export const buildChartPoints = (
  sessions: readonly ProgressSession[],
  metric: ChartMetric,
  kind: ProgressKind,
): ProgressChartPoint[] =>
  sessions.flatMap((session) => {
    const value = getSessionValue(session, metric);

    return value === null
      ? []
      : [
          {
            id: session.id,
            date: session.date,
            value,
            isPr: session.pr !== null && metric === getPrimaryMetric(kind),
            pr: session.pr,
            prDelta: session.prDelta,
          },
        ];
  });
