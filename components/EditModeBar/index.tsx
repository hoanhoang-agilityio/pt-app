interface EditModeBarProps {
  title: string;
  // Lets a section point aria-labelledby at the title.
  titleId?: string;
  cancelLabel: string;
  doneLabel: string;
  onCancel: () => void;
  onDone: () => void;
  isPending?: boolean;
}

// Cancel on the left, Done on the right, what is being edited in between.
export const EditModeBar = ({
  title,
  titleId,
  cancelLabel,
  doneLabel,
  onCancel,
  onDone,
  isPending = false,
}: EditModeBarProps) => (
  <div className="flex min-h-8 items-center justify-between gap-2">
    <button
      type="button"
      onClick={onCancel}
      disabled={isPending}
      className="min-h-8 text-sm font-medium text-muted disabled:opacity-50"
    >
      {cancelLabel}
    </button>
    <h2 id={titleId} className="truncate text-sm font-semibold text-fg">
      {title}
    </h2>
    <button
      type="button"
      onClick={onDone}
      disabled={isPending}
      className="min-h-8 text-sm font-semibold text-accent disabled:opacity-50"
    >
      {doneLabel}
    </button>
  </div>
);
