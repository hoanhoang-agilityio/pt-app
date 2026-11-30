"use client";

import { NotebookPen, Plus, Search, SearchX, Trophy } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ActiveFilterChips } from "@/components/common/ActiveFilterChips";
import { FilterButton } from "@/components/common/FilterButton";
import type { FilterSelection } from "@/components/common/FilterPanel/types";
import { Input } from "@/components/common/Input";
import { AppHeader } from "@/components/layout/AppHeader";
import { ROUTES } from "@/constants/routes";
import { BUTTON_PRIMARY, CARD, PAGE_CONTAINER } from "@/constants/styles";
import { ExerciseProgressRow } from "@/features/training-notes/components/ExerciseProgressRow";
import { PrBadge } from "@/features/training-notes/components/PrBadge";
import { ProgressRangeNav } from "@/features/training-notes/components/ProgressRangeNav";
import { useProgressFilterGroups } from "@/features/training-notes/hooks/use-progress-filter-groups";
import { useProgressFormat } from "@/features/training-notes/hooks/use-progress-format";
import { useRefreshOnFocus } from "@/features/training-notes/hooks/use-refresh-on-focus";
import type {
  ExerciseProgressSummary,
  ProgressRange,
} from "@/features/training-notes/types/exercise-progress";
import {
  filterProgress,
  type ProgressFilterGroup,
} from "@/features/training-notes/utils/progress-filters";
import { countSelected, toggleSelected } from "@/utils/filter-selection";
import { getExerciseProgressPath } from "@/utils/routes";

interface ProgressListViewProps {
  // Exercises with a session in the range, newest first.
  items: ExerciseProgressSummary[];
  range: ProgressRange;
  // True when the admin has no notes at all.
  hasNoNotes: boolean;
}

const getStatsHref = (range: ProgressRange) =>
  `${ROUTES.ADMIN_NOTES_STATS}?range=${range}`;

export const ProgressListView = ({
  items,
  range,
  hasNoNotes,
}: ProgressListViewProps) => {
  const t = useTranslations("trainingNotes.stats");
  const { formatGain, formatDate } = useProgressFormat();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<
    FilterSelection<ProgressFilterGroup>
  >({});
  const groups = useProgressFilterGroups(items);
  // A choice is dropped from the count when its group has left the list.
  const isFiltering = countSelected(groups, selected) > 0;
  const visible = filterProgress(items, query, isFiltering ? selected : {});
  const recent = items
    .filter((item) => item.recentPr !== null)
    .sort((a, b) =>
      (b.recentPr?.date ?? "").localeCompare(a.recentPr?.date ?? ""),
    );
  const hasQuery = query.trim() !== "";

  useRefreshOnFocus();

  return (
    <>
      <AppHeader
        eyebrow={t("eyebrow")}
        title={t("title")}
        backHref={ROUTES.ADMIN}
      />
      <main
        className={`${PAGE_CONTAINER} space-y-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+2rem)]`}
      >
        {hasNoNotes ? (
          <div className={`${CARD} space-y-3 p-6 text-center`}>
            <NotebookPen className="mx-auto size-8 text-accent" aria-hidden />
            <p className="font-semibold text-fg">{t("empty.noNotes")}</p>
            <Link
              href={ROUTES.ADMIN_NOTES}
              className={`${BUTTON_PRIMARY} w-full`}
            >
              <Plus className="size-5" aria-hidden />
              {t("empty.cta")}
            </Link>
          </div>
        ) : (
          <>
            <ProgressRangeNav range={range} getHref={getStatsHref} />
            {recent.length > 0 && (
              <section aria-labelledby="recent-prs" className="space-y-2">
                <h2
                  id="recent-prs"
                  className="mx-1 flex items-center gap-2 text-sm font-semibold text-muted"
                >
                  <Trophy className="size-4 text-accent" aria-hidden />
                  {t("recentPr.title")}
                </h2>
                <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1">
                  {recent.map((item) => (
                    <li key={item.key} className="shrink-0 snap-start">
                      <Link
                        href={getExerciseProgressPath(item.key, range)}
                        prefetch={false}
                        className="grid min-h-16 w-44 gap-1 rounded-2xl border border-accent/40 bg-[color-mix(in_srgb,var(--accent)_10%,var(--surface))] p-3 transition active:bg-line/40 focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none"
                      >
                        <span className="truncate text-sm font-semibold text-fg">
                          {item.name}
                        </span>
                        {item.recentPr && (
                          <span className="flex items-center gap-2 text-xs text-muted tabular-nums">
                            <PrBadge
                              gain={formatGain(
                                item.recentPr.kind,
                                item.recentPr.delta,
                              )}
                            />
                            {formatDate(item.recentPr.date)}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="flex items-start gap-2">
              <Input
                type="search"
                inputMode="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchLabel")}
                autoComplete="off"
                leadingIcon={<Search className="size-5" aria-hidden />}
                clearable
                wrapperClassName="min-w-0 flex-1"
              />
              {groups.length > 0 && (
                <FilterButton
                  groups={groups}
                  selected={selected}
                  onToggle={(group, value) =>
                    setSelected((current) =>
                      toggleSelected(groups, current, group, value),
                    )
                  }
                  onClear={() => setSelected({})}
                  isSearchable={false}
                />
              )}
            </div>
            <ActiveFilterChips
              groups={groups}
              selected={selected}
              onRemove={(group, value) =>
                setSelected((current) =>
                  toggleSelected(groups, current, group, value),
                )
              }
              onClear={() => setSelected({})}
            />
            <div aria-live="polite" className="sr-only">
              {t("resultCount", { count: visible.length })}
            </div>
            {visible.length === 0 ? (
              <div className={`${CARD} space-y-2 p-6 text-center`}>
                <SearchX className="mx-auto size-8 text-muted" aria-hidden />
                <p className="text-sm text-muted">
                  {hasQuery
                    ? t("empty.noMatch", { query: query.trim() })
                    : items.length === 0
                      ? t("empty.noRange")
                      : t("empty.noFilterMatch")}
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {visible.map((item) => (
                  <ExerciseProgressRow
                    key={item.key}
                    summary={item}
                    href={getExerciseProgressPath(item.key, range)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </>
  );
};
