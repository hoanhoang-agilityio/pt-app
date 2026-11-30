"use client";

import clsx from "clsx";
import { Check, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import type {
  FilterGroupConfig,
  FilterSelection,
} from "@/components/common/FilterPanel/types";
import { Input } from "@/components/common/Input";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/constants/styles";
import { countSelected, isSelected } from "@/utils/filter-selection";
import { toNameKey } from "@/utils/name";

export interface FilterPanelProps<G extends string> {
  groups: readonly FilterGroupConfig<G>[];
  selected: FilterSelection<G>;
  onToggle: (group: G, value: string) => void;
  onClear: () => void;
  // "sheet": inside a bottom sheet that scrolls as a whole, with a done button.
  // "popover": a box of its own height that scrolls its list.
  variant: "sheet" | "popover";
  // Groups left out of the box (their selection still counts and clears), e.g.
  // the ones that cannot match the current list.
  hiddenGroups?: readonly G[];
  // A search field over the options. Worth it for long lists only.
  isSearchable?: boolean;
  onDone?: () => void;
}

const OPTION =
  "inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full border px-4 text-left text-sm font-semibold transition focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none";
const OPTION_SELECTED = "border-accent bg-accent text-accent-fg";
const OPTION_IDLE = "border-line bg-surface text-fg active:bg-line/40";

// The content of the filter box: an optional search field over the options,
// the options grouped as multi-select chips, and clear all (plus done on a
// phone).
export const FilterPanel = <G extends string>({
  groups,
  selected,
  onToggle,
  onClear,
  variant,
  hiddenGroups = [],
  isSearchable = true,
  onDone,
}: FilterPanelProps<G>) => {
  const t = useTranslations("common.filter");
  const [query, setQuery] = useState("");
  const words = toNameKey(query).split(" ").filter(Boolean);
  const visible = groups
    .filter((group) => !hiddenGroups.includes(group.key))
    .map((group) => ({
      ...group,
      options: group.options.filter(({ label }) => {
        const name = toNameKey(label);

        return words.every((word) => name.includes(word));
      }),
    }))
    .filter(({ options }) => options.length > 0);
  const isPopover = variant === "popover";

  return (
    <div
      className={clsx("flex min-h-0 flex-col", isPopover ? "gap-3" : "gap-4")}
    >
      {isSearchable && (
        <Input
          type="search"
          clearable
          leadingIcon={<Search className="size-5" aria-hidden />}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          // Enter in a field must not submit a form the box sits inside.
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
            }
          }}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchLabel")}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          enterKeyHint="search"
          wrapperClassName={clsx(!isPopover && "sticky top-0 z-10 bg-bg pb-1")}
        />
      )}
      <div
        className={clsx(
          "min-h-0 space-y-5",
          isPopover && "-mx-1 flex-1 overflow-y-auto px-1 pb-1",
        )}
      >
        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">{t("noMatch")}</p>
        ) : (
          visible.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`filter-group-${group.key}`}
              className="space-y-2"
            >
              <h3
                id={`filter-group-${group.key}`}
                className="text-sm font-semibold text-muted"
              >
                {group.label}
              </h3>
              <ul className="flex flex-wrap gap-2">
                {group.options.map(({ value, label }) => {
                  const isOn = isSelected(selected, group.key, value);

                  return (
                    <li key={value} className="max-w-full">
                      <button
                        type="button"
                        aria-pressed={isOn}
                        onClick={() => onToggle(group.key, value)}
                        className={clsx(
                          OPTION,
                          isOn ? OPTION_SELECTED : OPTION_IDLE,
                        )}
                      >
                        {isOn && (
                          <Check className="size-4 shrink-0" aria-hidden />
                        )}
                        <span className="min-w-0 break-words">{label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}
      </div>
      <div
        className={clsx(
          "flex gap-2",
          isPopover
            ? "justify-end border-t border-line pt-3"
            : "sticky bottom-0 z-10 bg-bg pt-2",
        )}
      >
        <button
          type="button"
          onClick={onClear}
          disabled={countSelected(groups, selected) === 0}
          className={clsx(
            BUTTON_SECONDARY,
            isPopover ? "min-h-10 px-4 text-sm" : "flex-1",
          )}
        >
          {t("clearAll")}
        </button>
        {!isPopover && (
          <button
            type="button"
            onClick={onDone}
            className={clsx(BUTTON_PRIMARY, "flex-1")}
          >
            {t("done")}
          </button>
        )}
      </div>
    </div>
  );
};
