"use client";

import { ChevronDown, Search, SearchX } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";

import { BottomSheet } from "@/components/common/BottomSheet";
import { Input } from "@/components/common/Input";
import { Skeleton } from "@/components/common/Skeleton";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/constants/styles";
import { SEARCH_QUERY_MAX } from "@/features/training-notes/constants/limits";
import { useCopySourceNotes } from "@/features/training-notes/hooks/use-copy-source-notes";
import type { TrainingNoteItem } from "@/features/training-notes/types/training-note";
import { formatSetChip } from "@/features/training-notes/utils/note-format";
import {
  type CopySourceNote,
  filterCopySourceNotes,
  toItemNameKey,
} from "@/features/training-notes/utils/note-picker";
import { cn } from "@/utils/cn";
import { parseLocale } from "@/utils/locale";
import { formatDayMonth } from "@/utils/week";

interface NotePickerSheetProps {
  isOpen: boolean;
  // Called after `onConfirm`, and when the sheet is dismissed.
  onClose: () => void;
  // Exercise names already in the form: tagged, still selectable.
  existingNames: string[];
  // Exercises in the order they were ticked, possibly from several notes.
  onConfirm: (items: TrainingNoteItem[]) => void;
  // The note being edited: not offered as a source.
  excludeNoteId?: number;
  // How many exercises the form can still take; no limit when omitted.
  maxSelectable?: number;
}

interface CheckRowProps {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: () => void;
  className?: string;
  children: ReactNode;
}

// A 44px-high tappable row: the whole label toggles its checkbox.
const CheckRow = ({
  checked,
  indeterminate = false,
  disabled = false,
  onChange,
  className,
  children,
}: CheckRowProps) => (
  <label
    className={cn(
      "flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 transition active:bg-line/40",
      disabled && "cursor-not-allowed opacity-50",
      className,
    )}
  >
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={onChange}
      ref={(element) => {
        if (element) {
          element.indeterminate = indeterminate;
        }
      }}
      className="size-5 shrink-0 accent-accent"
    />
    {children}
  </label>
);

const PickerBody = ({
  onClose,
  existingNames,
  onConfirm,
  excludeNoteId,
  maxSelectable = Number.POSITIVE_INFINITY,
}: Omit<NotePickerSheetProps, "isOpen">) => {
  const t = useTranslations("trainingNotes");
  const locale = parseLocale(useLocale());
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<TrainingNoteItem[]>([]);
  // Notes the admin opened or closed by hand, for the search the list shows;
  // the rest follow the search. A new result set starts from scratch.
  const [toggledState, setToggledState] = useState<{
    q: string;
    open: Record<number, boolean>;
  }>({ q: "", open: {} });
  const search = useCopySourceNotes(query);
  const toggled =
    toggledState.q === search.settledQuery ? toggledState.open : {};
  const listId = useId();
  const existing = new Set(existingNames.map(toItemNameKey));
  const entries = filterCopySourceNotes(
    search.notes,
    search.settledQuery,
    excludeNoteId,
  );
  const isFull = selected.length >= maxSelectable;
  const isSelected = (item: TrainingNoteItem) =>
    selected.some((chosen) => chosen.id === item.id);

  const toggleItem = (item: TrainingNoteItem) =>
    setSelected((current) =>
      current.some((chosen) => chosen.id === item.id)
        ? current.filter((chosen) => chosen.id !== item.id)
        : current.length >= maxSelectable
          ? current
          : [...current, item],
    );

  // All exercises shown for a note: unticks them when every one is ticked,
  // else ticks the missing ones, as many as the form has room for.
  const toggleNote = (items: TrainingNoteItem[]) =>
    setSelected((current) => {
      const ids = new Set(items.map((item) => item.id));
      const isAllChosen = items.every((item) =>
        current.some((chosen) => chosen.id === item.id),
      );

      if (isAllChosen) {
        return current.filter((chosen) => !ids.has(chosen.id));
      }
      const missing = items.filter(
        (item) => !current.some((chosen) => chosen.id === item.id),
      );

      return [...current, ...missing].slice(0, maxSelectable);
    });

  const confirm = () => {
    onConfirm(selected);
    onClose();
  };

  const formatChips = (item: TrainingNoteItem) =>
    item.sets
      .map((set) => formatSetChip(set, (key, values) => t(key, values)))
      .filter((label) => label !== null)
      .join(" · ");

  const renderNote = ({ note, items, isAutoOpen }: CopySourceNote) => {
    const isOpen = toggled[note.id] ?? isAutoOpen;
    const bodyId = `${listId}-${note.id}`;
    const chosenCount = items.filter(isSelected).length;
    const title = note.title ?? t("untitled");

    return (
      <li
        key={note.id}
        className="overflow-hidden rounded-2xl border border-line bg-surface"
      >
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() =>
            setToggledState({
              q: search.settledQuery,
              open: { ...toggled, [note.id]: !isOpen },
            })
          }
          className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:outline-none focus-visible:ring-inset"
        >
          <span className="grid min-w-0 flex-1">
            <span className="font-semibold text-fg [overflow-wrap:anywhere]">
              {title}
            </span>
            <span className="text-xs text-muted tabular-nums">
              {formatDayMonth(note.date, locale)} ·{" "}
              {t("picker.exerciseCount", { count: items.length })}
              {chosenCount > 0 &&
                ` · ${t("picker.chosenCount", { count: chosenCount })}`}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "size-5 shrink-0 text-muted transition",
              isOpen && "rotate-180",
            )}
            aria-hidden
          />
        </button>
        <div id={bodyId} hidden={!isOpen} className="border-t border-line">
          <CheckRow
            checked={chosenCount === items.length}
            indeterminate={chosenCount > 0 && chosenCount < items.length}
            disabled={isFull && chosenCount === 0}
            onChange={() => toggleNote(items)}
            className="bg-bg text-sm font-semibold text-muted"
          >
            {t("picker.selectNote")}
          </CheckRow>
          {items.map((item) => {
            const checked = isSelected(item);
            const summary = formatChips(item);

            return (
              <CheckRow
                key={item.id}
                checked={checked}
                disabled={isFull && !checked}
                onChange={() => toggleItem(item)}
                className="border-t border-line"
              >
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-fg">
                    <span className="[overflow-wrap:anywhere]">
                      {item.exerciseName}
                    </span>
                    {existing.has(toItemNameKey(item.exerciseName)) && (
                      <span className="rounded-full border border-line bg-bg px-2 py-px text-[11px] font-semibold text-muted">
                        {t("picker.alreadyInNote")}
                      </span>
                    )}
                  </span>
                  {item.note !== null && (
                    <span className="line-clamp-1 text-xs text-muted italic [overflow-wrap:anywhere]">
                      {item.note}
                    </span>
                  )}
                  {summary !== "" && (
                    <span className="text-[13px] text-muted tabular-nums [overflow-wrap:anywhere]">
                      {summary}
                    </span>
                  )}
                </span>
              </CheckRow>
            );
          })}
        </div>
      </li>
    );
  };

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-10 -mx-4 bg-bg px-4 pb-2">
        <Input
          type="search"
          clearable
          autoFocus
          leadingIcon={<Search className="size-5" aria-hidden />}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          placeholder={t("picker.searchPlaceholder")}
          aria-label={t("picker.searchLabel")}
          maxLength={SEARCH_QUERY_MAX}
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
        />
      </div>
      {search.hasError ? (
        <div role="alert" className="space-y-3 py-4 text-center">
          <p className="text-sm text-muted">
            {search.errorMessage ?? t("picker.loadFailed")}
            {search.errorReference && (
              <span className="block text-xs">{search.errorReference}</span>
            )}
          </p>
          <button
            type="button"
            onClick={search.retry}
            className={BUTTON_SECONDARY}
          >
            {t("picker.retry")}
          </button>
        </div>
      ) : entries.length === 0 && search.isLoading ? (
        <div className="space-y-2" aria-hidden>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-[4.5rem] w-full rounded-2xl" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-muted">
          <SearchX className="size-8" aria-hidden />
          <p className="text-sm">
            {search.settledQuery === ""
              ? t("picker.empty")
              : t("picker.noResult")}
          </p>
        </div>
      ) : (
        <ul className="space-y-2" aria-busy={search.isLoading}>
          {entries.map(renderNote)}
        </ul>
      )}
      {/* Pinned to the sheet's bottom edge; the negative margin cancels the
          sheet's padding, as in the note form. */}
      <div className="sticky bottom-0 -mb-[calc(env(safe-area-inset-bottom)+1.25rem)] space-y-2 bg-bg pt-2 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        {isFull && Number.isFinite(maxSelectable) && (
          <p role="status" className="text-center text-xs text-muted">
            {t("picker.limit", { max: maxSelectable })}
          </p>
        )}
        <button
          type="button"
          onClick={confirm}
          disabled={selected.length === 0}
          className={`${BUTTON_PRIMARY} w-full`}
        >
          {t("picker.add", { count: selected.length })}
        </button>
      </div>
    </div>
  );
};

// Pick exercises of earlier notes to copy into the note form. Reusable: it
// only reports the chosen items; what to do with them is the caller's. The
// body remounts on every open, so each pick starts with nothing ticked.
export const NotePickerSheet = ({
  isOpen,
  onClose,
  ...body
}: NotePickerSheetProps) => {
  const t = useTranslations("trainingNotes.picker");

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      title={t("title")}
      // Opens over the note form and keeps its size while results load.
      isTall
      // The search field takes focus itself.
      onOpenAutoFocus={(event) => event.preventDefault()}
    >
      <PickerBody onClose={onClose} {...body} />
    </BottomSheet>
  );
};
