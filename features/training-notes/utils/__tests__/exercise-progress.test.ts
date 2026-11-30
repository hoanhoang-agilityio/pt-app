import { describe, expect, it } from "vitest";

import type {
  ExerciseProgress,
  ProgressRange,
} from "@/features/training-notes/types/exercise-progress";
import type {
  TrainingNote,
  TrainingNoteItem,
  TrainingNoteSet,
} from "@/features/training-notes/types/training-note";
import {
  computeExerciseProgress,
  estimateOneRepMax,
  findExerciseProgress,
  getExerciseKey,
  getRangeStart,
  hasMeasurableSet,
  toProgressSummary,
} from "@/features/training-notes/utils/exercise-progress";
import { toItemSets } from "@/features/training-notes/utils/note-sets";

const TODAY = "2026-11-30";

// [kg, reps]; kg null for bodyweight.
type Pair = [number | null, number];

const reps = (pairs: Pair[]): TrainingNoteSet[] =>
  pairs.map(([weightKg, count], position) => ({
    position,
    unit: "reps",
    reps: count,
    durationSec: null,
    weightKg,
    note: null,
  }));

const timed = (seconds: number[]): TrainingNoteSet[] =>
  seconds.map((durationSec, position) => ({
    position,
    unit: "seconds",
    reps: null,
    durationSec,
    weightKg: null,
    note: null,
  }));

let nextId = 1;

const item = (
  name: string,
  sets: TrainingNoteSet[],
  exerciseRef: string | null = null,
  muscles: TrainingNoteItem["muscles"] = null,
): TrainingNoteItem => ({
  id: nextId++,
  position: 0,
  exerciseName: name,
  exerciseRef,
  muscles,
  note: null,
  sets,
});

const note = (
  id: number,
  date: string,
  items: TrainingNoteItem[],
): TrainingNote => ({ id, date, title: null, note: null, items });

const find = (all: ExerciseProgress[], key: string) => {
  const found = all.find((entry) => entry.key === key);

  if (!found) {
    throw new Error(`no exercise ${key}`);
  }
  return found;
};

const run = (notes: TrainingNote[], range: ProgressRange = "all") =>
  computeExerciseProgress(notes, { range, today: TODAY });

const bench = (id: number, date: string, pairs: Pair[]) =>
  note(id, date, [item("Bench Press", reps(pairs), "b:bench")]);

describe("estimateOneRepMax", () => {
  it("is Epley: 60 kg x 5 gives 70", () => {
    expect(estimateOneRepMax(60, 5)).toBe(70);
    expect(estimateOneRepMax(100, 1)).toBeCloseTo(103.33, 2);
  });

  it("skips sets over 12 reps, under 1 rep and without weight", () => {
    expect(estimateOneRepMax(60, 12)).toBe(84);
    expect(estimateOneRepMax(60, 13)).toBeNull();
    expect(estimateOneRepMax(60, 0)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
  });
});

describe("getRangeStart", () => {
  it("counts today in the range: 4 weeks is today - 27, 3 months today - 89", () => {
    expect(getRangeStart("4w", TODAY)).toBe("2026-11-03");
    expect(getRangeStart("3m", TODAY)).toBe("2026-09-02");
    expect(getRangeStart("all", TODAY)).toBeNull();
  });
});

describe("grouping", () => {
  it("merges the same ref and the same name in any case and spacing", () => {
    const all = run([
      note(1, "2026-11-01", [item("Pull-up", reps([[null, 5]]))]),
      note(2, "2026-11-08", [item("  pull-up ", reps([[null, 6]]))]),
      note(3, "2026-11-15", [item("PULL-UP", reps([[null, 7]]))]),
      note(4, "2026-11-16", [item("Pull   up", reps([[null, 9]]))]),
    ]);

    expect(all.map((entry) => entry.key)).toEqual(["pull up", "pull-up"]);
    expect(find(all, "pull-up").sessions).toHaveLength(3);
  });

  it("keeps accents and lower-cases them the Vietnamese way", () => {
    expect(getExerciseKey(null, "  Đẩy   Ngực ")).toBe("đẩy ngực");
    expect(getExerciseKey(null, "Day nguc")).toBe("day nguc");
  });

  it("uses the ref when there is one and keeps different refs apart", () => {
    const all = run([
      note(1, "2026-11-01", [
        item("Bench Press", reps([[40, 8]]), "b:bench"),
        item("Bench Press", reps([[30, 8]]), "c:7"),
        item("Bench Press", reps([[20, 8]])),
      ]),
    ]);

    expect(all.map((entry) => entry.key).sort()).toEqual([
      "b:bench",
      "bench press",
      "c:7",
    ]);
    expect(find(all, "b:bench").source).toBe("builtin");
    expect(find(all, "c:7").source).toBe("custom");
    expect(find(all, "bench press").source).toBe("free");
  });

  it("takes the display name from the latest note and keeps a deleted ref", () => {
    const all = run([
      note(1, "2026-11-01", [item("Bench", reps([[40, 8]]), "b:bench")]),
      note(2, "2026-11-09", [
        item("  Barbell   Bench Press ", reps([[45, 8]]), "b:bench"),
      ]),
    ]);

    expect(all).toHaveLength(1);
    expect(all[0].key).toBe("b:bench");
    expect(all[0].name).toBe("Barbell Bench Press");
  });

  it("finds an exercise by exact key; a typed name is normalized; a ref is not a name", () => {
    const all = run([
      note(1, "2026-11-01", [
        item("Bench Press", reps([[40, 8]])),
        item("Bench Press", reps([[40, 8]]), "c:5"),
      ]),
    ]);

    expect(findExerciseProgress(all, "bench press")?.key).toBe("bench press");
    expect(findExerciseProgress(all, "Bench  Press")?.key).toBe("bench press");
    expect(findExerciseProgress(all, "c:5")?.key).toBe("c:5");
    expect(findExerciseProgress(all, "c:6")).toBeNull();
    expect(findExerciseProgress(all, "unknown")).toBeNull();
  });

  it("takes primary muscles from the latest note that has them", () => {
    const muscles = { primary: ["chest" as const], secondary: [] };
    const all = run([
      note(1, "2026-11-01", [
        item("Bench Press", reps([[40, 8]]), "b:bench", muscles),
      ]),
      note(2, "2026-11-08", [item("Bench Press", reps([[45, 8]]), "b:bench")]),
    ]);

    expect(all[0].muscles).toEqual(["chest"]);
  });
});

describe("weighted sessions and records", () => {
  it("never marks the first session; a heavier one is a kg record with the gain", () => {
    const [bench1] = run([
      bench(1, "2026-11-01", [[45, 10]]),
      bench(2, "2026-11-08", [[50, 8]]),
      bench(3, "2026-11-15", [[60, 5]]),
    ]);

    expect(bench1.sessions.map((s) => [s.pr, s.prDelta])).toEqual([
      [null, 0],
      ["kg", 5],
      ["kg", 10],
    ]);
  });

  it("marks more reps at a kg already done, not at a kg never done", () => {
    const [result] = run([
      bench(1, "2026-11-01", [[50, 8]]),
      bench(2, "2026-11-08", [[50, 10]]),
      bench(3, "2026-11-15", [[40, 12]]),
      bench(4, "2026-11-22", [[50, 10]]),
    ]);

    expect(result.sessions.map((s) => [s.pr, s.prDelta])).toEqual([
      [null, 0],
      ["reps", 2],
      [null, 0],
      [null, 0],
    ]);
  });

  it("prefers the kg record when both hold", () => {
    const [result] = run([
      bench(1, "2026-11-01", [
        [50, 8],
        [40, 10],
      ]),
      bench(2, "2026-11-08", [
        [55, 5],
        [40, 12],
      ]),
    ]);

    expect(result.sessions[1].pr).toBe("kg");
    expect(result.sessions[1].prDelta).toBe(5);
  });

  it("a lighter session is no record and the trend drops without an error", () => {
    const [result] = run([
      bench(1, "2026-11-01", [[60, 5]]),
      bench(2, "2026-11-08", [[50, 8]]),
    ]);

    expect(result.sessions[1].pr).toBeNull();
    expect(result.trend).toEqual({ metric: "kg", current: 60, delta: 0 });
    expect(result.recentPr).toBeNull();
  });

  it("measures the best set (heaviest, then more reps), kg and reps", () => {
    const [result] = run([
      bench(1, "2026-11-01", [
        [40, 12],
        [60, 5],
        [60, 6],
        [50, 15],
      ]),
    ]);
    const session = result.sessions[0];

    expect(session.kg).toBe(60);
    expect(session.reps).toBe(15);
    expect(session.bestSetIndex).toBe(2);
    expect(result.best).toEqual({ kg: 60, reps: 6, seconds: null });
    expect(result.kind).toBe("weighted");
  });

  it("estimates 1RM from sets of 1 to 12 reps only, rounded to 0.5", () => {
    const [result] = run([
      bench(1, "2026-11-01", [
        [60, 5],
        [100, 13],
        [null, 8],
      ]),
      bench(2, "2026-11-08", [[62.5, 8]]),
    ]);

    expect(result.sessions[0].e1rm).toBe(70);
    // 62.5 * (1 + 8/30) = 79.1666...
    expect(result.sessions[1].e1rm).toBe(79);
    expect(result.records.e1rm).toEqual({
      value: 79,
      kg: 62.5,
      reps: 8,
      date: "2026-11-08",
    });
  });

  it("a bodyweight set in a weighted exercise skips kg and 1RM", () => {
    const [result] = run([
      note(1, "2026-11-01", [
        item(
          "Dip",
          reps([
            [null, 8],
            [20, 6],
          ]),
        ),
      ]),
    ]);

    expect(result.sessions[0].kg).toBe(20);
    expect(result.sessions[0].e1rm).toBe(24);
    expect(result.sessions[0].reps).toBe(8);
  });

  it("fills the records over the whole history, whatever the range", () => {
    const [result] = run(
      [bench(1, "2026-01-05", [[80, 3]]), bench(2, "2026-11-20", [[60, 8]])],
      "4w",
    );

    expect(result.sessionsInRange).toBe(1);
    expect(result.records.sessions).toBe(2);
    expect(result.records.heaviest).toEqual({
      kg: 80,
      reps: 3,
      date: "2026-01-05",
    });
    expect(result.records.mostReps).toEqual({
      reps: 8,
      kg: 60,
      date: "2026-11-20",
    });
  });

  it("judges a record in the range against sessions older than the range", () => {
    const [result] = run(
      [
        bench(1, "2026-01-05", [[80, 3]]),
        bench(2, "2026-11-20", [[70, 8]]),
        bench(3, "2026-11-27", [[85, 2]]),
      ],
      "4w",
    );

    expect(result.sessions.map((s) => [s.date, s.pr, s.prDelta])).toEqual([
      ["2026-11-20", null, 0],
      ["2026-11-27", "kg", 5],
    ]);
    expect(result.recentPr).toEqual({
      date: "2026-11-27",
      kind: "kg",
      delta: 5,
    });
  });
});

describe("bodyweight and timed exercises", () => {
  it("a bodyweight exercise records reps; kg and 1RM are null", () => {
    const [result] = run([
      note(1, "2026-11-01", [item("Pull-up", reps([[null, 5]]))]),
      note(2, "2026-11-08", [item("Pull-up", reps([[null, 8]]))]),
      note(3, "2026-11-15", [item("Pull-up", reps([[null, 7]]))]),
    ]);

    expect(result.kind).toBe("bodyweight");
    expect(result.sessions.map((s) => [s.kg, s.e1rm, s.pr, s.prDelta])).toEqual(
      [
        [null, null, null, 0],
        [null, null, "reps", 3],
        [null, null, null, 0],
      ],
    );
    expect(result.spark).toEqual([5, 8, 7]);
    expect(result.best).toEqual({ kg: null, reps: 8, seconds: null });
    expect(result.records.heaviest).toBeNull();
    expect(result.records.e1rm).toBeNull();
  });

  it("a timed exercise records seconds", () => {
    const [result] = run([
      note(1, "2026-11-01", [item("Plank", timed([30, 45]))]),
      note(2, "2026-11-08", [item("Plank", timed([60]))]),
    ]);

    expect(result.kind).toBe("timed");
    expect(result.sessions.map((s) => [s.seconds, s.pr, s.prDelta])).toEqual([
      [45, null, 0],
      [60, "sec", 15],
    ]);
    expect(result.sessions[0].bestSetIndex).toBe(1);
    expect(result.best).toEqual({ kg: null, reps: null, seconds: 60 });
    expect(result.trend).toEqual({ metric: "sec", current: 60, delta: 15 });
    expect(result.records.longestHold).toEqual({
      seconds: 60,
      date: "2026-11-08",
    });
  });

  it("an exercise with rep and timed sets is a rep exercise; only timed sets make it timed", () => {
    const mixed = run([
      note(1, "2026-11-01", [
        item("Burpee", [...reps([[null, 10]]), ...timed([40])]),
      ]),
    ])[0];
    const onlyTimed = run([
      note(1, "2026-11-01", [item("Hold", [...timed([40, 50])])]),
    ])[0];

    expect(mixed.kind).toBe("bodyweight");
    expect(mixed.sessions[0].reps).toBe(10);
    expect(mixed.sessions[0].sets).toHaveLength(2);
    expect(onlyTimed.kind).toBe("timed");
  });

  it("skips an exercise whose sets hold nothing to measure", () => {
    const empty: TrainingNoteSet = {
      position: 0,
      unit: "reps",
      reps: null,
      durationSec: null,
      weightKg: null,
      note: "felt heavy",
    };

    expect(run([note(1, "2026-11-01", [item("Curl", [empty])])])).toEqual([]);
  });
});

describe("sessions", () => {
  it("two notes on one day are two sessions ordered by note id", () => {
    const [result] = run([
      bench(9, "2026-11-08", [[50, 8]]),
      bench(5, "2026-11-08", [[45, 8]]),
    ]);

    expect(
      result.sessions.map((s) => [s.id.split("-")[0], s.kg, s.pr]),
    ).toEqual([
      ["5", 45, null],
      ["9", 50, "kg"],
    ]);
  });

  it("ignores notes dated after today, also for records", () => {
    const [result] = run([
      bench(1, "2026-11-20", [[50, 8]]),
      bench(2, "2026-12-05", [[90, 3]]),
    ]);

    expect(result.sessions).toHaveLength(1);
    expect(result.records.heaviest?.kg).toBe(50);
    expect(result.lastDate).toBe("2026-11-20");
  });

  it("a note dated today counts", () => {
    const [result] = run([bench(1, TODAY, [[50, 8]])]);

    expect(result.sessions).toHaveLength(1);
  });
});

describe("range", () => {
  it("includes today - 27 in 4 weeks and not today - 28", () => {
    const [result] = run(
      [bench(1, "2026-11-02", [[40, 8]]), bench(2, "2026-11-03", [[45, 8]])],
      "4w",
    );

    expect(result.sessions.map((s) => s.date)).toEqual(["2026-11-03"]);
  });

  it("includes today - 89 in 3 months and not today - 90", () => {
    const [result] = run(
      [bench(1, "2026-09-01", [[40, 8]]), bench(2, "2026-09-02", [[45, 8]])],
      "3m",
    );

    expect(result.sessions.map((s) => s.date)).toEqual(["2026-09-02"]);
  });

  it("lists an exercise with no session in the range with zero sessions", () => {
    const [result] = run([bench(1, "2026-01-05", [[40, 8]])], "4w");

    expect(result.sessionsInRange).toBe(0);
    expect(result.best).toBeNull();
    expect(result.trend).toBeNull();
    expect(result.spark).toEqual([]);
  });
});

describe("trend", () => {
  it("compares the best of the range with the best of the previous period", () => {
    // 4 weeks: 2026-11-03..2026-11-30; previous: 2026-10-06..2026-11-02.
    const [result] = run(
      [
        bench(1, "2026-10-10", [[40, 8]]),
        bench(2, "2026-10-20", [[50, 8]]),
        bench(3, "2026-11-05", [[52.5, 8]]),
        bench(4, "2026-11-20", [[60, 5]]),
      ],
      "4w",
    );

    expect(result.trend).toEqual({ metric: "kg", current: 60, delta: 10 });
  });

  it("without a session in the previous period compares with the first of the range", () => {
    const [result] = run(
      [bench(1, "2026-11-05", [[40, 8]]), bench(2, "2026-11-20", [[45, 8]])],
      "4w",
    );

    expect(result.trend).toEqual({ metric: "kg", current: 45, delta: 5 });
  });

  it("is new (delta null) under 2 sessions in the range, even with older ones", () => {
    const [result] = run(
      [bench(1, "2026-10-10", [[40, 8]]), bench(2, "2026-11-20", [[45, 8]])],
      "4w",
    );

    expect(result.trend).toEqual({ metric: "kg", current: 45, delta: null });
  });

  it("all compares with the first session", () => {
    const [result] = run([
      bench(1, "2026-01-05", [[40, 8]]),
      bench(2, "2026-06-05", [[70, 8]]),
      bench(3, "2026-11-05", [[60, 8]]),
    ]);

    expect(result.trend).toEqual({ metric: "kg", current: 70, delta: 30 });
  });

  it("a flat range gives a zero delta", () => {
    const [result] = run([
      bench(1, "2026-11-05", [[40, 8]]),
      bench(2, "2026-11-20", [[40, 10]]),
    ]);

    expect(result.trend?.delta).toBe(0);
  });
});

describe("recent record", () => {
  it("shows the latest record inside 14 days, today included", () => {
    const base = [bench(1, "2026-10-01", [[40, 8]])];
    const at = (date: string) =>
      run([...base, bench(2, date, [[50, 8]])])[0].recentPr;

    expect(at("2026-11-17")).toEqual({
      date: "2026-11-17",
      kind: "kg",
      delta: 10,
    });
    expect(at("2026-11-16")).toBeNull();
    expect(at(TODAY)?.date).toBe(TODAY);
  });
});

describe("legacy rows", () => {
  it("gives the same result as the equivalent new-style rows", () => {
    const legacy = (id: number, date: string, kg: number) =>
      note(id, date, [
        item(
          "Squat",
          toItemSets({ sets: 3, reps: 5, durationSec: null, weightKg: kg }, []),
        ),
      ]);
    const modern = (id: number, date: string, kg: number) =>
      note(id, date, [
        item(
          "Squat",
          reps([
            [kg, 5],
            [kg, 5],
            [kg, 5],
          ]),
        ),
      ]);
    const a = run([legacy(1, "2026-11-01", 60), legacy(2, "2026-11-08", 70)]);
    const b = run([modern(1, "2026-11-01", 60), modern(2, "2026-11-08", 70)]);

    expect(a[0].sessions.map((s) => s.sets)).toHaveLength(2);
    expect(a[0].sessions[1]).toMatchObject({
      kg: 70,
      reps: 5,
      e1rm: 81.5,
      pr: "kg",
      prDelta: 10,
    });
    expect(a).toEqual(b.map((entry) => ({ ...entry })));
  });
});

describe("purity", () => {
  it("does not change its input", () => {
    const notes = [
      bench(1, "2026-11-01", [[40, 8]]),
      bench(2, "2026-11-08", [[50, 8]]),
    ];
    const frozen = structuredClone(notes);

    for (const entry of notes) {
      for (const entryItem of entry.items) {
        Object.freeze(entryItem.sets);
        Object.freeze(entryItem);
      }
      Object.freeze(entry.items);
      Object.freeze(entry);
    }
    Object.freeze(notes);
    expect(() => run(notes)).not.toThrow();
    expect(notes).toEqual(frozen);
  });

  it("orders exercises by latest session, newest first", () => {
    const all = run([
      note(1, "2026-11-01", [item("A", reps([[null, 5]]))]),
      note(2, "2026-11-10", [item("B", reps([[null, 5]]))]),
    ]);

    expect(all.map((entry) => entry.name)).toEqual(["B", "A"]);
  });

  it("toProgressSummary drops sessions and records", () => {
    const summary = toProgressSummary(
      run([bench(1, "2026-11-01", [[40, 8]])])[0],
    );

    expect(Object.keys(summary)).not.toContain("sessions");
    expect(Object.keys(summary)).not.toContain("records");
    expect(summary.key).toBe("b:bench");
  });
});

describe("weighted exercise with sessions without weight", () => {
  it("leaves them out of spark, best and trend instead of plotting 0", () => {
    const [result] = run([
      note(1, "2026-11-01", [item("Dip", reps([[20, 8]]))]),
      note(2, "2026-11-08", [item("Dip", reps([[null, 10]]))]),
      note(3, "2026-11-15", [item("Dip", reps([[25, 8]]))]),
    ]);

    expect(result.spark).toEqual([20, 25]);
    expect(result.best).toEqual({ kg: 25, reps: 8, seconds: null });
    expect(result.trend).toEqual({ metric: "kg", current: 25, delta: 5 });
    expect(result.sessionsInRange).toBe(3);
  });

  it("has no best and no trend when no session in the range has weight", () => {
    const [result] = run(
      [
        note(1, "2026-01-01", [item("Dip", reps([[20, 8]]))]),
        note(2, "2026-11-20", [item("Dip", reps([[null, 10]]))]),
      ],
      "4w",
    );

    expect(result.spark).toEqual([]);
    expect(result.best).toBeNull();
    expect(result.trend).toBeNull();
  });
});

describe("first weighted session after bodyweight ones", () => {
  it("is not a kg record: there is no earlier kg to beat", () => {
    const [result] = run([
      note(1, "2026-11-01", [item("Squat", reps([[null, 15]]))]),
      note(2, "2026-11-08", [item("Squat", reps([[null, 20]]))]),
      note(3, "2026-11-15", [item("Squat", reps([[40, 10]]))]),
      note(4, "2026-11-22", [item("Squat", reps([[45, 10]]))]),
    ]);

    expect(result.sessions.map((s) => [s.pr, s.prDelta])).toEqual([
      [null, 0],
      [null, 0],
      [null, 0],
      ["kg", 5],
    ]);
  });
});

describe("hasMeasurableSet", () => {
  const blank: TrainingNoteSet = {
    position: 0,
    unit: "reps",
    reps: null,
    durationSec: null,
    weightKg: null,
    note: "only a note",
  };

  it("is true for reps, a weight alone or seconds", () => {
    expect(hasMeasurableSet(reps([[null, 5]]))).toBe(true);
    expect(hasMeasurableSet([{ ...blank, weightKg: 20 }])).toBe(true);
    expect(hasMeasurableSet(timed([30]))).toBe(true);
  });

  it("is false for no sets, a note-only set or a zero weight", () => {
    expect(hasMeasurableSet([])).toBe(false);
    expect(hasMeasurableSet([blank])).toBe(false);
    expect(hasMeasurableSet([{ ...blank, weightKg: 0 }])).toBe(false);
  });
});
