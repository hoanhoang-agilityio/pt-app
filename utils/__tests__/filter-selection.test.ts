import { describe, expect, it } from "vitest";

import type { FilterGroupConfig } from "@/components/common/FilterPanel/types";
import {
  countSelected,
  isSelected,
  pruneSelection,
  toggleSelected,
} from "@/utils/filter-selection";

const GROUPS: FilterGroupConfig<"muscle" | "kind">[] = [
  {
    key: "muscle",
    label: "Muscle",
    options: [
      { value: "legs", label: "Legs" },
      { value: "chest", label: "Chest" },
      { value: "back", label: "Back" },
    ],
  },
  {
    key: "kind",
    label: "Kind",
    options: [
      { value: "weight", label: "Weight" },
      { value: "timed", label: "Timed" },
    ],
  },
];

describe("toggleSelected", () => {
  it("adds a value and removes it again", () => {
    const on = toggleSelected(GROUPS, {}, "muscle", "chest");

    expect(on).toEqual({ muscle: ["chest"] });
    expect(toggleSelected(GROUPS, on, "muscle", "chest")).toEqual({
      muscle: [],
    });
  });

  it("keeps the option order whatever the pick order", () => {
    const a = toggleSelected(
      GROUPS,
      toggleSelected(GROUPS, {}, "muscle", "back"),
      "muscle",
      "legs",
    );

    expect(a.muscle).toEqual(["legs", "back"]);
  });

  it("changes only the toggled group and does not mutate", () => {
    const start = { kind: ["timed"] };
    const next = toggleSelected(GROUPS, start, "muscle", "legs");

    expect(next).toEqual({ kind: ["timed"], muscle: ["legs"] });
    expect(start).toEqual({ kind: ["timed"] });
  });

  it("returns the same object for a value that is not an option of the group", () => {
    const start = { muscle: ["chest"] };

    expect(toggleSelected(GROUPS, start, "muscle", "wings")).toBe(start);
    expect(toggleSelected(GROUPS, start, "kind", "chest")).toBe(start);
  });
});

describe("countSelected and isSelected", () => {
  it("counts the values of the groups on screen", () => {
    const selected = { muscle: ["legs", "back"], kind: ["timed"] };

    expect(countSelected(GROUPS, selected)).toBe(3);
    expect(countSelected(GROUPS, {})).toBe(0);
    expect(countSelected(GROUPS.slice(0, 1), selected)).toBe(2);
    expect(isSelected(selected, "kind", "timed")).toBe(true);
    expect(isSelected(selected, "kind", "weight")).toBe(false);
    expect(isSelected({}, "kind", "weight")).toBe(false);
  });
});

describe("pruneSelection", () => {
  it("drops groups that are not on screen and values that are not options", () => {
    const selected = {
      muscle: ["chest", "wings"],
      kind: ["timed"],
      gone: ["x"],
    } as Parameters<typeof pruneSelection<"muscle" | "kind">>[1];

    expect(pruneSelection(GROUPS, selected)).toEqual({
      muscle: ["chest"],
      kind: ["timed"],
    });
    expect(pruneSelection(GROUPS.slice(1), selected)).toEqual({
      kind: ["timed"],
    });
    expect(pruneSelection(GROUPS, { muscle: ["wings"] })).toEqual({});
    expect(pruneSelection([], selected)).toEqual({});
  });
});
