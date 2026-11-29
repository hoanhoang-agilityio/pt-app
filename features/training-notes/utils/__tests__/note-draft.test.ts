import { describe, expect, it } from "vitest";

import { NOTE_MAX_ITEMS } from "@/features/training-notes/constants/limits";
import type {
  TrainingNote,
  TrainingNoteItem,
} from "@/features/training-notes/types/training-note";
import {
  appendCopiedItems,
  createSetFrom,
  getFreeItemSlots,
  getNextKey,
  type ItemDraft,
  moveItem,
  summarizeItem,
  toCopyDraft,
  toDraft,
  toInput,
} from "@/features/training-notes/utils/note-draft";
import { trainingNoteSchema } from "@/features/training-notes/utils/note-schema";

const saved: TrainingNote = {
  id: 7,
  date: "2026-11-24",
  title: "Full body",
  note: null,
  items: [
    {
      id: 1,
      position: 0,
      exerciseName: "Squat",
      exerciseRef: null,
      muscles: null,
      note: null,
      sets: [
        {
          position: 0,
          unit: "reps",
          reps: 10,
          durationSec: null,
          weightKg: 62.5,
          note: null,
        },
        {
          position: 1,
          unit: "reps",
          reps: 5,
          durationSec: null,
          weightKg: 90,
          note: "Hơi đau vai",
        },
      ],
    },
    {
      id: 2,
      position: 1,
      exerciseName: "Plank",
      exerciseRef: null,
      muscles: null,
      note: null,
      sets: [
        {
          position: 0,
          unit: "seconds",
          reps: null,
          durationSec: 45,
          weightKg: null,
          note: null,
        },
      ],
    },
  ],
};

describe("toDraft", () => {
  it("opens an empty note with one expanded exercise and one set", () => {
    const draft = toDraft(null, "2026-11-26");

    expect(draft).toMatchObject({ date: "2026-11-26", title: "", note: "" });
    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toMatchObject({ name: "", open: true });
    expect(draft.items[0].sets).toHaveLength(1);
  });

  it("expands only the first exercise of an existing note", () => {
    const draft = toDraft(saved, "2026-11-26");

    expect(draft.items.map((item) => item.open)).toEqual([true, false]);
  });

  it("expands only the exercise at the given index", () => {
    const draft = toDraft(saved, "2026-11-26", 1);

    expect(draft.items.map((item) => item.open)).toEqual([false, true]);
  });

  it("falls back to the first exercise for an out-of-range index", () => {
    expect(
      toDraft(saved, "2026-11-26", 5).items.map((item) => item.open),
    ).toEqual([true, false]);
    expect(
      toDraft(saved, "2026-11-26", -1).items.map((item) => item.open),
    ).toEqual([true, false]);
  });

  it("shows kg with a comma and keeps the unit and note", () => {
    const [squat, plank] = toDraft(saved, "2026-11-26").items;

    expect(squat.sets.map((s) => [s.kg, s.value, s.unit, s.note])).toEqual([
      ["62,5", "10", "reps", ""],
      ["90", "5", "reps", "Hơi đau vai"],
    ]);
    expect(plank.sets[0]).toMatchObject({
      kg: "",
      value: "45",
      unit: "seconds",
    });
  });

  it("gives every item and set a distinct key", () => {
    const draft = toDraft(saved, "2026-11-26");
    const keys = draft.items.flatMap((item) => [
      item.key,
      ...item.sets.map((set) => set.key),
    ]);

    expect(new Set(keys).size).toBe(keys.length);
    expect(getNextKey(draft)).toBe(Math.max(...keys) + 1);
  });

  it("gives an exercise without sets one empty set", () => {
    const draft = toDraft(
      { ...saved, items: [{ ...saved.items[0], sets: [] }] },
      "2026-11-26",
    );

    expect(draft.items[0].sets).toHaveLength(1);
    expect(draft.items[0].sets[0]).toMatchObject({ kg: "", value: "" });
  });
});

describe("toInput", () => {
  it("round-trips a saved note through the draft and the schema", () => {
    const parsed = trainingNoteSchema.parse(
      toInput(toDraft(saved, "2026-11-26"), saved.id),
    );

    expect(parsed.id).toBe(7);
    expect(parsed.items).toEqual([
      {
        exerciseName: "Squat",
        exerciseRef: null,
        note: null,
        sets: [
          {
            unit: "reps",
            reps: 10,
            durationSec: null,
            weightKg: 62.5,
            note: null,
          },
          {
            unit: "reps",
            reps: 5,
            durationSec: null,
            weightKg: 90,
            note: "Hơi đau vai",
          },
        ],
      },
      {
        exerciseName: "Plank",
        exerciseRef: null,
        note: null,
        sets: [
          {
            unit: "seconds",
            reps: null,
            durationSec: 45,
            weightKg: null,
            note: null,
          },
        ],
      },
    ]);
  });

  it("reads a comma decimal and puts the value in the unit's field", () => {
    const draft = toDraft(null, "2026-11-26");

    draft.items[0].name = "Squat";
    draft.items[0].sets[0] = {
      ...draft.items[0].sets[0],
      kg: " 82,5 ",
      value: "40",
      unit: "seconds",
    };
    expect(toInput(draft).items[0].sets[0]).toMatchObject({
      unit: "seconds",
      reps: null,
      durationSec: 40,
      weightKg: 82.5,
    });
  });

  it("passes a wrong value on as NaN so the server reports it", () => {
    const draft = toDraft(null, "2026-11-26");

    draft.items[0].sets[0].value = "abc";
    expect(toInput(draft).items[0].sets[0].reps).toBeNaN();
  });
});

describe("createSetFrom", () => {
  it("copies kg, value and unit but not the note", () => {
    const [squat] = toDraft(saved, "2026-11-26").items;
    const copy = createSetFrom(squat.sets[1], 99);

    expect(copy).toEqual({
      key: 99,
      kg: "90",
      value: "5",
      unit: "reps",
      note: "",
      noteOpen: false,
    });
  });
});

describe("summarizeItem", () => {
  const [squat, plank] = toDraft(saved, "2026-11-26").items;

  it("summarizes the kg range of a weighted exercise", () => {
    expect(summarizeItem(squat)).toEqual({
      sets: 2,
      kg: { min: 62.5, max: 90 },
      value: { kind: "reps", min: 5, max: 10 },
    });
  });

  it("summarizes seconds when there is no weight", () => {
    expect(summarizeItem(plank)).toEqual({
      sets: 1,
      kg: null,
      value: { kind: "seconds", min: 45, max: 45 },
    });
  });

  it("reports mixed units and ignores blank sets", () => {
    const item = {
      ...plank,
      sets: [
        plank.sets[0],
        { ...plank.sets[0], key: 50, unit: "reps" as const },
        { ...plank.sets[0], key: 51, value: "" },
      ],
    };

    expect(summarizeItem(item).value).toEqual({ kind: "mixed" });
    // The blank third set is not counted.
    expect(summarizeItem(item).sets).toBe(2);
  });
});

describe("moveItem", () => {
  const make = (key: number): ItemDraft => ({
    key,
    name: `Bài ${key}`,
    ref: null,
    muscles: null,
    note: "",
    open: true,
    sets: [],
  });
  const items = [make(10), make(11), make(12)];
  const keys = (list: ItemDraft[]) => list.map((item) => item.key);

  it("moves an item up", () => {
    expect(keys(moveItem(items, 12, 1))).toEqual([10, 12, 11]);
  });

  it("moves an item down", () => {
    expect(keys(moveItem(items, 10, 2))).toEqual([11, 12, 10]);
  });

  it("moves the last item to the very top", () => {
    expect(keys(moveItem(items, 12, 0))).toEqual([12, 10, 11]);
  });

  it("clamps an out-of-range index", () => {
    expect(keys(moveItem(items, 11, 99))).toEqual([10, 12, 11]);
    expect(keys(moveItem(items, 11, -5))).toEqual([11, 10, 12]);
  });

  it("ignores a non-finite index", () => {
    expect(moveItem(items, 11, Number.NaN)).toBe(items);
  });

  it("returns the same list for an unknown key", () => {
    expect(moveItem(items, 99, 0)).toBe(items);
  });

  it("returns the same list when the item does not move", () => {
    expect(moveItem(items, 11, 1)).toBe(items);
    expect(moveItem(items, 10, -1)).toBe(items);
  });

  it("does not mutate the input and keeps item objects", () => {
    const moved = moveItem(items, 10, 2);

    expect(keys(items)).toEqual([10, 11, 12]);
    expect(moved[2]).toBe(items[0]);
  });
});

describe("toCopyDraft", () => {
  const withExtras: TrainingNote = {
    ...saved,
    note: "Felt strong",
    items: [
      {
        ...saved.items[0],
        exerciseRef: "b:squat",
        muscles: { primary: ["quadriceps"], secondary: ["glutes"] },
      },
      saved.items[1],
    ],
  };

  it("resets the date to today and keeps the title", () => {
    const draft = toCopyDraft(withExtras, "2026-11-29");

    expect(draft.date).toBe("2026-11-29");
    expect(draft.title).toBe("Full body");
  });

  it("drops the free text", () => {
    expect(toCopyDraft(withExtras, "2026-11-29").note).toBe("");
  });

  it("keeps every exercise and set with kg, value and unit", () => {
    const [squat, plank] = toCopyDraft(withExtras, "2026-11-29").items;

    expect(squat.sets.map((s) => [s.kg, s.value, s.unit])).toEqual([
      ["62,5", "10", "reps"],
      ["90", "5", "reps"],
    ]);
    expect(plank.name).toBe("Plank");
    expect(plank.sets.map((s) => [s.kg, s.value, s.unit])).toEqual([
      ["", "45", "seconds"],
    ]);
  });

  it("clears set notes and closes their inputs", () => {
    const [squat] = toCopyDraft(withExtras, "2026-11-29").items;

    expect(squat.sets.map((s) => [s.note, s.noteOpen])).toEqual([
      ["", false],
      ["", false],
    ]);
  });

  it("keeps the library link and muscles", () => {
    const [squat, plank] = toCopyDraft(withExtras, "2026-11-29").items;

    expect(squat.ref).toBe("b:squat");
    expect(squat.muscles).toEqual({
      primary: ["quadriceps"],
      secondary: ["glutes"],
    });
    expect(plank.ref).toBeNull();
    expect(plank.muscles).toBeNull();
  });

  it("expands only the first exercise and gives unique keys", () => {
    const draft = toCopyDraft(withExtras, "2026-11-29");
    const keys = draft.items.flatMap((i) => [
      i.key,
      ...i.sets.map((s) => s.key),
    ]);

    expect(draft.items.map((i) => i.open)).toEqual([true, false]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives a note without exercises one blank row to type into", () => {
    const draft = toCopyDraft({ ...saved, items: [] }, "2026-11-29");

    expect(draft.items).toHaveLength(1);
    expect(draft.items[0]).toMatchObject({ name: "", open: true });
    expect(draft.items[0].sets).toHaveLength(1);
  });

  it("does not change the source note", () => {
    const before = JSON.stringify(withExtras);

    toCopyDraft(withExtras, "2026-11-29");
    expect(JSON.stringify(withExtras)).toBe(before);
  });

  it("serializes to a new note (no id) with the copied values", () => {
    const input = toInput(toCopyDraft(withExtras, "2026-11-29"));

    expect(input.id).toBeUndefined();
    expect(input.items[0].sets[1]).toMatchObject({
      reps: 5,
      weightKg: 90,
      note: "",
    });
  });
});

describe("appendCopiedItems", () => {
  const source: TrainingNoteItem[] = [
    {
      id: 101,
      position: 0,
      exerciseName: "Deadlift",
      exerciseRef: "b:deadlift",
      muscles: null,
      note: null,
      sets: [
        {
          position: 0,
          unit: "reps",
          reps: 5,
          durationSec: null,
          weightKg: 100,
          note: "Tight back",
        },
      ],
    },
    {
      id: 102,
      position: 1,
      exerciseName: "Row",
      exerciseRef: null,
      muscles: null,
      note: null,
      sets: [
        {
          position: 0,
          unit: "seconds",
          reps: null,
          durationSec: 30,
          weightKg: null,
          note: null,
        },
      ],
    },
  ];
  const allKeys = (draft: ReturnType<typeof toDraft>) =>
    draft.items.flatMap((i) => [i.key, ...i.sets.map((s) => s.key)]);

  it("appends after existing exercises with unique keys", () => {
    const base = toDraft(saved, "2026-11-29");
    const next = appendCopiedItems(base, source);

    expect(next.items.map((i) => i.name)).toEqual([
      "Squat",
      "Plank",
      "Deadlift",
      "Row",
    ]);
    expect(new Set(allKeys(next)).size).toBe(allKeys(next).length);
    expect(next.items.slice(0, 2)).toEqual(base.items);
  });

  it("copies name, library link, kg, value and unit", () => {
    const next = appendCopiedItems(toDraft(saved, "2026-11-29"), source);
    const [deadlift, row] = next.items.slice(2);

    expect(deadlift.ref).toBe("b:deadlift");
    expect(deadlift.sets.map((s) => [s.kg, s.value, s.unit])).toEqual([
      ["100", "5", "reps"],
    ]);
    expect(row.sets.map((s) => [s.kg, s.value, s.unit])).toEqual([
      ["", "30", "seconds"],
    ]);
  });

  it("drops set notes", () => {
    const next = appendCopiedItems(toDraft(saved, "2026-11-29"), source);

    expect(next.items[2].sets[0]).toMatchObject({ note: "", noteOpen: false });
  });

  it("expands only the first added exercise", () => {
    const next = appendCopiedItems(toDraft(saved, "2026-11-29"), source);

    expect(next.items.map((i) => i.open)).toEqual([true, false, true, false]);
  });

  it("replaces a single blank starter row", () => {
    const next = appendCopiedItems(toDraft(null, "2026-11-29"), source);

    expect(next.items.map((i) => i.name)).toEqual(["Deadlift", "Row"]);
    expect(new Set(allKeys(next)).size).toBe(allKeys(next).length);
  });

  it("keeps a single item that has a name", () => {
    const base = toDraft(null, "2026-11-29");
    const named = { ...base, items: [{ ...base.items[0], name: "Curl" }] };

    expect(appendCopiedItems(named, source).items.map((i) => i.name)).toEqual([
      "Curl",
      "Deadlift",
      "Row",
    ]);
  });

  it("keeps a single nameless item that has a typed set value", () => {
    const base = toDraft(null, "2026-11-29");
    const typed = {
      ...base,
      items: [
        {
          ...base.items[0],
          sets: [{ ...base.items[0].sets[0], value: "8" }],
        },
      ],
    };

    expect(appendCopiedItems(typed, source).items).toHaveLength(3);
  });

  it("keeps a single nameless item that has a typed exercise note", () => {
    const base = toDraft(null, "2026-11-29");
    const noted = {
      ...base,
      items: [{ ...base.items[0], note: "Giữ lưng thẳng" }],
    };
    const next = appendCopiedItems(noted, source);

    expect(next.items.map((i) => i.note)).toEqual([
      "Giữ lưng thẳng",
      ...source.map((i) => i.note ?? ""),
    ]);
    expect(getFreeItemSlots(noted)).toBe(NOTE_MAX_ITEMS - 1);
  });

  it("keeps several blank rows", () => {
    const base = toDraft(null, "2026-11-29");
    const two = {
      ...base,
      items: [base.items[0], { ...base.items[0], key: 50 }],
    };

    expect(appendCopiedItems(two, source).items).toHaveLength(4);
  });

  it("is a no-op for an empty list", () => {
    const base = toDraft(null, "2026-11-29");

    expect(appendCopiedItems(base, [])).toBe(base);
  });

  it("stops at the exercise limit", () => {
    const many = Array.from({ length: NOTE_MAX_ITEMS + 5 }, (_, index) => ({
      ...source[1],
      id: 200 + index,
    }));
    const next = appendCopiedItems(toDraft(saved, "2026-11-29"), many);

    expect(next.items).toHaveLength(NOTE_MAX_ITEMS);
    expect(appendCopiedItems(next, source)).toBe(next);
  });

  it("does not change the draft it was given", () => {
    const base = toDraft(saved, "2026-11-29");
    const before = JSON.stringify(base);

    appendCopiedItems(base, source);
    expect(JSON.stringify(base)).toBe(before);
  });
});

describe("getFreeItemSlots", () => {
  it("counts the starter row as free, a named row as taken", () => {
    const blank = toDraft(null, "2026-11-29");

    expect(getFreeItemSlots(blank)).toBe(NOTE_MAX_ITEMS);
    expect(getFreeItemSlots(toDraft(saved, "2026-11-29"))).toBe(
      NOTE_MAX_ITEMS - 2,
    );
  });
});

describe("exercise note in the draft", () => {
  const withNote: TrainingNote = {
    ...saved,
    items: [
      { ...saved.items[0], note: "Giữ lưng thẳng" },
      { ...saved.items[1], note: null },
    ],
  };

  it("starts empty on a new exercise and reads legacy null as empty", () => {
    expect(toDraft(null, "2026-11-29").items[0].note).toBe("");
    expect(toDraft(saved, "2026-11-29").items.map((i) => i.note)).toEqual([
      "",
      "",
    ]);
  });

  it("loads the saved note and sends it back on save", () => {
    const draft = toDraft(withNote, "2026-11-29");

    expect(draft.items.map((i) => i.note)).toEqual(["Giữ lưng thẳng", ""]);
    expect(toInput(draft, 7).items.map((i) => i.note)).toEqual([
      "Giữ lưng thẳng",
      "",
    ]);
  });

  it("travels with its exercise when it is moved", () => {
    const draft = toDraft(withNote, "2026-11-29");
    const moved = moveItem(draft.items, draft.items[0].key, 1);

    expect(moved.map((i) => [i.name, i.note])).toEqual([
      ["Plank", ""],
      ["Squat", "Giữ lưng thẳng"],
    ]);
  });

  it("is copied by toCopyDraft while set notes and the free text are not", () => {
    const copy = toCopyDraft(
      {
        ...withNote,
        note: "Cả buổi",
        items: [
          {
            ...withNote.items[0],
            sets: [{ ...withNote.items[0].sets[0], note: "Đau vai" }],
          },
          withNote.items[1],
        ],
      },
      "2026-11-29",
    );

    expect(copy.items.map((i) => i.note)).toEqual(["Giữ lưng thẳng", ""]);
    expect(copy.items[0].sets[0].note).toBe("");
    expect(copy.note).toBe("");
  });

  it("is copied by appendCopiedItems", () => {
    const next = appendCopiedItems(toDraft(null, "2026-11-29"), [
      { ...withNote.items[0], note: "Hạ chậm 3 giây" },
    ]);

    expect(next.items).toHaveLength(1);
    expect(next.items[0].note).toBe("Hạ chậm 3 giây");
  });
});
