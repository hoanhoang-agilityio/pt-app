import type {
  TrainingNote,
  TrainingNoteItem,
} from "@/features/training-notes/types/training-note";

// One note in the "copy from an old note" list: the exercises that are shown
// for the current search, and whether the note opens by itself.
export interface CopySourceNote {
  note: TrainingNote;
  items: TrainingNoteItem[];
  // Found through its exercises only: opened so the matches are in view.
  isAutoOpen: boolean;
}

// Case-insensitive, trimmed: how "already in the note" is decided.
export const toItemNameKey = (name: string) => name.trim().toLowerCase();

// Narrows the notes the server returned for `query`. A note whose title
// matches shows all its exercises; any other note shows only the exercises
// whose name or exercise note matches and is dropped when none does (the server also matches
// the free text, which has nothing to copy). Notes without exercises, and the
// one being edited, are never listed. Order is kept (newest first).
export const filterCopySourceNotes = (
  notes: TrainingNote[],
  query: string,
  excludeNoteId?: number,
): CopySourceNote[] => {
  const needle = toItemNameKey(query);

  return notes.flatMap<CopySourceNote>((note) => {
    if (note.id === excludeNoteId || note.items.length === 0) {
      return [];
    }
    if (needle === "" || toItemNameKey(note.title ?? "").includes(needle)) {
      return [{ note, items: note.items, isAutoOpen: false }];
    }
    const items = note.items.filter(
      (item) =>
        toItemNameKey(item.exerciseName).includes(needle) ||
        toItemNameKey(item.note ?? "").includes(needle),
    );

    return items.length === 0 ? [] : [{ note, items, isAutoOpen: true }];
  });
};
