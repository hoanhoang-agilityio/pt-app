import "server-only";

// Built-in exercises: read-only static data from free-exercise-db (Unlicense),
// built by scripts/build-exercise-catalog.ts, plus the vi/zh names by id in
// catalog-translations.json and the vi/zh steps in catalog-instructions.json. Server only: this file must not be imported by
// client code, or the whole catalog would ship to the browser.
import catalogJson from "@/features/exercise-library/constants/catalog.json";
import instructionsJson from "@/features/exercise-library/constants/catalog-instructions.json";
import translationsJson from "@/features/exercise-library/constants/catalog-translations.json";
import type { MuscleKey } from "@/features/exercise-library/constants/muscles";
import {
  buildBuiltinSteps,
  builtinNameKeys,
  type BuiltinNames,
  type BuiltinSteps,
} from "@/features/exercise-library/utils/exercise-names";

export interface CatalogExercise {
  id: string;
  // The English name; the other languages are in `names`.
  name: string;
  // vi and zh fall back to the English name when a translation is missing.
  names: BuiltinNames;
  // Search keys of every language, duplicates dropped.
  nameKeys: string[];
  primary: MuscleKey[];
  secondary: MuscleKey[];
  equipment: string | null;
  category: string;
  level: string;
  // The English steps; the other languages are in `steps`.
  instructions: string[];
  // vi and zh fall back to the English steps when missing or of another length.
  steps: BuiltinSteps;
  image: string | null;
}

type CatalogEntry = Omit<CatalogExercise, "names" | "nameKeys" | "steps">;

const TRANSLATIONS = translationsJson as unknown as Record<
  string,
  { vi?: string; zh?: string } | undefined
>;

const INSTRUCTIONS = instructionsJson as unknown as Record<
  string,
  { vi?: string[]; zh?: string[] } | undefined
>;

export const CATALOG: CatalogExercise[] = (
  catalogJson as unknown as CatalogEntry[]
).map((entry) => {
  const translation = TRANSLATIONS[entry.id];
  const names: BuiltinNames = {
    en: entry.name,
    vi: translation?.vi?.trim() || entry.name,
    zh: translation?.zh?.trim() || entry.name,
  };

  return {
    ...entry,
    names,
    nameKeys: builtinNameKeys(names),
    steps: buildBuiltinSteps(entry.instructions, INSTRUCTIONS[entry.id]),
  };
});

const BY_ID = new Map(CATALOG.map((entry) => [entry.id, entry]));

export const findCatalogExercise = (id: string) => BY_ID.get(id);
