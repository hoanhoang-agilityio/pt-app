import { Trophy } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/utils/cn";

interface PrBadgeProps {
  // Text of the gain ("+5 kg"); the badge is just "PR" without it.
  gain?: string;
  className?: string;
}

// A new-record marker: trophy, "PR" and, when known, how much it beat the old
// record by.
export const PrBadge = ({ gain, className }: PrBadgeProps) => {
  const t = useTranslations("trainingNotes.stats.pr");

  return (
    <span
      role="img"
      aria-label={gain ? `${t("aria")}, ${gain}` : t("aria")}
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--accent)_16%,var(--surface))] px-2 text-xs font-bold text-accent tabular-nums",
        className,
      )}
    >
      <Trophy className="size-3.5" aria-hidden />
      <span aria-hidden>{t("badge")}</span>
      {gain && (
        <span aria-hidden className="font-semibold">
          {gain}
        </span>
      )}
    </span>
  );
};
