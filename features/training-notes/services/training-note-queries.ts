import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";

import { TIME_ZONE } from "@/constants/time";
import { db } from "@/db";
import {
  adminTrainingNoteItems,
  adminTrainingNotes,
  adminTrainingNoteSets,
} from "@/db/schema";
import {
  findExerciseLinks,
  findExerciseRefsByName,
} from "@/features/exercise-library/services/exercise-queries";
import type { ExerciseLink } from "@/features/exercise-library/types/exercise";
import { parseExerciseRef } from "@/features/exercise-library/utils/exercise-ref";
import type {
  ExerciseProgress,
  ProgressRange,
} from "@/features/training-notes/types/exercise-progress";
import type {
  TrainingNote,
  TrainingNoteRange,
} from "@/features/training-notes/types/training-note";
import {
  computeExerciseProgress,
  findExerciseProgress,
} from "@/features/training-notes/utils/exercise-progress";
import { displayExerciseName } from "@/features/training-notes/utils/note-exercise-name";
import { getRangeBounds } from "@/features/training-notes/utils/note-filters";
import { toItemSets } from "@/features/training-notes/utils/note-sets";
import { DEFAULT_LOCALE, type Locale } from "@/utils/locale";
import { getTodayDate } from "@/utils/week";

// Enough for years of sessions; the list is a log, not an archive browser.
const NOTES_LIMIT = 500;

// "50%" must search for a literal percent sign, not everything.
export const toLikePattern = (query: string) =>
  `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

interface ListOptions {
  q?: string;
  range?: TrainingNoteRange;
  // "YYYY-MM-DD"; defaults to today in the app time zone.
  today?: string;
  // The app language: exercise names are shown in it.
  // Defaults to Vietnamese.
  locale?: Locale;
}

const toMuscles = (link: ExerciseLink | null | undefined) =>
  link ? { primary: link.primary, secondary: link.secondary } : null;

// The notes of ONE admin, newest day first, with their exercises in order.
// The admin id is always part of the query: notes are private.
export const listTrainingNotes = async (
  adminId: number,
  { q = "", range = "all", today, locale = DEFAULT_LOCALE }: ListOptions = {},
): Promise<TrainingNote[]> => {
  const search = q.trim();
  // Items whose exercise has a name in ANY language matching the search, so
  // "squat" finds a note saved as "Gánh tạ đòn".
  const matchingRefs =
    search === "" ? [] : await findExerciseRefsByName(adminId, search);
  const pattern = toLikePattern(search);
  const bounds = getRangeBounds(range, today ?? getTodayDate(TIME_ZONE));
  const notes = await db
    .select({
      id: adminTrainingNotes.id,
      date: adminTrainingNotes.date,
      title: adminTrainingNotes.title,
      note: adminTrainingNotes.note,
    })
    .from(adminTrainingNotes)
    .where(
      and(
        eq(adminTrainingNotes.adminId, adminId),
        bounds ? gte(adminTrainingNotes.date, bounds.from) : undefined,
        bounds ? lte(adminTrainingNotes.date, bounds.to) : undefined,
        // Searched before the limit, so an old match is never cut off.
        search === ""
          ? undefined
          : or(
              sql`${adminTrainingNotes.title} LIKE ${pattern} ESCAPE '\\'`,
              sql`${adminTrainingNotes.note} LIKE ${pattern} ESCAPE '\\'`,
              exists(
                db
                  .select({ one: sql`1` })
                  .from(adminTrainingNoteItems)
                  .where(
                    and(
                      eq(adminTrainingNoteItems.noteId, adminTrainingNotes.id),
                      or(
                        sql`${adminTrainingNoteItems.exerciseName} LIKE ${pattern} ESCAPE '\\'`,
                        matchingRefs.length > 0
                          ? inArray(
                              adminTrainingNoteItems.exerciseRef,
                              matchingRefs,
                            )
                          : undefined,
                        sql`${adminTrainingNoteItems.note} LIKE ${pattern} ESCAPE '\\'`,
                      ),
                    ),
                  ),
              ),
            ),
      ),
    )
    .orderBy(desc(adminTrainingNotes.date), desc(adminTrainingNotes.id))
    .limit(NOTES_LIMIT);

  if (notes.length === 0) {
    return [];
  }
  const items = await db
    .select({
      id: adminTrainingNoteItems.id,
      noteId: adminTrainingNoteItems.noteId,
      position: adminTrainingNoteItems.position,
      exerciseName: adminTrainingNoteItems.exerciseName,
      exerciseRef: adminTrainingNoteItems.exerciseRef,
      note: adminTrainingNoteItems.note,
      sets: adminTrainingNoteItems.sets,
      reps: adminTrainingNoteItems.reps,
      durationSec: adminTrainingNoteItems.durationSec,
      weightKg: adminTrainingNoteItems.weightKg,
    })
    .from(adminTrainingNoteItems)
    .where(
      inArray(
        adminTrainingNoteItems.noteId,
        notes.map((note) => note.id),
      ),
    )
    .orderBy(
      asc(adminTrainingNoteItems.position),
      asc(adminTrainingNoteItems.id),
    );

  // Sets of all listed exercises in one query; exercises without rows fall
  // back to their legacy columns.
  const setRows =
    items.length === 0
      ? []
      : await db
          .select({
            itemId: adminTrainingNoteSets.itemId,
            position: adminTrainingNoteSets.position,
            reps: adminTrainingNoteSets.reps,
            durationSec: adminTrainingNoteSets.durationSec,
            weightKg: adminTrainingNoteSets.weightKg,
            note: adminTrainingNoteSets.note,
          })
          .from(adminTrainingNoteSets)
          .where(
            inArray(
              adminTrainingNoteSets.itemId,
              items.map((item) => item.id),
            ),
          )
          .orderBy(
            asc(adminTrainingNoteSets.itemId),
            asc(adminTrainingNoteSets.position),
          );
  const setsByItem = Map.groupBy(setRows, (row) => row.itemId);
  // Refs to a deleted exercise are not found here, so they read as no link.
  const links = await findExerciseLinks(
    adminId,
    items.map((item) => item.exerciseRef),
    locale,
  );

  return notes.map((note) => ({
    ...note,
    items: items
      .filter((item) => item.noteId === note.id)
      .map((item) => ({
        id: item.id,
        position: item.position,
        exerciseName: displayExerciseName(
          item.exerciseName,
          item.exerciseRef ? links.get(item.exerciseRef) : null,
        ),
        exerciseRef:
          item.exerciseRef && links.has(item.exerciseRef)
            ? item.exerciseRef
            : null,
        savedRef: item.exerciseRef,
        muscles: toMuscles(
          item.exerciseRef ? links.get(item.exerciseRef) : null,
        ),
        note: item.note,
        sets: toItemSets(item, setsByItem.get(item.id) ?? []),
      })),
  }));
};

const SUGGESTION_LIMIT = 100;

// Exercise names this admin has used before, for the exercise field's
// suggestions (most recent first). A name that is still its exercise's own is
// shown in the app language, so the same exercise appears once.
export const listExerciseNames = async (
  adminId: number,
  locale: Locale = DEFAULT_LOCALE,
): Promise<string[]> => {
  const rows = await db
    .selectDistinct({
      name: adminTrainingNoteItems.exerciseName,
      ref: adminTrainingNoteItems.exerciseRef,
      date: adminTrainingNotes.date,
    })
    .from(adminTrainingNoteItems)
    .innerJoin(
      adminTrainingNotes,
      eq(adminTrainingNoteItems.noteId, adminTrainingNotes.id),
    )
    .where(eq(adminTrainingNotes.adminId, adminId))
    .orderBy(desc(adminTrainingNotes.date))
    .limit(SUGGESTION_LIMIT * 10);
  const links = await findExerciseLinks(
    adminId,
    rows.map((row) => row.ref),
    locale,
  );

  return [
    ...new Set(
      rows.map((row) =>
        displayExerciseName(row.name, row.ref ? links.get(row.ref) : null),
      ),
    ),
  ].slice(0, SUGGESTION_LIMIT);
};

// The whole history of ONE admin up to `today`, for the progress stats: every
// exercise with its sets, three queries joined on the admin's notes (no id
// lists, so a long history stays under the SQL variable limit). Unlike the
// notes list, the library ref is kept even when the exercise was deleted, so
// its statistics keep running under the saved name.
// `only` narrows the read to one exercise: the items with that library ref, or
// (a name key) the items without any ref, which are the only ones a name key
// can match. The notes of the exercise are still all of its history.
type ProgressScope = "all" | { ref: string } | { freeText: true };

const listProgressNotes = async (
  adminId: number,
  today: string,
  only: ProgressScope = "all",
  locale: Locale = DEFAULT_LOCALE,
): Promise<TrainingNote[]> => {
  const itemFilter =
    only === "all"
      ? undefined
      : "ref" in only
        ? eq(adminTrainingNoteItems.exerciseRef, only.ref)
        : isNull(adminTrainingNoteItems.exerciseRef);
  const owned = and(
    eq(adminTrainingNotes.adminId, adminId),
    lte(adminTrainingNotes.date, today),
  );
  const ownedItems = and(owned, itemFilter);
  const ownedNotes = and(
    owned,
    itemFilter
      ? exists(
          db
            .select({ one: sql`1` })
            .from(adminTrainingNoteItems)
            .where(
              and(
                eq(adminTrainingNoteItems.noteId, adminTrainingNotes.id),
                itemFilter,
              ),
            ),
        )
      : undefined,
  );
  const [notes, items, setRows] = await Promise.all([
    db
      .select({
        id: adminTrainingNotes.id,
        date: adminTrainingNotes.date,
        title: adminTrainingNotes.title,
        note: adminTrainingNotes.note,
      })
      .from(adminTrainingNotes)
      .where(ownedNotes),
    db
      .select({
        id: adminTrainingNoteItems.id,
        noteId: adminTrainingNoteItems.noteId,
        position: adminTrainingNoteItems.position,
        exerciseName: adminTrainingNoteItems.exerciseName,
        exerciseRef: adminTrainingNoteItems.exerciseRef,
        note: adminTrainingNoteItems.note,
        sets: adminTrainingNoteItems.sets,
        reps: adminTrainingNoteItems.reps,
        durationSec: adminTrainingNoteItems.durationSec,
        weightKg: adminTrainingNoteItems.weightKg,
      })
      .from(adminTrainingNoteItems)
      .innerJoin(
        adminTrainingNotes,
        eq(adminTrainingNoteItems.noteId, adminTrainingNotes.id),
      )
      .where(ownedItems)
      .orderBy(
        asc(adminTrainingNoteItems.position),
        asc(adminTrainingNoteItems.id),
      ),
    db
      .select({
        itemId: adminTrainingNoteSets.itemId,
        position: adminTrainingNoteSets.position,
        reps: adminTrainingNoteSets.reps,
        durationSec: adminTrainingNoteSets.durationSec,
        weightKg: adminTrainingNoteSets.weightKg,
        note: adminTrainingNoteSets.note,
      })
      .from(adminTrainingNoteSets)
      .innerJoin(
        adminTrainingNoteItems,
        eq(adminTrainingNoteSets.itemId, adminTrainingNoteItems.id),
      )
      .innerJoin(
        adminTrainingNotes,
        eq(adminTrainingNoteItems.noteId, adminTrainingNotes.id),
      )
      .where(ownedItems)
      .orderBy(
        asc(adminTrainingNoteSets.itemId),
        asc(adminTrainingNoteSets.position),
      ),
  ]);
  const setsByItem = Map.groupBy(setRows, (row) => row.itemId);
  const itemsByNote = Map.groupBy(items, (item) => item.noteId);
  // Muscles for the filter and the name in the app language; a deleted
  // exercise has no link, so it keeps its saved name and no muscles. Grouping
  // keys use the ref (linked) or the free-typed name (never localized), so
  // localizing the label does not change them.
  const links = await findExerciseLinks(
    adminId,
    items.map((item) => item.exerciseRef),
    locale,
  );

  return notes.map((note) => ({
    ...note,
    items: (itemsByNote.get(note.id) ?? []).map((item) => ({
      id: item.id,
      position: item.position,
      exerciseName: displayExerciseName(
        item.exerciseName,
        item.exerciseRef ? links.get(item.exerciseRef) : null,
      ),
      exerciseRef: item.exerciseRef,
      muscles: toMuscles(item.exerciseRef ? links.get(item.exerciseRef) : null),
      note: item.note,
      sets: toItemSets(item, setsByItem.get(item.id) ?? []),
    })),
  }));
};

// Progress of every exercise of ONE admin (their own notes only) in the range.
export const listExerciseProgress = async (
  adminId: number,
  range: ProgressRange,
  today = getTodayDate(TIME_ZONE),
  locale: Locale = DEFAULT_LOCALE,
): Promise<ExerciseProgress[]> =>
  computeExerciseProgress(
    await listProgressNotes(adminId, today, "all", locale),
    {
      range,
      today,
    },
  );

// One exercise by key, or null when this admin has no such exercise. Only the
// rows of that exercise are read.
export const getExerciseProgress = async (
  adminId: number,
  range: ProgressRange,
  exerciseKey: string,
  today = getTodayDate(TIME_ZONE),
  locale: Locale = DEFAULT_LOCALE,
): Promise<ExerciseProgress | null> => {
  const only: ProgressScope = parseExerciseRef(exerciseKey)
    ? { ref: exerciseKey }
    : { freeText: true };

  return findExerciseProgress(
    computeExerciseProgress(
      await listProgressNotes(adminId, today, only, locale),
      {
        range,
        today,
      },
    ),
    exerciseKey,
  );
};
