import { describe, expect, it } from "vitest";

import { displayExerciseName } from "@/features/training-notes/utils/note-exercise-name";

const link = {
  name: "Gánh tạ đòn",
  nameKeys: ["barbell squat", "ganh ta don"],
};

describe("displayExerciseName", () => {
  it("shows the current-language name for an untouched snapshot", () => {
    expect(displayExerciseName("Barbell Squat", link)).toBe("Gánh tạ đòn");
  });

  it("keeps a name the PT edited", () => {
    expect(displayExerciseName("Squat nặng", link)).toBe("Squat nặng");
  });

  it("keeps the stored name when the ref does not resolve", () => {
    expect(displayExerciseName("Barbell Squat", null)).toBe("Barbell Squat");
    expect(displayExerciseName("Barbell Squat", undefined)).toBe(
      "Barbell Squat",
    );
  });
});
