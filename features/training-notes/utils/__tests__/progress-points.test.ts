import { describe, expect, it } from "vitest";

import type { ProgressSession } from "@/features/training-notes/types/exercise-progress";
import { buildChartPoints } from "@/features/training-notes/utils/progress-points";

const session = (
  id: string,
  overrides: Partial<ProgressSession>,
): ProgressSession => ({
  id,
  date: "2026-11-08",
  sets: [],
  bestSetIndex: -1,
  kg: 50,
  reps: 8,
  e1rm: 63,
  seconds: 0,
  pr: null,
  prDelta: 0,
  ...overrides,
});

describe("buildChartPoints", () => {
  it("keeps two sessions on one day apart, each with its own record gain", () => {
    const points = buildChartPoints(
      [
        session("5-0", { kg: 50, pr: "kg", prDelta: 5 }),
        session("9-0", { kg: 55, pr: "kg", prDelta: 5 }),
        session("12-0", { kg: 55, pr: null }),
      ],
      "kg",
      "weighted",
    );

    expect(points.map((p) => [p.id, p.value, p.pr, p.prDelta])).toEqual([
      ["5-0", 50, "kg", 5],
      ["9-0", 55, "kg", 5],
      ["12-0", 55, null, 0],
    ]);
  });

  it("flags records only on the primary metric and skips sessions without a value", () => {
    const sessions = [
      session("1-0", { e1rm: null, pr: "kg", prDelta: 5 }),
      session("2-0", { e1rm: 70 }),
    ];

    expect(buildChartPoints(sessions, "kg", "weighted")[0].isPr).toBe(true);
    expect(buildChartPoints(sessions, "e1rm", "weighted")).toEqual([
      expect.objectContaining({ id: "2-0", value: 70, isPr: false }),
    ]);
    expect(buildChartPoints(sessions, "reps", "weighted")[0].isPr).toBe(false);
  });
});
