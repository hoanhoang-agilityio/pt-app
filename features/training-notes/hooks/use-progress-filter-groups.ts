"use client";

import { useTranslations } from "next-intl";

import type { FilterGroupConfig } from "@/components/common/FilterPanel/types";
import { MUSCLE_KEYS } from "@/features/exercise-library/constants/muscles";
import type { ExerciseProgressSummary } from "@/features/training-notes/types/exercise-progress";
import type { ProgressFilterGroup } from "@/features/training-notes/utils/progress-filters";

const SOURCES = ["builtin", "custom", "free"] as const;
const KINDS = ["weighted", "bodyweight", "timed"] as const;

// The filter groups of the stats list: muscle (only the muscles of linked
// exercises on the list), source and kind, each offering only the values the
// list has. A group with fewer than two values to choose from is left out.
export const useProgressFilterGroups = (
  items: readonly ExerciseProgressSummary[],
): FilterGroupConfig<ProgressFilterGroup>[] => {
  const t = useTranslations("trainingNotes.stats");
  const tMuscles = useTranslations("exerciseLibrary.muscles");
  const muscles = MUSCLE_KEYS.filter((muscle) =>
    items.some((item) => item.muscles.includes(muscle)),
  );
  const sources = SOURCES.filter((source) =>
    items.some((item) => item.source === source),
  );
  const kinds = KINDS.filter((kind) =>
    items.some((item) => item.kind === kind),
  );
  const groups: FilterGroupConfig<ProgressFilterGroup>[] = [
    {
      key: "muscle",
      label: t("filterGroups.muscle"),
      options: muscles.map((value) => ({ value, label: tMuscles(value) })),
    },
    {
      key: "source",
      label: t("filterGroups.source"),
      options: sources.map((value) => ({
        value,
        label: t(`sources.${value}`),
      })),
    },
    {
      key: "kind",
      label: t("filterGroups.kind"),
      options: kinds.map((value) => ({ value, label: t(`kinds.${value}`) })),
    },
  ];

  return groups.filter((group) => group.options.length > 1);
};
