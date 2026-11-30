import { describe, expect, it } from "vitest";

import {
  ADMIN_HOME_TILES,
  getAllowedTileKeys,
  type HomeTileKey,
} from "@/features/dashboard/constants/home-tiles";
import {
  HomeTileLayoutSchema,
  resolveTileLayout,
} from "@/features/dashboard/utils/home-tiles";

const ALLOWED: HomeTileKey[] = ["notes", "exercises", "social", "messages"];
const DEFAULT = { order: ALLOWED, hidden: [] };

describe("resolveTileLayout", () => {
  it("returns the default layout for null, bad JSON and wrong shapes", () => {
    expect(resolveTileLayout(ALLOWED, null)).toEqual(DEFAULT);
    expect(resolveTileLayout(ALLOWED, "{not json")).toEqual(DEFAULT);
    expect(resolveTileLayout(ALLOWED, "[1,2]")).toEqual(DEFAULT);
    expect(resolveTileLayout(ALLOWED, 42)).toEqual(DEFAULT);
    expect(resolveTileLayout(ALLOWED, { order: "notes" })).toEqual(DEFAULT);
  });

  it("keeps a valid saved order and hidden list, from JSON or an object", () => {
    const saved = {
      order: ["messages", "notes", "social", "exercises"],
      hidden: ["social"],
    };
    const expected = { order: saved.order, hidden: ["social"] };

    expect(resolveTileLayout(ALLOWED, saved)).toEqual(expected);
    expect(resolveTileLayout(ALLOWED, JSON.stringify(saved))).toEqual(expected);
  });

  it("drops unknown keys and keys the role is not allowed", () => {
    const result = resolveTileLayout(ALLOWED, {
      order: ["reports", "bogus", "social", "notes"],
      hidden: ["reports", "bogus"],
    });

    expect(result.order).toEqual(["social", "notes", "exercises", "messages"]);
    expect(result.hidden).toEqual([]);
  });

  it("dedupes repeated keys keeping the first", () => {
    const result = resolveTileLayout(ALLOWED, {
      order: ["social", "notes", "social", "notes"],
      hidden: ["notes", "notes"],
    });

    expect(result.order).toEqual(["social", "notes", "exercises", "messages"]);
    expect(result.hidden).toEqual(["notes"]);
  });

  it("appends tiles missing from the saved order, visible", () => {
    const result = resolveTileLayout(ALLOWED, {
      order: ["messages", "notes"],
      hidden: ["notes"],
    });

    expect(result.order).toEqual(["messages", "notes", "exercises", "social"]);
    expect(result.hidden).toEqual(["notes"]);
  });

  it("shows the training stats tile, visible and last, for a layout saved before it existed", () => {
    const allowed = getAllowedTileKeys("pt");
    const saved = {
      order: ["messages", "social", "exercises", "notes", "addMember"],
      hidden: ["social"],
    };
    const result = resolveTileLayout(allowed, saved);

    expect(allowed).toContain("trainingStats");
    expect(result.order).toEqual([...saved.order, "trainingStats"]);
    expect(result.hidden).toEqual(["social"]);
  });

  it("gives both roles the training stats tile with its route", () => {
    const tile = ADMIN_HOME_TILES.find(
      (entry) => entry.key === "trainingStats",
    );

    expect(tile).toMatchObject({
      roles: ["super", "pt"],
      href: "/admin/notes/stats",
      labelKey: "tiles.trainingStats",
    });
    expect(getAllowedTileKeys("super")).toContain("trainingStats");
  });

  it("ignores hidden keys that are not in the order", () => {
    const result = resolveTileLayout(ALLOWED, {
      order: ["notes"],
      hidden: ["foods", "exercises"],
    });

    expect(result.hidden).toEqual(["exercises"]);
    expect(result.order).toEqual(["notes", "exercises", "social", "messages"]);
  });

  it("falls back to the default when every tile is hidden", () => {
    expect(
      resolveTileLayout(ALLOWED, { order: ALLOWED, hidden: [...ALLOWED] }),
    ).toEqual(DEFAULT);
  });

  it("falls back to the default when only unknown keys were visible", () => {
    expect(
      resolveTileLayout(ALLOWED, {
        order: ["foods", "notes", "exercises", "social", "messages"],
        hidden: ["notes", "exercises", "social", "messages"],
      }),
    ).toEqual(DEFAULT);
  });

  it("does not mutate the allowed list", () => {
    const allowed = [...ALLOWED];

    resolveTileLayout(allowed, { order: ["messages"], hidden: [] });
    expect(allowed).toEqual(ALLOWED);
  });
});

describe("HomeTileLayoutSchema", () => {
  const valid = { order: ["notes", "messages"], hidden: ["messages"] };

  it("accepts a valid layout", () => {
    expect(HomeTileLayoutSchema.parse(valid)).toEqual(valid);
  });

  it("rejects unknown keys", () => {
    expect(
      HomeTileLayoutSchema.safeParse({ order: ["notes", "x"], hidden: [] })
        .success,
    ).toBe(false);
  });

  it("rejects duplicates in order and in hidden", () => {
    expect(
      HomeTileLayoutSchema.safeParse({
        order: ["notes", "notes"],
        hidden: [],
      }).success,
    ).toBe(false);
    expect(
      HomeTileLayoutSchema.safeParse({
        order: ["notes", "social", "messages"],
        hidden: ["social", "social"],
      }).success,
    ).toBe(false);
  });

  it("rejects hidden keys that are not in order", () => {
    expect(
      HomeTileLayoutSchema.safeParse({
        order: ["notes", "social"],
        hidden: ["messages"],
      }).success,
    ).toBe(false);
  });

  it("rejects a layout with no visible tile", () => {
    expect(
      HomeTileLayoutSchema.safeParse({
        order: ["notes", "social"],
        hidden: ["notes", "social"],
      }).success,
    ).toBe(false);
    expect(
      HomeTileLayoutSchema.safeParse({ order: [], hidden: [] }).success,
    ).toBe(false);
  });

  it("rejects more than 20 entries", () => {
    const many = Array.from({ length: 21 }, () => "notes");

    expect(
      HomeTileLayoutSchema.safeParse({ order: many, hidden: [] }).success,
    ).toBe(false);
  });

  it("rejects non-array input", () => {
    expect(HomeTileLayoutSchema.safeParse(null).success).toBe(false);
    expect(
      HomeTileLayoutSchema.safeParse({ order: "notes", hidden: [] }).success,
    ).toBe(false);
  });
});
