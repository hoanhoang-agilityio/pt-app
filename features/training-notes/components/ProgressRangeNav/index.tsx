import Link from "next/link";
import { useTranslations } from "next-intl";

import type { ProgressRange } from "@/features/training-notes/types/exercise-progress";
import { PROGRESS_RANGES } from "@/features/training-notes/utils/exercise-progress";
import { cn } from "@/utils/cn";

interface ProgressRangeNavProps {
  range: ProgressRange;
  // Where each range links to.
  getHref: (range: ProgressRange) => string;
}

// 4 weeks / 3 months / all, as links so the server renders the chosen range.
export const ProgressRangeNav = ({ range, getHref }: ProgressRangeNavProps) => {
  const t = useTranslations("trainingNotes.stats");

  return (
    <nav
      aria-label={t("rangeLabel")}
      className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1"
    >
      {PROGRESS_RANGES.map((value) => (
        <Link
          key={value}
          href={getHref(value)}
          replace
          scroll={false}
          prefetch={false}
          aria-current={range === value ? "true" : undefined}
          className={cn(
            "inline-flex min-h-10 items-center justify-center rounded-lg text-sm font-semibold transition focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none",
            range === value
              ? "bg-accent text-accent-fg"
              : "text-fg active:bg-line/60",
          )}
        >
          {t(`ranges.${value}`)}
        </Link>
      ))}
    </nav>
  );
};
