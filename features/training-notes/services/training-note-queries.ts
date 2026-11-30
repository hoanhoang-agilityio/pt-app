import "server-only";

import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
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
import type {
  TrainingNote,
  TrainingNoteRange,
} from "@/features/training-notes/types/training-note";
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
