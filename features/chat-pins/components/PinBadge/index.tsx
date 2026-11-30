import clsx from "clsx";
import { Pin } from "lucide-react";

interface PinBadgeProps {
  // The bubble is mine (right side): the badge sits on its left corner so it
  // never covers the edge of the screen; theirs get the right corner.
  isMine: boolean;
  label: string;
}

// A tiny pin on the corner of a pinned bubble. The parent must be `relative`.
export const PinBadge = ({ isMine, label }: PinBadgeProps) => (
  <span
    role="img"
    aria-label={label}
    className={clsx(
      "pointer-events-none absolute -top-2 flex size-5 items-center justify-center rounded-full border border-line bg-surface text-accent",
      isMine ? "-left-2" : "-right-2",
    )}
  >
    <Pin className="size-3" aria-hidden />
  </span>
);
