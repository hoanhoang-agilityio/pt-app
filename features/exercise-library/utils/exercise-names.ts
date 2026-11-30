import type { Locale } from "@/utils/locale";
import { toNameKey } from "@/utils/name";

// Exercise names follow the app language, never mixed: every screen shows ONE
// name for the current locale. Pure helpers shared by the library, the search
// and the training notes.

export type BuiltinNames = Record<Locale, string>;

export interface CustomNameRecord {
  // The name as first created; the last fallback for old rows.
  name: string;
  nameVi?: string | null;
  nameEn?: string | null;
  nameZh?: string | null;
}

const clean = (value: string | null | undefined) => value?.trim() ?? "";

// A built-in exercise in the locale; vi/zh fall back to the English name.
export const localizeBuiltinName = (names: BuiltinNames, locale: Locale) =>
  clean(names[locale]) || clean(names.en);

// The custom exercise's own name for the locale, else `name` (kept in step
// with edits, see nextCustomName), then vi, en, zh. It is user content, so a
// custom exercise named only in Vietnamese shows that name in English too.
export const localizeCustomName = (
  record: CustomNameRecord,
  locale: Locale,
) => {
  const byLocale: Record<Locale, string | null | undefined> = {
    vi: record.nameVi,
    en: record.nameEn,
    zh: record.nameZh,
  };

  return (
    [byLocale[locale], record.name, record.nameVi, record.nameEn, record.nameZh]
      .map(clean)
      .find(Boolean) ?? ""
  );
};

// The `name` column after an edit in `locale`: it follows the edit when it was
// that language's name (so the other languages do not keep a stale name), and
// when edited in vi while the row has no vi name (rows were typed in
// Vietnamese). Otherwise it stays.
export const nextCustomName = (
  record: CustomNameRecord,
  locale: Locale,
  input: string,
) => {
  const byLocale: Record<Locale, string | null | undefined> = {
    vi: record.nameVi,
    en: record.nameEn,
    zh: record.nameZh,
  };

  return byLocale[locale] === record.name || (locale === "vi" && !record.nameVi)
    ? input
    : record.name;
};

const uniqueKeys = (names: (string | null | undefined)[]) => [
  ...new Set(names.map(clean).filter(Boolean).map(toNameKey)),
];

// Search keys of a built-in exercise: one per language, duplicates dropped.
export const builtinNameKeys = (names: BuiltinNames) =>
  uniqueKeys([names.en, names.vi, names.zh]);

// Search keys of a custom exercise: every name it has, in any language.
export const customNameKeys = (record: CustomNameRecord) =>
  uniqueKeys([record.nameVi, record.nameEn, record.nameZh, record.name]);

// A stored (snapshot) name that is still one of the exercise's own names was
// never edited by hand, so it may be shown in the current language instead.
export const isUntouchedName = (storedName: string, nameKeys: string[]) =>
  nameKeys.includes(toNameKey(storedName));

export type BuiltinSteps = Record<Locale, string[]>;

// The step-by-step instructions per language. Steps whose English text is
// empty are dropped from all three languages at the same index. vi/zh fall
// back to the English steps when missing, when the count differs from English
// or when a translated step is empty where English has text (defensive: a
// partial translation would misalign the steps).
export const buildBuiltinSteps = (
  en: string[],
  translation: { vi?: string[]; zh?: string[] } | undefined,
): BuiltinSteps => {
  const keep = en.map((step) => step.trim() !== "");
  const filter = (steps: string[]) => steps.filter((_, i) => keep[i]);
  const pick = (steps: string[] | undefined) =>
    Array.isArray(steps) &&
    steps.length === en.length &&
    steps.every(
      (step, i) => typeof step === "string" && (!keep[i] || step.trim()),
    )
      ? filter(steps)
      : filter(en);

  return {
    en: filter(en),
    vi: pick(translation?.vi),
    zh: pick(translation?.zh),
  };
};
