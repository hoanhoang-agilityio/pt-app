"use client";

import { useTranslations } from "next-intl";

import type { FilterGroupConfig } from "@/components/common/FilterPanel/types";
import {
  FILTER_GROUPS,
  FILTER_OPTIONS,
  type FilterGroup,
} from "@/features/exercise-library/constants/filters";
import type {
  CategoryKey,
  EquipmentKey,
  LevelKey,
} from "@/features/exercise-library/constants/labels";
import type { MuscleKey } from "@/features/exercise-library/constants/muscles";

// The exercise filters as the common filter components take them: every group
// in display order with translated labels.
export const useExerciseFilterGroups = (): FilterGroupConfig<FilterGroup>[] => {
  const t = useTranslations("exerciseLibrary.filter");
  const tMuscles = useTranslations("exerciseLibrary.muscles");
  const tEquipment = useTranslations("exerciseLibrary.equipmentNames");
  const tLevels = useTranslations("exerciseLibrary.levels");
  const tCategories = useTranslations("exerciseLibrary.categories");

  const labelOf = (group: FilterGroup, key: string): string => {
    switch (group) {
      case "muscles":
        return tMuscles(key as MuscleKey);
      case "equipment":
        return tEquipment(key as EquipmentKey);
      case "levels":
        return tLevels(key as LevelKey);
      case "categories":
        return tCategories(key as CategoryKey);
    }
  };

  return FILTER_GROUPS.map((group) => ({
    key: group,
    label: t(`groups.${group}`),
    options: FILTER_OPTIONS[group].map((value) => ({
      value,
      label: labelOf(group, value),
    })),
  }));
};
