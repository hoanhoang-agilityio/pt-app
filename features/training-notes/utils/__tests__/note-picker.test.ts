import { describe, expect, it } from "vitest";

import type {
  TrainingNote,
  TrainingNoteItem,
} from "@/features/training-notes/types/training-note";
import {
  filterCopySourceNotes,
  toItemNameKey,
} from "@/features/training-notes/utils/note-picker";

const item = (id: number, exerciseName: string): TrainingNoteItem => ({
  id,
  position: id,
  exerciseName,
  exerciseRef: null,
  muscles: null,
  note: null,
  sets: [],
});

const note = (
  id: number,
  title: string | null,
  items: TrainingNoteItem[],
): TrainingNote => ({ id, date: "2026-11-20", title, note: null, items });

const legs = note(1, "Leg day", [item(10, "Squat"), item(11, "Lunge")]);
const push = note(2, "Push", [item(20, "Bench press"), item(21, "Squat")]);
const empty = note(3, "Rest", []);

describe("toItemNameKey", () => {
  it("trims and lower-cases", () => {
    expect(toItemNameKey("  SquAt ")).toBe("squat");
  });
});

describe("filterCopySourceNotes", () => {
  it("lists every note with its exercises when there is no query", () => {
    const result = filterCopySourceNotes([legs, push], "  ");

    expect(result.map((entry) => entry.note.id)).toEqual([1, 2]);
    expect(result.map((entry) => entry.items.length)).toEqual([2, 2]);
    expect(result.every((entry) => !entry.isAutoOpen)).toBe(true);
  });

  it("skips notes without exercises and the excluded note", () => {
    const result = filterCopySourceNotes([legs, empty, push], "", 2);

    expect(result.map((entry) => entry.note.id)).toEqual([1]);
  });

  it("shows all exercises of a note whose title matches", () => {
    const [entry] = filterCopySourceNotes([legs], "leg");

    expect(entry.items.map((i) => i.exerciseName)).toEqual(["Squat", "Lunge"]);
    expect(entry.isAutoOpen).toBe(false);
  });

  it("shows only matching exercises, opened, when the title does not match", () => {
    const result = filterCopySourceNotes([legs, push], "SQUAT");

    expect(
      result.map((entry) => [
        entry.note.id,
        entry.items.map((i) => i.exerciseName),
        entry.isAutoOpen,
      ]),
    ).toEqual([
      [1, ["Squat"], true],
      [2, ["Squat"], true],
    ]);
  });

  it("drops a note matched only by something other than title or exercise", () => {
    expect(filterCopySourceNotes([legs, push], "felt strong")).toEqual([]);
  });

  it("handles an untitled note", () => {
    const untitled = note(4, null, [item(40, "Row")]);

    expect(filterCopySourceNotes([untitled], "row")[0].items).toHaveLength(1);
    expect(filterCopySourceNotes([untitled], "null")).toEqual([]);
  });
});

describe("filterCopySourceNotes by exercise note", () => {
  const noted = (id: number, name: string, text: string | null) => ({
    ...item(id, name),
    note: text,
  });
  const arms = note(5, "Arms", [
    noted(50, "Curl", "Giữ khuỷu tay sát người"),
    noted(51, "Dip", null),
  ]);

  it("matches the note text, case-insensitively", () => {
    const result = filterCopySourceNotes([legs, arms], "KHUỶU");

    expect(
      result.map((entry) => [
        entry.note.id,
        entry.items.map((i) => i.exerciseName),
        entry.isAutoOpen,
      ]),
    ).toEqual([[5, ["Curl"], true]]);
  });

  it("matches the name and the note of different exercises together", () => {
    const mixed = note(6, "Mixed", [
      noted(60, "Row", null),
      noted(61, "Press", "row slowly"),
    ]);
    const [entry] = filterCopySourceNotes([mixed], "row");

    expect(entry.items.map((i) => i.exerciseName)).toEqual(["Row", "Press"]);
  });

  it("does not match an exercise without a note", () => {
    expect(filterCopySourceNotes([arms], "dip khuỷu")).toEqual([]);
  });
});
