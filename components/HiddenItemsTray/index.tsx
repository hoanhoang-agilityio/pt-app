import type { ReactNode } from "react";

import { SECTION_TITLE } from "@/constants/styles";

interface HiddenItemsTrayProps<T> {
  items: T[];
  getKey: (item: T) => string;
  // The chip content (icon, name…); the whole chip is the restore button.
  renderChip: (item: T) => ReactNode;
  // Accessible name of the restore button.
  getRestoreLabel: (item: T) => string;
  // Already translated, e.g. "Đã ẩn (2)".
  title: string;
  onRestore: (key: string) => void;
  className?: string;
}

// The items taken out of a list, each one tap away from coming back. Renders
// nothing when empty.
export const HiddenItemsTray = <T,>({
  items,
  getKey,
  renderChip,
  getRestoreLabel,
  title,
  onRestore,
  className,
}: HiddenItemsTrayProps<T>) => {
  if (items.length === 0) {
    return null;
  }

  return (
    <div className={className}>
      <h3 className={SECTION_TITLE}>{title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={getKey(item)}>
            <button
              type="button"
              onClick={() => onRestore(getKey(item))}
              aria-label={getRestoreLabel(item)}
              className="flex min-h-10 items-center gap-2 rounded-full border border-dashed border-line bg-surface px-3 text-sm font-medium text-muted transition active:bg-line/60"
            >
              {renderChip(item)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};
