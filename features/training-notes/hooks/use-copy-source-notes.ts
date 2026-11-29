"use client";

import { useEffect, useState } from "react";

import { useDebouncedValue } from "@/features/exercise-library/hooks/use-debounced-value";
import { listCopySourceNotesAction } from "@/features/training-notes/services/training-note-actions";
import type { TrainingNote } from "@/features/training-notes/types/training-note";

// Delay between the last keystroke and the request.
const SEARCH_DEBOUNCE_MS = 250;

interface Settled {
  key: string;
  // The search the notes answer: the list is narrowed with this one, not the
  // text typed since.
  q: string;
  notes: TrainingNote[];
  hasError: boolean;
  // The action's error, with the reference id to find its log line.
  message?: string;
  reference?: string;
}

// Debounced search over the admin's past notes for the note picker. Loading
// is derived: the last settled result belongs to another request than the
// current one. The previous notes stay in view meanwhile.
export const useCopySourceNotes = (query: string, isEnabled = true) => {
  const [retryCount, setRetryCount] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const q = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const key = JSON.stringify([q, retryCount]);

  useEffect(() => {
    if (!isEnabled) {
      return;
    }
    let isCurrent = true;

    listCopySourceNotesAction({ q })
      .then((result) => {
        if (isCurrent) {
          setSettled({
            key,
            q,
            notes: result.status === "success" ? result.notes : [],
            hasError: result.status !== "success",
            message: result.status === "success" ? undefined : result.message,
            reference:
              result.status === "success" ? undefined : result.reference,
          });
        }
      })
      .catch(() => {
        if (isCurrent) {
          setSettled({ key, q, notes: [], hasError: true });
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [isEnabled, key, q]);

  return {
    notes: settled?.notes ?? [],
    settledQuery: settled?.q ?? "",
    isLoading: isEnabled && settled?.key !== key,
    hasError: settled?.key === key && settled.hasError,
    errorMessage: settled?.key === key ? settled.message : undefined,
    errorReference: settled?.key === key ? settled.reference : undefined,
    retry: () => setRetryCount((count) => count + 1),
  };
};
