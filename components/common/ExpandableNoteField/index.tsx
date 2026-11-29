"use client";

import { NotebookPen, X } from "lucide-react";
import { useEffect, useRef } from "react";

import { useAutoGrow } from "@/components/common/ExpandableNoteField/use-auto-grow";
import { IconButton } from "@/components/common/IconButton";
import { cn } from "@/utils/cn";

interface ExpandableNoteToggleProps {
  // Whether the field has text: the button is muted when empty, accent with a
  // small dot when filled.
  hasValue: boolean;
  isOpen: boolean;
  onToggle: () => void;
  // Accessible name and tooltip; say "add" or "edit" by `hasValue`.
  label: string;
  // The id of the field this button shows and hides.
  controlsId: string;
  className?: string;
}

// The icon-only button that opens and closes an `ExpandableNoteField`. It sits
// wherever the caller wants (for example the end of a title row), apart from
// the field itself.
export const ExpandableNoteToggle = ({
  hasValue,
  isOpen,
  onToggle,
  label,
  controlsId,
  className,
}: ExpandableNoteToggleProps) => (
  <IconButton
    label={label}
    title={label}
    size="sm"
    aria-expanded={isOpen}
    aria-controls={controlsId}
    onClick={onToggle}
    className={cn(
      "relative",
      hasValue && "bg-accent/10 text-accent",
      isOpen && "ring-2 ring-accent/40",
      className,
    )}
  >
    <NotebookPen className="size-5" aria-hidden />
    {hasValue && (
      <span
        aria-hidden
        className="absolute top-1 right-1 size-2 rounded-full bg-accent"
      />
    )}
  </IconButton>
);

interface ExpandableNoteFieldProps {
  // Also the element id `ExpandableNoteToggle.controlsId` points at.
  id: string;
  value: string;
  onChange: (value: string) => void;
  // Shown or hidden; the text is kept while hidden. Controlled by the caller
  // so the toggle button can live elsewhere.
  isOpen: boolean;
  // Bump to focus the textarea (the caller does it from the toggle click). Not
  // tied to `isOpen`, so re-renders and drag ends never move focus.
  focusRequest?: number;
  maxLength: number;
  placeholder: string;
  // The counter "n/max" shows from this many characters.
  counterFrom: number;
  // The counter turns red from this many characters; defaults to max - 10.
  dangerFrom?: number;
  labels: {
    // Accessible name of the textarea.
    field: string;
    // Accessible name of the clear (x) button.
    clear: string;
    counter: (count: number, max: number) => string;
  };
  className?: string;
}

// A textarea that grows with its text, opened by a separate toggle button.
// Focuses on `focusRequest`; the clear button empties it and keeps it open.
export const ExpandableNoteField = ({
  id,
  value,
  onChange,
  isOpen,
  focusRequest = 0,
  maxLength,
  placeholder,
  counterFrom,
  dangerFrom = maxLength - 10,
  labels,
  className,
}: ExpandableNoteFieldProps) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const length = value.length;

  useAutoGrow(ref, value, isOpen);
  useEffect(() => {
    if (focusRequest > 0) {
      ref.current?.focus();
    }
  }, [focusRequest]);

  return (
    <div id={id} hidden={!isOpen} className={cn("relative", className)}>
      <textarea
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        rows={1}
        placeholder={placeholder}
        aria-label={labels.field}
        // 16px: iOS zooms into smaller fields on focus.
        className="block max-h-60 min-h-11 w-full resize-none rounded-xl border border-line bg-surface py-2.5 pr-11 pl-3 text-base text-fg placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/30 focus:outline-none"
      />
      {value !== "" && (
        <IconButton
          label={labels.clear}
          size="sm"
          onClick={() => {
            onChange("");
            ref.current?.focus();
          }}
          className="absolute top-0.5 right-0.5"
        >
          <X className="size-4" aria-hidden />
        </IconButton>
      )}
      {length >= counterFrom && (
        <p
          className={cn(
            "mt-1 text-right text-xs tabular-nums",
            length >= dangerFrom ? "font-semibold text-danger" : "text-muted",
          )}
        >
          {labels.counter(length, maxLength)}
        </p>
      )}
    </div>
  );
};
