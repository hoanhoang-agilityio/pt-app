import { describe, expect, it } from "vitest";

import {
  buildBuiltinSteps,
  builtinNameKeys,
  customNameKeys,
  isUntouchedName,
  localizeBuiltinName,
  localizeCustomName,
  nextCustomName,
} from "@/features/exercise-library/utils/exercise-names";

const names = { en: "Barbell Squat", vi: "Gánh tạ đòn", zh: "杠铃深蹲" };

describe("localizeBuiltinName", () => {
  it("returns the name of the locale", () => {
    expect(localizeBuiltinName(names, "vi")).toBe("Gánh tạ đòn");
    expect(localizeBuiltinName(names, "en")).toBe("Barbell Squat");
    expect(localizeBuiltinName(names, "zh")).toBe("杠铃深蹲");
  });

  it("falls back to English when the translation is blank", () => {
    expect(localizeBuiltinName({ ...names, vi: "  " }, "vi")).toBe(
      "Barbell Squat",
    );
  });
});

describe("localizeCustomName", () => {
  it("prefers the locale, then name, then vi, en, zh", () => {
    const record = {
      name: "Created",
      nameVi: "Tạ",
      nameEn: "Weight",
      nameZh: "重",
    };

    expect(localizeCustomName(record, "zh")).toBe("重");
    expect(localizeCustomName({ ...record, nameZh: null }, "zh")).toBe(
      "Created",
    );
    expect(
      localizeCustomName({ ...record, nameZh: null, nameVi: " " }, "zh"),
    ).toBe("Created");
    expect(localizeCustomName({ name: " ", nameEn: "Weight" }, "zh")).toBe(
      "Weight",
    );
    expect(localizeCustomName({ name: "Created", nameZh: "重" }, "en")).toBe(
      "Created",
    );
    expect(localizeCustomName({ name: " Created " }, "en")).toBe("Created");
  });
});

describe("name keys", () => {
  it("dedupes the keys of a built-in exercise", () => {
    expect(
      builtinNameKeys({ en: "Plank", vi: "Plank", zh: "平板支撑" }),
    ).toEqual(["plank", "平板支撑"]);
    expect(builtinNameKeys(names)).toEqual([
      "barbell squat",
      "ganh ta don",
      "杠铃深蹲",
    ]);
  });

  it("collects every name of a custom exercise", () => {
    expect(
      customNameKeys({ name: "Gánh Tạ", nameVi: "Gánh tạ", nameEn: "Squat" }),
    ).toEqual(["ganh ta", "squat"]);
  });
});

describe("isUntouchedName", () => {
  const keys = builtinNameKeys(names);

  it("is true for any of its own names, ignoring case and accents", () => {
    expect(isUntouchedName("Barbell squat", keys)).toBe(true);
    expect(isUntouchedName("GANH TA DON", keys)).toBe(true);
  });

  it("is false for an edited name", () => {
    expect(isUntouchedName("Squat nặng", keys)).toBe(false);
  });
});

describe("nextCustomName", () => {
  it("follows an edit of the language the name was created in", () => {
    expect(nextCustomName({ name: "C", nameEn: "C" }, "en", "D")).toBe("D");
    expect(nextCustomName({ name: "A", nameVi: "A" }, "vi", "B")).toBe("B");
  });

  it("keeps the name when another language is edited", () => {
    expect(nextCustomName({ name: "C", nameEn: "C" }, "zh", "Xin")).toBe("C");
  });

  it("treats a legacy row as Vietnamese", () => {
    expect(nextCustomName({ name: "A" }, "vi", "B")).toBe("B");
    expect(nextCustomName({ name: "A" }, "en", "X")).toBe("A");
    expect(nextCustomName({ name: "A", nameEn: "X" }, "vi", "B")).toBe("B");
  });
});

describe("buildBuiltinSteps", () => {
  const en = ["Lie down.", "Stand up."];

  it("uses the translated steps when the count matches", () => {
    const steps = buildBuiltinSteps(en, {
      vi: ["Nằm.", "Đứng."],
      zh: ["躺", "站"],
    });

    expect(steps).toEqual({ en, vi: ["Nằm.", "Đứng."], zh: ["躺", "站"] });
  });

  it("falls back to English when missing", () => {
    expect(buildBuiltinSteps(en, undefined)).toEqual({ en, vi: en, zh: en });
    expect(buildBuiltinSteps(en, { vi: ["Nằm.", "Đứng."] }).zh).toEqual(en);
  });

  it("falls back to English when the length differs or a step is empty", () => {
    const steps = buildBuiltinSteps(en, { vi: ["Nằm."], zh: ["躺", " "] });

    expect(steps.vi).toEqual(en);
    expect(steps.zh).toEqual(en);
  });

  it("drops steps with empty English text from all languages", () => {
    const withGap = ["A", "", "C"];
    const steps = buildBuiltinSteps(withGap, {
      vi: ["a", "", "c"],
      zh: ["甲", "", "丙"],
    });

    expect(steps).toEqual({ en: ["A", "C"], vi: ["a", "c"], zh: ["甲", "丙"] });
    expect(buildBuiltinSteps(withGap, { vi: ["a", "b", ""] }).vi).toEqual([
      "A",
      "C",
    ]);
  });
});
