import { useTranslations } from "next-intl";

import type { ProgressSet } from "@/features/training-notes/types/exercise-progress";
import {
  formatSetChip,
  type ItemFormatter,
} from "@/features/training-notes/utils/note-format";
import { cn } from "@/utils/cn";

interface SessionSetChipsProps {
  sets: readonly ProgressSet[];
  // Index of the set to highlight; -1 for none.
  bestSetIndex: number;
  className?: string;
}

// The sets of one session as chips ("60 kg × 5"), the best one filled.
export const SessionSetChips = ({
  sets,
  bestSetIndex,
  className,
}: SessionSetChipsProps) => {
  const t = useTranslations("trainingNotes");
  const format: ItemFormatter = (key, values) => t(key, values);

  return (
    <ul className={cn("flex flex-wrap gap-1", className)}>
      {sets.map((set, index) => {
        const label = formatSetChip(
          {
            position: index,
            unit: set.unit,
            reps: set.reps,
            durationSec: set.seconds,
            weightKg: set.weightKg,
            note: null,
          },
          format,
        );
        const isBest = index === bestSetIndex;

        return (
          <li
            key={index}
            className={cn(
              "inline-flex h-6 items-center rounded-full border px-2 text-xs font-medium whitespace-nowrap tabular-nums",
              isBest
                ? "border-accent bg-accent text-accent-fg"
                : "border-line text-fg",
            )}
          >
            {label}
          </li>
        );
      })}
    </ul>
  );
};
