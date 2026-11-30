import type { MuscleKey } from "@/features/exercise-library/constants/muscles";
import { parseExerciseRef } from "@/features/exercise-library/utils/exercise-ref";
import type {
  ExerciseProgress,
  ExerciseProgressSummary,
  ProgressKind,
  ProgressMetric,
  ProgressRange,
  ProgressRecords,
  ProgressSession,
  ProgressSet,
  ProgressSource,
} from "@/features/training-notes/types/exercise-progress";
import type {
  TrainingNote,
  TrainingNoteItem,
  TrainingNoteSet,
} from "@/features/training-notes/types/training-note";
import { normalizeName } from "@/utils/name";
import { addDays } from "@/utils/week";

// A range covers today and the days before it: 4 weeks is today - 27.
const RANGE_DAYS: Record<Exclude<ProgressRange, "all">, number> = {
  "4w": 28,
  "3m": 90,
};

// A record counts as "new" for this many days, today included.
export const RECENT_PR_DAYS = 14;

export const PROGRESS_RANGES = ["4w", "3m", "all"] as const;
export const DEFAULT_PROGRESS_RANGE: ProgressRange = "3m";

// Epley. Above 12 reps the formula is too far off, so no estimate.
export const estimateOneRepMax = (kg: number, reps: number): number | null =>
  kg > 0 && reps >= 1 && reps <= 12 ? kg * (1 + reps / 30) : null;

const roundHalf = (value: number) => Math.round(value * 2) / 2;

// The grouping key of an exercise: its library ref when linked, else the
// name trimmed, lower-cased (accents kept) and with spaces collapsed.
export const getExerciseKey = (ref: string | null, name: string): string =>
  ref ?? normalizeName(name).toLocaleLowerCase("vi");

const getSource = (ref: string | null): ProgressSource => {
  const parsed = parseExerciseRef(ref);

  if (parsed === null) {
    return "free";
  }
  return parsed.kind === "builtin" ? "builtin" : "custom";
};

// The first date a range includes; null for "all".
export const getRangeStart = (
  range: ProgressRange,
  today: string,
): string | null =>
  range === "all" ? null : addDays(today, -(RANGE_DAYS[range] - 1));

interface RawSession {
  noteId: number;
  itemIndex: number;
  date: string;
  item: TrainingNoteItem;
}

const hasWeight = (weightKg: number | null): weightKg is number =>
  weightKg !== null && weightKg > 0;

const toProgressSet = (set: TrainingNoteItem["sets"][number]): ProgressSet => ({
  unit: set.unit,
  reps: set.reps,
  seconds: set.durationSec,
  weightKg: set.weightKg,
});

// A rep set carries something to measure: reps, or a weight alone.
const isRepSet = (set: ProgressSet) =>
  set.unit === "reps" && (set.reps !== null || hasWeight(set.weightKg));

const isTimedSet = (set: ProgressSet) =>
  set.unit === "seconds" && set.seconds !== null;

// True when some set holds something the stats can measure, so the exercise
// has a progress page to open.
export const hasMeasurableSet = (sets: readonly TrainingNoteSet[]): boolean =>
  sets.some((set) => {
    const progressSet = toProgressSet(set);

    return isRepSet(progressSet) || isTimedSet(progressSet);
  });

const getKind = (sessions: ProgressSet[][]): ProgressKind => {
  const sets = sessions.flat();

  if (sets.some(isRepSet)) {
    return sets.some((set) => isRepSet(set) && hasWeight(set.weightKg))
      ? "weighted"
      : "bodyweight";
  }
  return "timed";
};

// The metrics of one session, before records are known.
const measure = (
  sets: ProgressSet[],
  kind: ProgressKind,
): Omit<ProgressSession, "id" | "date" | "pr" | "prDelta"> => {
  if (kind === "timed") {
    const seconds = Math.max(
      0,
      ...sets.filter(isTimedSet).map((set) => set.seconds ?? 0),
    );

    return {
      sets,
      bestSetIndex: sets.findIndex(
        (set) => isTimedSet(set) && set.seconds === seconds,
      ),
      kg: null,
      reps: 0,
      e1rm: null,
      seconds,
    };
  }
  const repSets = sets.filter(isRepSet);
  const kgs = repSets.flatMap((set) =>
    hasWeight(set.weightKg) ? [set.weightKg] : [],
  );
  const kg = kgs.length > 0 ? Math.max(...kgs) : null;
  const reps = Math.max(0, ...repSets.map((set) => set.reps ?? 0));
  const estimates = repSets.flatMap((set) => {
    const value =
      hasWeight(set.weightKg) && set.reps !== null
        ? estimateOneRepMax(set.weightKg, set.reps)
        : null;

    return value === null ? [] : [value];
  });
  // Heaviest set; a tie goes to more reps. Without weight, the most reps.
  let bestSetIndex = -1;

  sets.forEach((set, index) => {
    if (!isRepSet(set)) {
      return;
    }
    const best = sets[bestSetIndex];

    if (
      best === undefined ||
      (set.weightKg ?? 0) > (best.weightKg ?? 0) ||
      ((set.weightKg ?? 0) === (best.weightKg ?? 0) &&
        (set.reps ?? 0) > (best.reps ?? 0))
    ) {
      bestSetIndex = index;
    }
  });
  return {
    sets,
    bestSetIndex,
    kg,
    reps,
    e1rm: estimates.length > 0 ? roundHalf(Math.max(...estimates)) : null,
    seconds: 0,
  };
};

export const getPrimaryMetric = (kind: ProgressKind): ProgressMetric =>
  kind === "weighted" ? "kg" : kind === "bodyweight" ? "reps" : "sec";

// The session's number for the exercise's main metric; null when it has none
// (a weighted exercise done without weight), so it is left out of charts,
// trend and best instead of counting as 0.
const getPrimaryValue = (
  session: ProgressSession,
  kind: ProgressKind,
): number | null =>
  kind === "weighted"
    ? session.kg
    : kind === "bodyweight"
      ? session.reps
      : session.seconds;

// Walks the sessions oldest first and marks the ones that beat the history
// before them. The first session is never a record.
const markRecords = (
  sessions: ProgressSession[],
  kind: ProgressKind,
): ProgressSession[] => {
  let bestKg: number | null = null;
  let bestReps: number | null = null;
  let bestSeconds: number | null = null;
  // Best reps seen at each weight, for "more reps at the same kg".
  const repsAtKg = new Map<number, number>();
  let isFirst = true;

  return sessions.map((session) => {
    let pr: ProgressMetric | null = null;
    let prDelta = 0;

    if (!isFirst) {
      if (kind === "weighted") {
        // Only against a kg done before: the first weighted session after
        // bodyweight-only ones has nothing to beat.
        if (session.kg !== null && bestKg !== null && session.kg > bestKg) {
          pr = "kg";
          prDelta = session.kg - bestKg;
        } else {
          for (const set of session.sets) {
            const before =
              isRepSet(set) && hasWeight(set.weightKg)
                ? repsAtKg.get(set.weightKg)
                : undefined;
            const gain = before === undefined ? 0 : (set.reps ?? 0) - before;

            if (gain > prDelta) {
              pr = "reps";
              prDelta = gain;
            }
          }
        }
      } else if (kind === "bodyweight") {
        if (bestReps !== null && session.reps > bestReps) {
          pr = "reps";
          prDelta = session.reps - bestReps;
        }
      } else if (bestSeconds !== null && session.seconds > bestSeconds) {
        pr = "sec";
        prDelta = session.seconds - bestSeconds;
      }
    }
    isFirst = false;
    if (session.kg !== null) {
      bestKg = Math.max(bestKg ?? 0, session.kg);
    }
    bestReps = Math.max(bestReps ?? 0, session.reps);
    bestSeconds = Math.max(bestSeconds ?? 0, session.seconds);
    for (const set of session.sets) {
      if (isRepSet(set) && hasWeight(set.weightKg)) {
        repsAtKg.set(
          set.weightKg,
          Math.max(repsAtKg.get(set.weightKg) ?? 0, set.reps ?? 0),
        );
      }
    }
    return { ...session, pr, prDelta };
  });
};

const getRecords = (
  sessions: ProgressSession[],
  kind: ProgressKind,
): ProgressRecords => {
  let heaviest: ProgressRecords["heaviest"] = null;
  let mostReps: ProgressRecords["mostReps"] = null;
  let e1rm: ProgressRecords["e1rm"] = null;
  let longestHold: ProgressRecords["longestHold"] = null;

  for (const session of sessions) {
    const best = session.sets[session.bestSetIndex];

    if (kind === "timed") {
      if (longestHold === null || session.seconds > longestHold.seconds) {
        longestHold = { seconds: session.seconds, date: session.date };
      }
      continue;
    }
    if (session.kg !== null) {
      const reps = best?.reps ?? 0;

      if (
        heaviest === null ||
        session.kg > heaviest.kg ||
        (session.kg === heaviest.kg && reps > heaviest.reps)
      ) {
        heaviest = { kg: session.kg, reps, date: session.date };
      }
    }
    if (mostReps === null || session.reps > mostReps.reps) {
      mostReps = {
        reps: session.reps,
        kg:
          session.sets.find((set) => isRepSet(set) && set.reps === session.reps)
            ?.weightKg ?? null,
        date: session.date,
      };
    }
    if (session.e1rm !== null && (e1rm === null || session.e1rm > e1rm.value)) {
      const source = session.sets.find(
        (set) =>
          hasWeight(set.weightKg) &&
          set.reps !== null &&
          estimateOneRepMax(set.weightKg, set.reps) !== null &&
          roundHalf(estimateOneRepMax(set.weightKg, set.reps) ?? 0) ===
            session.e1rm,
      );

      e1rm = {
        value: session.e1rm,
        kg: source?.weightKg ?? 0,
        reps: source?.reps ?? 0,
        date: session.date,
      };
    }
  }
  return { heaviest, mostReps, e1rm, longestHold, sessions: sessions.length };
};

const valuesOf = (sessions: ProgressSession[], kind: ProgressKind) =>
  sessions.flatMap((session) => {
    const value = getPrimaryValue(session, kind);

    return value === null ? [] : [value];
  });

const bestOf = (
  sessions: ProgressSession[],
  kind: ProgressKind,
): number | null => {
  const values = valuesOf(sessions, kind);

  return values.length === 0 ? null : Math.max(...values);
};

const getTrend = (
  inRange: ProgressSession[],
  previous: ProgressSession[],
  kind: ProgressKind,
): ExerciseProgressSummary["trend"] => {
  const values = valuesOf(inRange, kind);
  const current = bestOf(inRange, kind);

  if (current === null) {
    return null;
  }
  const metric = getPrimaryMetric(kind);

  if (values.length < 2) {
    return { metric, current, delta: null };
  }
  // Against the previous period of the same length; without a session there,
  // against the first session of the range.
  const base = bestOf(previous, kind) ?? values[0];

  return { metric, current, delta: current - base };
};

const getBest = (
  inRange: ProgressSession[],
  kind: ProgressKind,
): ExerciseProgressSummary["best"] => {
  const top = bestOf(inRange, kind);

  if (top === null) {
    return null;
  }
  if (kind === "timed") {
    return { kg: null, reps: null, seconds: top };
  }
  if (kind === "bodyweight") {
    return { kg: null, reps: top, seconds: null };
  }
  const reps = Math.max(
    0,
    ...inRange
      .filter((session) => session.kg === top)
      .map((session) => session.sets[session.bestSetIndex]?.reps ?? 0),
  );

  return { kg: top, reps, seconds: null };
};

interface ComputeOptions {
  range: ProgressRange;
  // "YYYY-MM-DD" in the app time zone.
  today: string;
}

// Progress of every exercise in the notes: sessions, records, trend. Pure:
// the caller passes the whole history (sets already expanded from the legacy
// columns); records are judged against all of it, then cut to the range.
// Notes dated after today are ignored. Newest exercise first.
export const computeExerciseProgress = (
  notes: readonly TrainingNote[],
  { range, today }: ComputeOptions,
): ExerciseProgress[] => {
  const groups = new Map<string, RawSession[]>();

  for (const note of notes) {
    if (note.date > today) {
      continue;
    }
    note.items.forEach((item, itemIndex) => {
      const key = getExerciseKey(item.exerciseRef, item.exerciseName);

      if (key === "") {
        return;
      }
      const raw = { noteId: note.id, itemIndex, date: note.date, item };

      groups.set(key, [...(groups.get(key) ?? []), raw]);
    });
  }
  const rangeStart = getRangeStart(range, today);
  const previousStart =
    range === "all" ? null : addDays(today, -(RANGE_DAYS[range] * 2 - 1));
  const result: ExerciseProgress[] = [];

  for (const [key, group] of groups) {
    const ordered = [...group].sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.noteId - b.noteId ||
        a.itemIndex - b.itemIndex,
    );
    const setLists = ordered.map(({ item }) => item.sets.map(toProgressSet));
    const kind = getKind(setLists);
    const measured = ordered.flatMap((raw, index) => {
      const metrics = measure(setLists[index], kind);
      const isEmpty =
        kind === "timed"
          ? !metrics.sets.some(isTimedSet)
          : !metrics.sets.some(isRepSet);

      return isEmpty
        ? []
        : [
            {
              id: `${raw.noteId}-${raw.itemIndex}`,
              date: raw.date,
              pr: null,
              prDelta: 0,
              ...metrics,
            },
          ];
    });

    if (measured.length === 0) {
      continue;
    }
    const sessions = markRecords(measured, kind);
    const inRange = sessions.filter(
      (session) => rangeStart === null || session.date >= rangeStart,
    );
    const previous = sessions.filter(
      (session) =>
        previousStart !== null &&
        rangeStart !== null &&
        session.date >= previousStart &&
        session.date < rangeStart,
    );
    const latest = ordered[ordered.length - 1].item;
    const recentFrom = addDays(today, -(RECENT_PR_DAYS - 1));
    const lastPr = [...sessions].reverse().find((session) => session.pr);
    const muscles: MuscleKey[] =
      [...ordered].reverse().find(({ item }) => item.muscles !== null)?.item
        .muscles?.primary ?? [];

    result.push({
      key,
      name: normalizeName(latest.exerciseName),
      kind,
      source: getSource(latest.exerciseRef),
      muscles,
      sessionsInRange: inRange.length,
      best: getBest(inRange, kind),
      trend: getTrend(inRange, previous, kind),
      spark: valuesOf(inRange, kind),
      recentPr:
        lastPr?.pr && lastPr.date >= recentFrom
          ? { date: lastPr.date, kind: lastPr.pr, delta: lastPr.prDelta }
          : null,
      lastDate: sessions[sessions.length - 1].date,
      sessions: inRange,
      records: getRecords(sessions, kind),
    });
  }
  return result.sort(
    (a, b) =>
      b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name),
  );
};

export const toProgressSummary = (
  progress: ExerciseProgress,
): ExerciseProgressSummary => ({
  key: progress.key,
  name: progress.name,
  kind: progress.kind,
  source: progress.source,
  muscles: progress.muscles,
  sessionsInRange: progress.sessionsInRange,
  best: progress.best,
  trend: progress.trend,
  spark: progress.spark,
  recentPr: progress.recentPr,
  lastDate: progress.lastDate,
});

// The exercise for a key from a URL: an exact match on the group key only, so
// a link never lands on a different group of the same name. A typed name is
// normalized first; a library ref is taken as it is.
export const findExerciseProgress = (
  all: readonly ExerciseProgress[],
  key: string,
): ExerciseProgress | null => {
  const wanted = parseExerciseRef(key) ? key : getExerciseKey(null, key);

  return all.find((entry) => entry.key === wanted) ?? null;
};
