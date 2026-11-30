import type { FilterSelection } from "@/components/common/FilterPanel/types";
import type { ExerciseProgressSummary } from "@/features/training-notes/types/exercise-progress";
import { toNameKey } from "@/utils/name";

export type ProgressFilterGroup = "muscle" | "source" | "kind";

export const PROGRESS_FILTER_GROUPS = ["muscle", "source", "kind"] as const;

// Within a group an exercise matches any selected value (OR); across groups it
// must match every group that has a selection (AND). The name search matches
// every typed word, ignoring case and accents.
export const filterProgress = (
  items: readonly ExerciseProgressSummary[],
  query: string,
  selected: FilterSelection<ProgressFilterGroup>,
): ExerciseProgressSummary[] => {
  const words = toNameKey(query).split(" ").filter(Boolean);
  const muscles = selected.muscle ?? [];
  const sources = selected.source ?? [];
  const kinds = selected.kind ?? [];

  return items.filter((item) => {
    const name = toNameKey(item.name);

    return (
      words.every((word) => name.includes(word)) &&
      (muscles.length === 0 ||
        item.muscles.some((muscle) => muscles.includes(muscle))) &&
      (sources.length === 0 || sources.includes(item.source)) &&
      (kinds.length === 0 || kinds.includes(item.kind))
    );
  });
};
