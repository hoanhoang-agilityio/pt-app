"use client";

import { useLocale, useTranslations } from "next-intl";

import type { ProgressMetric } from "@/features/training-notes/types/exercise-progress";
import { parseLocale } from "@/utils/locale";
import { formatDayMonth } from "@/utils/week";

// Texts for numbers and dates of the progress screens: "62,5 kg", "27/11".
export const useProgressFormat = () => {
  const t = useTranslations("trainingNotes.stats");
  const locale = parseLocale(useLocale());

  return {
    formatValue: (metric: ProgressMetric, value: number) =>
      t(`units.${metric}`, { value }),
    formatGain: (metric: ProgressMetric, delta: number) =>
      t(`pr.${metric}`, { delta }),
    formatDate: (date: string) => formatDayMonth(date, locale),
  };
};
