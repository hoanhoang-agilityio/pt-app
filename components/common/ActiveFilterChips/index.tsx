"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";

import type {
  FilterGroupConfig,
  FilterSelection,
} from "@/components/common/FilterPanel/types";
import { countSelected } from "@/utils/filter-selection";

interface ActiveFilterChipsProps<G extends string> {
  groups: readonly FilterGroupConfig<G>[];
  selected: FilterSelection<G>;
  onRemove: (group: G, value: string) => void;
  onClear: () => void;
}

// The selected filters, each removable. Wraps onto more lines, never scrolls.
export const ActiveFilterChips = <G extends string>({
  groups,
  selected,
  onRemove,
  onClear,
}: ActiveFilterChipsProps<G>) => {
  const t = useTranslations("common.filter");

  if (countSelected(groups, selected) === 0) {
    return null;
  }
  return (
    <ul aria-label={t("active")} className="flex flex-wrap items-center gap-2">
      {groups.flatMap((group) =>
        (selected[group.key] ?? []).map((value) => {
          const name =
            group.options.find((option) => option.value === value)?.label ??
            value;

          return (
            <li key={`${group.key}:${value}`} className="max-w-full">
              <button
                type="button"
                onClick={() => onRemove(group.key, value)}
                aria-label={t("remove", { name })}
                className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border border-accent bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] pr-2.5 pl-4 text-sm font-semibold text-fg transition active:bg-line/40 focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none"
              >
                <span className="min-w-0 break-words">{name}</span>
                <X className="size-4 shrink-0 text-muted" aria-hidden />
              </button>
            </li>
          );
        }),
      )}
      <li>
        <button
          type="button"
          onClick={onClear}
          className="inline-flex min-h-10 items-center rounded-full px-3 text-sm font-semibold text-accent transition active:bg-line/40 focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none"
        >
          {t("clearAll")}
        </button>
      </li>
    </ul>
  );
};
