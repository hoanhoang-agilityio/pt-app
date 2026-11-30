import type { MuscleKey } from "@/features/exercise-library/constants/muscles";

export type ProgressRange = "4w" | "3m" | "all";

// What the exercise is measured in: weighted reps (kg), bodyweight reps, or
// held seconds.
export type ProgressKind = "weighted" | "bodyweight" | "timed";

export type ProgressMetric = "kg" | "reps" | "sec";

// Where the exercise name came from: a built-in library exercise, one of the
// admin's custom exercises, or free text.
export type ProgressSource = "builtin" | "custom" | "free";

export interface ProgressSet {
  unit: "reps" | "seconds";
  reps: number | null;
  seconds: number | null;
  weightKg: number | null;
}

// One exercise row of one note. Two notes on the same day are two sessions.
export interface ProgressSession {
  // `${noteId}-${itemIndex}`
  id: string;
  // "YYYY-MM-DD"
  date: string;
  sets: ProgressSet[];
  // Index into `sets` of the best set; -1 when there is none.
  bestSetIndex: number;
  // Heaviest weight of the session's rep sets; null without weight.
  kg: number | null;
  // Most reps of one set (0 for a timed exercise).
  reps: number;
  // Estimated one-rep max, rounded to 0.5 kg; null without a usable set.
  e1rm: number | null;
  // Longest hold (0 for a rep exercise).
  seconds: number;
  pr: ProgressMetric | null;
  // Gain over the previous record when `pr` is set, else 0.
  prDelta: number;
}

export interface ProgressRecords {
  heaviest: { kg: number; reps: number; date: string } | null;
  mostReps: { reps: number; kg: number | null; date: string } | null;
  e1rm: { value: number; kg: number; reps: number; date: string } | null;
  longestHold: { seconds: number; date: string } | null;
  // Sessions of the whole history, not only the range.
  sessions: number;
}

export interface ExerciseProgressSummary {
  // `exercise_ref` when linked, else the normalized name.
  key: string;
  // Name saved on the latest note.
  name: string;
  kind: ProgressKind;
  source: ProgressSource;
  // Primary muscles of the linked exercise (latest note); [] without a link.
  muscles: MuscleKey[];
  sessionsInRange: number;
  // Best set inside the range; null when the range has no session.
  best: {
    kg: number | null;
    reps: number | null;
    seconds: number | null;
  } | null;
  // null when the range has no session. `delta` null means "new" (< 2 sessions).
  trend: {
    metric: ProgressMetric;
    current: number;
    delta: number | null;
  } | null;
  // Primary metric per session in the range, oldest first.
  spark: number[];
  // Latest record set in the last 14 days, else null.
  recentPr: { date: string; kind: ProgressMetric; delta: number } | null;
  // Date of the latest session of the whole history.
  lastDate: string;
}

export interface ExerciseProgress extends ExerciseProgressSummary {
  // Sessions inside the range, oldest first.
  sessions: ProgressSession[];
  // Over the whole history.
  records: ProgressRecords;
}
