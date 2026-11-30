import "server-only";

import { and, count, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { exerciseLibrary } from "@/db/schema";
import { catalogImageUrl } from "@/features/exercise-library/constants/catalog-source";
import type { ExerciseFilters } from "@/features/exercise-library/constants/filters";
import { toLabelKey } from "@/features/exercise-library/constants/labels";
import {
  CATALOG,
  type CatalogExercise,
  findCatalogExercise,
} from "@/features/exercise-library/services/exercise-catalog";
import type {
  ExerciseDetail,
  ExerciseLink,
  ExerciseRow,
  ExerciseSource,
} from "@/features/exercise-library/types/exercise";
import { matchEquipmentKey } from "@/features/exercise-library/utils/equipment-key";
import {
  customNameKeys,
  localizeBuiltinName,
  localizeCustomName,
} from "@/features/exercise-library/utils/exercise-names";
import { exercisePhotoUrl } from "@/features/exercise-library/utils/exercise-photo";
import {
  formatExerciseRef,
  parseExerciseRef,
} from "@/features/exercise-library/utils/exercise-ref";
import { rankExercises } from "@/features/exercise-library/utils/exercise-search";
import {
  parseMuscleColumn,
  splitMuscles,
} from "@/features/exercise-library/utils/muscles";
import type { Locale } from "@/utils/locale";
import { toNameKey } from "@/utils/name";

// Lists never carry the photo bytes.
const customColumns = {
  id: exerciseLibrary.id,
  name: exerciseLibrary.name,
  nameVi: exerciseLibrary.nameVi,
  nameEn: exerciseLibrary.nameEn,
  nameZh: exerciseLibrary.nameZh,
  primaryMuscles: exerciseLibrary.primaryMuscles,
  secondaryMuscles: exerciseLibrary.secondaryMuscles,
  equipment: exerciseLibrary.equipment,
  instructions: exerciseLibrary.instructions,
  photoSize: exerciseLibrary.photoSize,
  updatedAt: exerciseLibrary.updatedAt,
};

type CustomRecord = {
  id: number;
  name: string;
  nameVi: string | null;
  nameEn: string | null;
  nameZh: string | null;
  primaryMuscles: string;
  secondaryMuscles: string;
  equipment: string | null;
  instructions: string | null;
  photoSize: number | null;
  updatedAt: Date;
};

export const toCustomRow = (
  record: CustomRecord,
  locale: Locale,
): ExerciseRow => ({
  ref: formatExerciseRef("custom", record.id),
  name: localizeCustomName(record, locale),
  ...splitMuscles(
    parseMuscleColumn(record.primaryMuscles),
    parseMuscleColumn(record.secondaryMuscles),
  ),
  equipment: record.equipment,
  imageUrl: exercisePhotoUrl(
    record.id,
    record.photoSize !== null,
    record.updatedAt,
  ),
  isCustom: true,
});

const toCatalogRow = (entry: CatalogExercise, locale: Locale): ExerciseRow => ({
  ref: formatExerciseRef("builtin", entry.id),
  name: localizeBuiltinName(entry.names, locale),
  primary: entry.primary,
  secondary: entry.secondary,
  equipment: entry.equipment,
  imageUrl: catalogImageUrl(entry.image),
  isCustom: false,
});

// Each admin keeps their own exercises; the id is always in the query.
const listCustom = (adminId: number) =>
  db
    .select(customColumns)
    .from(exerciseLibrary)
    .where(eq(exerciseLibrary.adminId, adminId));

interface SearchParams {
  q: string;
  filters?: ExerciseFilters;
  source: ExerciseSource;
  limit: number;
  // The app language: names are shown in it, never mixed.
  locale: Locale;
}

// Built-ins plus the admin's own exercises, ranked by `rankExercises`.
export const searchExerciseRows = async (
  adminId: number,
  { q, filters, source, limit, locale }: SearchParams,
): Promise<ExerciseRow[]> => {
  const custom =
    source === "builtin"
      ? []
      : (await listCustom(adminId)).map((record) => {
          const row = toCustomRow(record, locale);

          return {
            row,
            nameKey: toNameKey(row.name),
            nameKeys: customNameKeys(record),
            equipmentKey: matchEquipmentKey(record.equipment),
            levelKey: null,
            categoryKey: null,
          };
        });
  const builtin =
    source === "mine"
      ? []
      : CATALOG.map((entry) => {
          const row = toCatalogRow(entry, locale);

          return {
            row,
            nameKey: toNameKey(row.name),
            nameKeys: entry.nameKeys,
            equipmentKey: entry.equipment ? toLabelKey(entry.equipment) : null,
            levelKey: toLabelKey(entry.level),
            categoryKey: toLabelKey(entry.category),
          };
        });

  return rankExercises(
    [...custom, ...builtin].map(({ row, ...keys }) => ({
      row,
      ...keys,
      ...row,
    })),
    { q, filters, limit },
  ).map((entry) => entry.row);
};

// One exercise by ref. A custom exercise of another admin, a deleted one and
// an unknown built-in all read as null.
export const getExerciseDetail = async (
  adminId: number,
  ref: string,
  locale: Locale,
): Promise<ExerciseDetail | null> => {
  const parsed = parseExerciseRef(ref);

  if (!parsed) {
    return null;
  }
  if (parsed.kind === "builtin") {
    const entry = findCatalogExercise(parsed.id);

    return entry
      ? {
          ...toCatalogRow(entry, locale),
          instructions: entry.steps[locale],
          category: entry.category,
          level: entry.level,
          customId: null,
        }
      : null;
  }
  const [record] = await db
    .select(customColumns)
    .from(exerciseLibrary)
    .where(
      and(
        eq(exerciseLibrary.id, parsed.id),
        eq(exerciseLibrary.adminId, adminId),
      ),
    );

  return record
    ? {
        ...toCustomRow(record, locale),
        instructions: (record.instructions ?? "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
        category: null,
        level: null,
        customId: record.id,
      }
    : null;
};

// The refs that still exist for this admin, keyed by ref: muscles, the name in
// the locale and the search keys of every name. Refs that are malformed,
// unknown, deleted or owned by someone else are absent, so callers treat them
// as "no link".
export const findExerciseLinks = async (
  adminId: number,
  refs: (string | null)[],
  locale: Locale,
): Promise<Map<string, ExerciseLink>> => {
  const found = new Map<string, ExerciseLink>();
  const customIds = new Set<number>();

  for (const ref of new Set(refs)) {
    const parsed = parseExerciseRef(ref);

    if (parsed?.kind === "builtin") {
      const entry = findCatalogExercise(parsed.id);

      if (entry) {
        found.set(formatExerciseRef("builtin", entry.id), {
          primary: entry.primary,
          secondary: entry.secondary,
          name: localizeBuiltinName(entry.names, locale),
          nameKeys: entry.nameKeys,
        });
      }
    } else if (parsed) {
      customIds.add(parsed.id);
    }
  }
  if (customIds.size > 0) {
    const records = await db
      .select({
        id: exerciseLibrary.id,
        name: exerciseLibrary.name,
        nameVi: exerciseLibrary.nameVi,
        nameEn: exerciseLibrary.nameEn,
        nameZh: exerciseLibrary.nameZh,
        primaryMuscles: exerciseLibrary.primaryMuscles,
        secondaryMuscles: exerciseLibrary.secondaryMuscles,
      })
      .from(exerciseLibrary)
      .where(
        and(
          eq(exerciseLibrary.adminId, adminId),
          inArray(exerciseLibrary.id, [...customIds]),
        ),
      );

    for (const record of records) {
      found.set(formatExerciseRef("custom", record.id), {
        ...splitMuscles(
          parseMuscleColumn(record.primaryMuscles),
          parseMuscleColumn(record.secondaryMuscles),
        ),
        name: localizeCustomName(record, locale),
        nameKeys: customNameKeys(record),
      });
    }
  }
  return found;
};

// Refs of the exercises (built-in, and this admin's own) that have a name in
// ANY language containing the text, accent-insensitive. Lets the notes search
// find a note saved as "Gánh tạ đòn" by "squat".
export const findExerciseRefsByName = async (
  adminId: number,
  query: string,
): Promise<string[]> => {
  const key = toNameKey(query);

  if (key === "") {
    return [];
  }
  const words = key.split(" ").filter(Boolean);
  // Same rule as rankExercises: one name holds every word.
  const matches = (nameKeys: string[]) =>
    nameKeys.some((nameKey) => words.every((word) => nameKey.includes(word)));
  const refs = CATALOG.filter((entry) => matches(entry.nameKeys)).map((entry) =>
    formatExerciseRef("builtin", entry.id),
  );
  const records = await db
    .select({
      id: exerciseLibrary.id,
      name: exerciseLibrary.name,
      nameVi: exerciseLibrary.nameVi,
      nameEn: exerciseLibrary.nameEn,
      nameZh: exerciseLibrary.nameZh,
    })
    .from(exerciseLibrary)
    .where(eq(exerciseLibrary.adminId, adminId));

  for (const record of records) {
    if (matches(customNameKeys(record))) {
      refs.push(formatExerciseRef("custom", record.id));
    }
  }
  return refs;
};

// The photo bytes of one custom exercise of this admin.
export const findExercisePhoto = async (adminId: number, id: number) => {
  const [record] = await db
    .select({
      mime: exerciseLibrary.photoMime,
      data: exerciseLibrary.photoData,
    })
    .from(exerciseLibrary)
    .where(
      and(eq(exerciseLibrary.id, id), eq(exerciseLibrary.adminId, adminId)),
    );

  return record?.mime && record.data
    ? { mime: record.mime, data: record.data }
    : null;
};

export const countCustomExercises = async (adminId: number) => {
  const [row] = await db
    .select({ total: count() })
    .from(exerciseLibrary)
    .where(eq(exerciseLibrary.adminId, adminId));

  return row.total;
};
