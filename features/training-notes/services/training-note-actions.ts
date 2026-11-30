"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";

import { ROUTES } from "@/constants/routes";
import { db } from "@/db";
import {
  adminTrainingNoteItems,
  adminTrainingNotes,
  adminTrainingNoteSets,
} from "@/db/schema";
import { findExerciseLinks } from "@/features/exercise-library/services/exercise-queries";
import { SEARCH_QUERY_MAX } from "@/features/training-notes/constants/limits";
import { TRAINING_NOTE_MESSAGES } from "@/features/training-notes/constants/messages";
import { listTrainingNotes } from "@/features/training-notes/services/training-note-queries";
import type { TrainingNote } from "@/features/training-notes/types/training-note";
import {
  type TrainingNoteInput,
  trainingNoteSchema,
} from "@/features/training-notes/utils/note-schema";
import { withResultErrorHandling } from "@/services/action-errors";
import { requireAdmin } from "@/services/auth-guard";
import type { ActionErrorResult } from "@/types/error";
import { parseLocale } from "@/utils/locale";

const noteIdSchema = z.number().int().positive();

type SaveTrainingNoteResult =
  { status: "success"; id: number } | ActionErrorResult;

const copySourceInputSchema = z.object({ q: z.string().max(SEARCH_QUERY_MAX) });

const notFound = (): ActionErrorResult => ({
  status: "error",
  message: TRAINING_NOTE_MESSAGES.NOT_FOUND,
});

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Deletes the exercises of a note and their sets, sets first.
const deleteItemsWithSets = async (tx: Tx, noteId: number) => {
  const existing = await tx
    .select({ id: adminTrainingNoteItems.id })
    .from(adminTrainingNoteItems)
    .where(eq(adminTrainingNoteItems.noteId, noteId));

  if (existing.length > 0) {
    await tx.delete(adminTrainingNoteSets).where(
      inArray(
        adminTrainingNoteSets.itemId,
        existing.map((row) => row.id),
      ),
    );
  }
  await tx
    .delete(adminTrainingNoteItems)
    .where(eq(adminTrainingNoteItems.noteId, noteId));
};

// Creates a note, or updates one when `id` is given. Every admin keeps their
// own notes: an id that belongs to someone else is "not found", never edited.
export const saveTrainingNoteAction = withResultErrorHandling(
  "saveTrainingNote",
  async (input: TrainingNoteInput): Promise<SaveTrainingNoteResult> => {
    const admin = await requireAdmin();

    const parsed = trainingNoteSchema.safeParse(input);

    if (!parsed.success) {
      return {
        status: "error",
        message: parsed.error.issues[0]?.message ?? "",
      };
    }
    const { id, date, title, note, items } = parsed.data;
    // Only refs that exist for this admin are stored: a deleted or foreign
    // custom exercise, or an unknown built-in, saves as free text.
    const liveRefs = await findExerciseLinks(
      admin.id,
      items.map((item) => item.exerciseRef),
      parseLocale(await getLocale()),
    );

    const savedId = await db.transaction(async (tx) => {
      let noteId: number;

      if (id === undefined) {
        const [created] = await tx
          .insert(adminTrainingNotes)
          .values({ adminId: admin.id, date, title, note })
          .returning({ id: adminTrainingNotes.id });

        noteId = created.id;
      } else {
        const [updated] = await tx
          .update(adminTrainingNotes)
          .set({ date, title, note, updatedAt: sql`(unixepoch())` })
          .where(
            and(
              eq(adminTrainingNotes.id, id),
              eq(adminTrainingNotes.adminId, admin.id),
            ),
          )
          .returning({ id: adminTrainingNotes.id });

        if (!updated) {
          return null;
        }
        noteId = updated.id;
        // No cascade in production (foreign keys are off): sets first.
        await deleteItemsWithSets(tx, noteId);
      }
      if (items.length > 0) {
        // The legacy sets/reps/duration/weight columns are no longer written.
        const inserted = await tx
          .insert(adminTrainingNoteItems)
          .values(
            items.map((item, position) => ({
              noteId,
              position,
              exerciseName: item.exerciseName,
              exerciseRef:
                item.exerciseRef && liveRefs.has(item.exerciseRef)
                  ? item.exerciseRef
                  : null,
              note: item.note,
            })),
          )
          .returning({
            id: adminTrainingNoteItems.id,
            position: adminTrainingNoteItems.position,
          });
        const itemIds = new Map(inserted.map((row) => [row.position, row.id]));
        // The unit is not stored: duration_sec set means a timed set.
        const setRows = items.flatMap((item, itemPosition) =>
          item.sets.map((set, position) => ({
            itemId: itemIds.get(itemPosition) as number,
            position,
            reps: set.unit === "reps" ? set.reps : null,
            durationSec: set.unit === "seconds" ? set.durationSec : null,
            weightKg: set.weightKg,
            note: set.note,
          })),
        );

        if (setRows.length > 0) {
          await tx.insert(adminTrainingNoteSets).values(setRows);
        }
      }
      return noteId;
    });

    if (savedId === null) {
      return notFound();
    }
    revalidatePath(ROUTES.ADMIN_NOTES);
    // "layout" covers the stats list and every exercise page under it.
    revalidatePath(ROUTES.ADMIN_NOTES_STATS, "layout");
    return { status: "success", id: savedId };
  },
);

// Deletes one of the caller's notes with its exercises and sets. Cascade does
// not fire in production, so the children are deleted explicitly, in one
// transaction, after the owner check.
export const deleteTrainingNoteAction = withResultErrorHandling(
  "deleteTrainingNote",
  async (noteId: number) => {
    const admin = await requireAdmin();

    const id = noteIdSchema.safeParse(noteId);

    if (!id.success) {
      return notFound();
    }
    const deleted = await db.transaction(async (tx) => {
      const [owned] = await tx
        .select({ id: adminTrainingNotes.id })
        .from(adminTrainingNotes)
        .where(
          and(
            eq(adminTrainingNotes.id, id.data),
            eq(adminTrainingNotes.adminId, admin.id),
          ),
        );

      if (!owned) {
        return false;
      }
      await deleteItemsWithSets(tx, owned.id);
      await tx
        .delete(adminTrainingNotes)
        .where(eq(adminTrainingNotes.id, owned.id));
      return true;
    });

    if (!deleted) {
      return notFound();
    }
    revalidatePath(ROUTES.ADMIN_NOTES);
    // "layout" covers the stats list and every exercise page under it.
    revalidatePath(ROUTES.ADMIN_NOTES_STATS, "layout");
    return { status: "success" as const };
  },
);

// Read-only: the caller's own notes for the "take exercises from an old note"
// picker, searched by title, free text or exercise name. Always the whole
// history, whatever range the notes page is filtered to.
export const listCopySourceNotesAction = withResultErrorHandling(
  "listCopySourceNotes",
  async (input: {
    q: string;
  }): Promise<
    { status: "success"; notes: TrainingNote[] } | ActionErrorResult
  > => {
    const admin = await requireAdmin();

    const parsed = copySourceInputSchema.safeParse(input);

    if (!parsed.success) {
      return {
        status: "error",
        message: TRAINING_NOTE_MESSAGES.QUERY_INVALID,
      };
    }
    const notes = await listTrainingNotes(admin.id, {
      q: parsed.data.q,
      range: "all",
      locale: parseLocale(await getLocale()),
    });

    return { status: "success", notes };
  },
);
