import { describe, expect, it } from "vitest";

import type { ExerciseProgressSummary } from "@/features/training-notes/types/exercise-progress";
import { filterProgress } from "@/features/training-notes/utils/progress-filters";
import {
  exerciseKeySchema,
  parseExerciseKey,
  progressRangeSchema,
} from "@/features/training-notes/utils/progress-schema";

const summary = (
  name: string,
  overrides: Partial<ExerciseProgressSummary> = {},
): ExerciseProgressSummary => ({
  key: name.toLowerCase(),
  name,
  kind: "weighted",
  source: "builtin",
  muscles: [],
  sessionsInRange: 2,
  best: null,
  trend: null,
  spark: [],
  recentPr: null,
  lastDate: "2026-11-20",
  ...overrides,
});

const ITEMS = [
  summary("Bench Press", { muscles: ["chest", "triceps"] }),
  summary("Squat", { muscles: ["quadriceps"], source: "custom" }),
  summary("Plank", { kind: "timed", source: "free" }),
  summary("Pull-up", { kind: "bodyweight", muscles: ["lats"] }),
  summary("Đẩy ngực", { source: "free", muscles: ["chest"] }),
];

const names = (items: ExerciseProgressSummary[]) =>
  items.map((item) => item.name);

describe("filterProgress", () => {
  it("returns everything without a query or selection", () => {
    expect(filterProgress(ITEMS, "", {})).toHaveLength(5);
    expect(filterProgress(ITEMS, "  ", { muscle: [] })).toHaveLength(5);
  });

  it("matches every typed word, ignoring case and accents", () => {
    expect(names(filterProgress(ITEMS, "BENCH press", {}))).toEqual([
      "Bench Press",
    ]);
    expect(names(filterProgress(ITEMS, "day nguc", {}))).toEqual(["Đẩy ngực"]);
    expect(filterProgress(ITEMS, "bench squat", {})).toEqual([]);
  });

  it("ORs values inside a group", () => {
    expect(
      names(filterProgress(ITEMS, "", { muscle: ["lats", "quadriceps"] })),
    ).toEqual(["Squat", "Pull-up"]);
    expect(
      names(filterProgress(ITEMS, "", { kind: ["timed", "bodyweight"] })),
    ).toEqual(["Plank", "Pull-up"]);
  });

  it("ANDs groups and the search", () => {
    expect(
      names(filterProgress(ITEMS, "", { muscle: ["chest"], source: ["free"] })),
    ).toEqual(["Đẩy ngực"]);
    expect(filterProgress(ITEMS, "squat", { muscle: ["chest"] })).toEqual([]);
  });

  it("an exercise with no linked muscles never matches a muscle filter", () => {
    expect(
      names(filterProgress(ITEMS, "plank", { muscle: ["chest"] })),
    ).toEqual([]);
  });
});

describe("progress schema", () => {
  it("reads an unknown range as the default 3 months", () => {
    expect(progressRangeSchema.parse("4w")).toBe("4w");
    expect(progressRangeSchema.parse("all")).toBe("all");
    expect(progressRangeSchema.parse("1y")).toBe("3m");
    expect(progressRangeSchema.parse(undefined)).toBe("3m");
  });

  it("limits the key to 1-120 characters after trimming", () => {
    expect(exerciseKeySchema.safeParse("  bench  ").data).toBe("bench");
    expect(exerciseKeySchema.safeParse("   ").success).toBe(false);
    expect(exerciseKeySchema.safeParse("x".repeat(120)).success).toBe(true);
    expect(exerciseKeySchema.safeParse("x".repeat(121)).success).toBe(false);
  });

  it("decodes a URL segment and survives a bad escape", () => {
    expect(parseExerciseKey("b%3Abench-press")).toBe("b:bench-press");
    expect(parseExerciseKey("%C4%91%E1%BA%A9y%20ng%E1%BB%B1c")).toBe(
      "đẩy ngực",
    );
    expect(parseExerciseKey("100%25%20squat")).toBe("100% squat");
    expect(parseExerciseKey("100% squat")).toBe("100% squat");
    expect(parseExerciseKey("")).toBeNull();
    expect(parseExerciseKey("%20".repeat(130))).toBeNull();
  });
});
