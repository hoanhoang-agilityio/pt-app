"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  NOTE_MAX_ITEMS,
  SETS_PER_ITEM_MAX,
} from "@/features/training-notes/constants/limits";
import { saveTrainingNoteAction } from "@/features/training-notes/services/training-note-actions";
import type {
  TrainingNote,
  TrainingNoteItem,
} from "@/features/training-notes/types/training-note";
import {
  appendCopiedItems,
  createEmptyItem,
  createSetFrom,
  getNextKey,
  type ItemDraft,
  moveItem as reorderItems,
  type NoteDraft,
  type SetDraft,
  toCopyDraft,
  toDraft,
  toInput,
} from "@/features/training-notes/utils/note-draft";
import { trainingNoteSchema } from "@/features/training-notes/utils/note-schema";

const MOVED_TOAST_ID = "training-note-moved";
// How long the exercises just copied in stay highlighted.
const HIGHLIGHT_MS = 1500;

export const useNoteForm = (
  note: TrainingNote | null,
  today: string,
  onDone: () => void,
  // Which exercise of an existing note starts expanded.
  openIndex = 0,
  // An old note to start from: the form is a NEW note filled with its copy.
  copyFrom: TrainingNote | null = null,
) => {
  const t = useTranslations("trainingNotes.form");
  const [draft, setDraft] = useState<NoteDraft>(() =>
    copyFrom ? toCopyDraft(copyFrom, today) : toDraft(note, today, openIndex),
  );
  // The note the form was copied from, until the copy is discarded.
  const [copiedFrom, setCopiedFrom] = useState(copyFrom);
  // Keys of the exercises just copied in, shown highlighted for a moment.
  const [highlightedKeys, setHighlightedKeys] = useState<number[]>([]);
  const [error, setError] = useState<string>();
  const [isPending, startTransition] = useTransition();
  // One counter for item and set keys.
  const nextKey = useRef(getNextKey(draft));

  // The latest items, ahead of `draft` between a move and its re-render.
  const itemsRef = useRef(draft.items);

  useEffect(() => {
    itemsRef.current = draft.items;
  }, [draft.items]);

  useEffect(() => {
    if (highlightedKeys.length === 0) {
      return;
    }
    const id = setTimeout(() => setHighlightedKeys([]), HIGHLIGHT_MS);

    return () => clearTimeout(id);
  }, [highlightedKeys]);

  const newItem = () => createEmptyItem(nextKey.current++, nextKey.current++);

  const setField = (field: "date" | "title" | "note", value: string) =>
    setDraft((current) => ({ ...current, [field]: value }));

  const updateItem = (key: number, changes: Partial<ItemDraft>) =>
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.key === key ? { ...item, ...changes } : item,
      ),
    }));

  const updateItemSets = (
    itemKey: number,
    change: (sets: SetDraft[]) => SetDraft[],
  ) =>
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.key === itemKey ? { ...item, sets: change(item.sets) } : item,
      ),
    }));

  const updateSet = (
    itemKey: number,
    setKey: number,
    changes: Partial<SetDraft>,
  ) =>
    updateItemSets(itemKey, (sets) =>
      sets.map((set) => (set.key === setKey ? { ...set, ...changes } : set)),
    );

  // A new set copies the previous one; the limit is enforced here too.
  const addSet = (itemKey: number) =>
    updateItemSets(itemKey, (sets) => {
      const previous = sets.at(-1);

      return sets.length >= SETS_PER_ITEM_MAX || !previous
        ? sets
        : [...sets, createSetFrom(previous, nextKey.current++)];
    });

  // An exercise always keeps one set row to type into.
  const removeSet = (itemKey: number, setKey: number) =>
    updateItemSets(itemKey, (sets) =>
      sets.length < 2 ? sets : sets.filter((set) => set.key !== setKey),
    );

  const addItem = () =>
    setDraft((current) =>
      current.items.length >= NOTE_MAX_ITEMS
        ? current
        : { ...current, items: [...current.items, newItem()] },
    );

  const removeItem = (key: number) =>
    setDraft((current) => {
      const items = current.items.filter((item) => item.key !== key);

      // The form always keeps one row to type into.
      return { ...current, items: items.length > 0 ? items : [newItem()] };
    });

  // Adds exercises copied from old notes; a lone blank starter row is replaced.
  const addCopiedItems = (items: TrainingNoteItem[]) => {
    const next = appendCopiedItems(draft, items, nextKey.current);

    if (next === draft) {
      return;
    }
    nextKey.current = Math.max(nextKey.current, getNextKey(next));
    setDraft(next);
    setHighlightedKeys(
      next.items
        .filter((item) => !draft.items.some((old) => old.key === item.key))
        .map((item) => item.key),
    );
  };

  // Back to an empty new note: what was copied is dropped.
  const discardCopy = () => {
    const empty = toDraft(null, today);

    nextKey.current = getNextKey(empty);
    setDraft(empty);
    setCopiedFrom(null);
    setHighlightedKeys([]);
    setError(undefined);
  };

  // Moves an exercise to `toIndex`; false when nothing moved. The order is
  // read from a ref that a move updates at once, so two quick taps in one
  // render each see the result of the one before. `announce` is off for drops,
  // which the drag-and-drop announcements already cover.
  const moveItem = (key: number, toIndex: number, announce = true) => {
    const items = itemsRef.current;
    const moved = reorderItems(items, key, toIndex);

    if (moved === items) {
      return false;
    }
    const from = items.findIndex((item) => item.key === key);
    const to = moved.findIndex((item) => item.key === key);
    const name =
      items[from].name.trim() || t("exerciseFallback", { n: from + 1 });

    itemsRef.current = moved;
    setDraft((current) => ({ ...current, items: moved }));
    if (announce) {
      toast.message(
        t(to < from ? "movedUp" : "movedDown", { name, n: to + 1 }),
        { id: MOVED_TOAST_ID },
      );
    }
    return true;
  };

  const moveItemBy = (key: number, delta: number) => {
    const from = itemsRef.current.findIndex((item) => item.key === key);

    return from === -1 ? false : moveItem(key, from + delta);
  };

  // Expands the exercise a validation error points at, so the field to fix is
  // not hidden in a collapsed card.
  const openFailedItem = () => {
    const result = trainingNoteSchema.safeParse(toInput(draft));
    const path = result.success ? undefined : result.error.issues[0]?.path;
    const index = path?.[0] === "items" ? Number(path[1]) : null;

    if (index === null) {
      return;
    }
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, position) =>
        position === index ? { ...item, open: true } : item,
      ),
    }));
  };

  const submit = () => {
    setError(undefined);
    startTransition(async () => {
      const result = await saveTrainingNoteAction(toInput(draft, note?.id));

      if (result.status !== "success") {
        setError(result.message);
        openFailedItem();
        return;
      }
      toast.success(t("saved"));
      onDone();
    });
  };

  return {
    draft,
    copiedFrom,
    highlightedKeys,
    error,
    isPending,
    canAddItem: draft.items.length < NOTE_MAX_ITEMS,
    setField,
    updateItem,
    updateSet,
    addSet,
    removeSet,
    addItem,
    removeItem,
    addCopiedItems,
    discardCopy,
    moveItem,
    moveItemBy,
    submit,
  };
};
