import { z } from "zod";

import {
  DEFAULT_PROGRESS_RANGE,
  PROGRESS_RANGES,
} from "@/features/training-notes/utils/exercise-progress";

// Longest key: a library ref ("b:" + a 100 character id) or a name.
export const EXERCISE_KEY_MAX = 120;

export const exerciseKeySchema = z.string().trim().min(1).max(EXERCISE_KEY_MAX);

// An unknown range (a hand-edited URL) reads as the default, never an error.
export const progressRangeSchema = z
  .enum(PROGRESS_RANGES)
  .catch(DEFAULT_PROGRESS_RANGE);

// A key from a URL segment. Next hands the segment over as the browser sent
// it, so it is decoded here; a stray "%" that is not an escape stays as typed.
export const parseExerciseKey = (segment: string): string | null => {
  let decoded = segment;

  try {
    decoded = decodeURIComponent(segment);
  } catch {
    decoded = segment;
  }
  const parsed = exerciseKeySchema.safeParse(decoded);

  return parsed.success ? parsed.data : null;
};
