import {
  ArrowDown,
  ArrowUp,
  Dumbbell,
  Minus,
  PersonStanding,
  Sparkles,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { PrBadge } from "@/features/training-notes/components/PrBadge";
import { ProgressSparkline } from "@/features/training-notes/components/ProgressSparkline";
import { useProgressFormat } from "@/features/training-notes/hooks/use-progress-format";
import type {
  ExerciseProgressSummary,
  ProgressKind,
} from "@/features/training-notes/types/exercise-progress";
import {
  formatSetChip,
  type ItemFormatter,
} from "@/features/training-notes/utils/note-format";
import { cn } from "@/utils/cn";

const KIND_ICONS = {
  weighted: Dumbbell,
  bodyweight: PersonStanding,
  timed: Timer,
} as const satisfies Record<ProgressKind, unknown>;

interface ExerciseProgressRowProps {
  summary: ExerciseProgressSummary;
  href: string;
}

// One exercise in the stats list: kind icon, name, best set, record badge,
// sparkline and trend. The whole row opens the exercise.
export const ExerciseProgressRow = ({
  summary,
  href,
}: ExerciseProgressRowProps) => {
  const t = useTranslations("trainingNotes.stats");
  const tNotes = useTranslations("trainingNotes");
  const { formatValue, formatGain } = useProgressFormat();
  const Icon = KIND_ICONS[summary.kind];
  const format: ItemFormatter = (key, values) => tNotes(key, values);
  const { best, trend, recentPr } = summary;
  const bestText =
    best === null
      ? null
      : formatSetChip(
          best.seconds !== null
            ? {
                position: 0,
                unit: "seconds",
                reps: null,
                durationSec: best.seconds,
                weightKg: null,
                note: null,
              }
            : {
                position: 0,
                unit: "reps",
                reps: best.reps,
                durationSec: null,
                weightKg: best.kg,
                note: null,
              },
          format,
        );
  const delta = trend?.delta ?? null;
  const TrendIcon =
    delta === null
      ? Sparkles
      : delta > 0
        ? ArrowUp
        : delta < 0
          ? ArrowDown
          : Minus;
  const trendText =
    trend === null || delta === null
      ? t("trend.new")
      : delta === 0
        ? t("trend.flat")
        : formatValue(trend.metric, Math.abs(delta));
  const trendLabel =
    trend === null || delta === null || delta === 0
      ? trendText
      : t(delta > 0 ? "trend.up" : "trend.down", { delta: trendText });

  return (
    <li>
      <Link
        href={href}
        prefetch={false}
        className="flex min-h-[4.5rem] items-center gap-3 rounded-2xl border border-line bg-surface p-3 transition active:bg-line/40 focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-accent/40 bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-accent">
          <Icon className="size-5" aria-hidden />
        </span>
        <span className="grid min-w-0 flex-1 gap-1">
          <span className="text-base leading-tight font-semibold text-fg [overflow-wrap:anywhere]">
            {summary.name}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted tabular-nums">
            {bestText && (
              <span className="font-medium text-fg">{bestText}</span>
            )}
            <span>{t("sessions", { count: summary.sessionsInRange })}</span>
            {recentPr && (
              <PrBadge gain={formatGain(recentPr.kind, recentPr.delta)} />
            )}
          </span>
        </span>
        <span className="grid shrink-0 justify-items-end gap-1">
          <ProgressSparkline values={summary.spark} className="text-accent" />
          <span
            className={cn(
              "inline-flex items-center gap-1 text-xs font-semibold tabular-nums",
              delta !== null && delta > 0 ? "text-success" : "text-muted",
            )}
          >
            <TrendIcon className="size-3.5" aria-hidden />
            <span aria-hidden>{trendText}</span>
            <span className="sr-only">{trendLabel}</span>
          </span>
        </span>
      </Link>
    </li>
  );
};
