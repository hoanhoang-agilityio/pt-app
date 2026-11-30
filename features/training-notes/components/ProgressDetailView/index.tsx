"use client";

import {
  CalendarDays,
  Dumbbell,
  Hash,
  Repeat,
  Scale,
  Timer,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AppHeader } from "@/components/layout/AppHeader";
import { ROUTES } from "@/constants/routes";
import { CARD, PAGE_CONTAINER } from "@/constants/styles";
import { PrBadge } from "@/features/training-notes/components/PrBadge";
import { PrCard } from "@/features/training-notes/components/PrCard";
import { ProgressChart } from "@/features/training-notes/components/ProgressChart";
import { ProgressRangeNav } from "@/features/training-notes/components/ProgressRangeNav";
import { SessionSetChips } from "@/features/training-notes/components/SessionSetChips";
import { useProgressFormat } from "@/features/training-notes/hooks/use-progress-format";
import { useRefreshOnFocus } from "@/features/training-notes/hooks/use-refresh-on-focus";
import type {
  ExerciseProgress,
  ProgressRange,
} from "@/features/training-notes/types/exercise-progress";
import {
  buildChartPoints,
  CHART_METRICS,
  type ChartMetric,
} from "@/features/training-notes/utils/progress-points";
import { cn } from "@/utils/cn";
import { getExerciseProgressPath } from "@/utils/routes";

interface ProgressDetailViewProps {
  progress: ExerciseProgress;
  range: ProgressRange;
}

export const ProgressDetailView = ({
  progress,
  range,
}: ProgressDetailViewProps) => {
  const t = useTranslations("trainingNotes.stats");
  const { formatValue, formatGain, formatDate } = useProgressFormat();
  const metrics = CHART_METRICS[progress.kind];
  const [picked, setPicked] = useState<ChartMetric>(metrics[0]);
  const metric = metrics.includes(picked) ? picked : metrics[0];
  const { sessions, records } = progress;
  const points = buildChartPoints(sessions, metric, progress.kind);
  const format = (kind: ChartMetric, value: number) =>
    formatValue(kind === "e1rm" ? "kg" : kind, value);
  const history = [...sessions].reverse();

  useRefreshOnFocus();

  return (
    <>
      <AppHeader
        eyebrow={t("title")}
        title={progress.name}
        backHref={`${ROUTES.ADMIN_NOTES_STATS}?range=${range}`}
      />
      <main
        className={`${PAGE_CONTAINER} space-y-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]`}
      >
        <ProgressRangeNav
          range={range}
          getHref={(value) => getExerciseProgressPath(progress.key, value)}
        />
        <section className={`${CARD} space-y-3 p-4`}>
          {metrics.length > 1 && (
            <div
              role="group"
              aria-label={t("metric.label")}
              className="flex flex-wrap gap-2"
            >
              {metrics.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={metric === value}
                  onClick={() => setPicked(value)}
                  className={cn(
                    "inline-flex min-h-9 items-center rounded-full border px-3 text-sm font-semibold transition focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none",
                    metric === value
                      ? "border-accent bg-accent/10 text-accent"
                      : "border-line bg-surface text-fg",
                  )}
                >
                  {t(`metric.${value}`)}
                </button>
              ))}
            </div>
          )}
          {points.length >= 2 ? (
            <ProgressChart
              // A new metric, range or exercise starts on its latest point.
              key={`${progress.key}|${range}|${metric}`}
              points={points}
              ariaLabel={t("chart.label", {
                metric: t(`metric.${metric}`),
                name: progress.name,
              })}
              formatValue={(value) => format(metric, value)}
              formatDate={formatDate}
              getGain={(point) =>
                point.pr ? formatGain(point.pr, point.prDelta) : undefined
              }
            />
          ) : (
            <div className="space-y-1 py-4 text-center">
              <TrendingUp className="mx-auto size-8 text-muted" aria-hidden />
              <p className="font-semibold text-fg">
                {sessions.length === 0
                  ? t("empty.noRange")
                  : records.sessions > 1
                    ? t("empty.oneInRange")
                    : t("empty.oneSession")}
              </p>
              {sessions.length > 0 && records.sessions > 1 && (
                <p className="text-sm text-muted">
                  {t("empty.oneInRangeHint")}
                </p>
              )}
              {sessions.length === 0 && range !== "all" && (
                <Link
                  href={getExerciseProgressPath(progress.key, "all")}
                  replace
                  scroll={false}
                  className="inline-flex min-h-10 items-center text-sm font-semibold text-accent"
                >
                  {t("ranges.all")}
                </Link>
              )}
            </div>
          )}
          {metric === "e1rm" && (
            <p className="text-xs text-muted">{t("e1rm.note")}</p>
          )}
        </section>
        <section className="grid grid-cols-2 gap-2">
          {records.heaviest && (
            <PrCard
              icon={<Scale aria-hidden />}
              label={t("records.heaviest")}
              value={formatValue("kg", records.heaviest.kg)}
              sub={`${formatValue("reps", records.heaviest.reps)} · ${formatDate(records.heaviest.date)}`}
            />
          )}
          {records.mostReps && (
            <PrCard
              icon={<Repeat aria-hidden />}
              label={t("records.mostReps")}
              value={formatValue("reps", records.mostReps.reps)}
              sub={`${records.mostReps.kg === null ? "" : `${formatValue("kg", records.mostReps.kg)} · `}${formatDate(records.mostReps.date)}`}
            />
          )}
          {records.e1rm && (
            <PrCard
              icon={<Dumbbell aria-hidden />}
              label={t("records.e1rm")}
              value={formatValue("kg", records.e1rm.value)}
              sub={`${formatValue("kg", records.e1rm.kg)} × ${records.e1rm.reps} · ${formatDate(records.e1rm.date)}`}
            />
          )}
          {records.longestHold && (
            <PrCard
              icon={<Timer aria-hidden />}
              label={t("records.longestHold")}
              value={formatValue("sec", records.longestHold.seconds)}
              sub={formatDate(records.longestHold.date)}
            />
          )}
          <PrCard
            icon={<Hash aria-hidden />}
            label={t("records.sessions")}
            value={String(records.sessions)}
          />
        </section>
        {history.length > 0 && (
          <section aria-labelledby="history" className="space-y-2">
            <h2
              id="history"
              className="mx-1 flex items-center gap-2 text-sm font-semibold text-muted"
            >
              <CalendarDays className="size-4" aria-hidden />
              {t("history.title")}
            </h2>
            <ul className="space-y-2">
              {history.map((session) => (
                <li key={session.id} className={`${CARD} grid gap-2 p-3`}>
                  <span className="flex items-center gap-2 text-sm font-semibold text-fg tabular-nums">
                    {formatDate(session.date)}
                    {session.pr && (
                      <PrBadge gain={formatGain(session.pr, session.prDelta)} />
                    )}
                  </span>
                  <SessionSetChips
                    sets={session.sets}
                    bestSetIndex={session.bestSetIndex}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
};
