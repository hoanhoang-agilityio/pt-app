"use client";

import clsx from "clsx";
import { List, Pin } from "lucide-react";
import { useTranslations } from "next-intl";

import { ICON_BUTTON } from "@/constants/styles";
import { PinPreview } from "@/features/chat-pins/components/PinPreview";
import type { PinView } from "@/features/chat-pins/types";
import { indicatorSegments } from "@/features/chat-pins/utils/pin-rules";

interface PinnedBarProps {
  pins: readonly PinView[];
  // 0-based position of the pin on show (newest = 0).
  activeIndex: number;
  // Name for a sender key (nickname, alias or "you").
  labelOf: (key: string, name: string | null) => string;
  // Tap on the bar: jump to the pin on show (the caller then moves on).
  onSelect: (pin: PinView) => void;
  onOpenList: () => void;
}

// The strip under the chat header: a small vertical indicator, the pin icon,
// "Pinned #i/n" and one line of the pinned message. Tapping it jumps to the
// message; the list button opens every pin.
export const PinnedBar = ({
  pins,
  activeIndex,
  labelOf,
  onSelect,
  onOpenList,
}: PinnedBarProps) => {
  const t = useTranslations("chatPins");
  const pin = pins[activeIndex];

  if (!pin) {
    return null;
  }
  const label = t("bar.label", { index: activeIndex + 1, count: pins.length });
  const { total, active } = indicatorSegments(pins.length, activeIndex);

  return (
    <div
      role="region"
      aria-label={t("bar.region")}
      className="flex shrink-0 items-center gap-2 border-b border-line bg-surface py-1 pr-1 pl-3"
    >
      <span aria-hidden className="flex h-8 w-[3px] shrink-0 flex-col gap-0.5">
        {Array.from({ length: total }, (_, segment) => (
          <i
            key={segment}
            className={clsx(
              "block flex-1 rounded-sm",
              segment === active ? "bg-accent" : "bg-line",
            )}
          />
        ))}
      </span>
      <button
        type="button"
        onClick={() => onSelect(pin)}
        aria-label={`${label}: ${labelOf(pin.senderKey, pin.senderName)}`}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-1.5 text-left transition active:bg-line"
      >
        <Pin className="size-[18px] shrink-0 text-accent" aria-hidden />
        <span className="flex min-w-0 flex-col">
          <span className="text-xs leading-tight font-semibold text-accent">
            {label}
          </span>
          <span className="truncate text-[13px] text-muted">
            <b className="font-semibold text-fg">
              {labelOf(pin.senderKey, pin.senderName)}
            </b>{" "}
            <PinPreview pin={pin} />
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onOpenList}
        aria-label={t("bar.openList")}
        className={ICON_BUTTON}
      >
        <List className="size-5" aria-hidden />
      </button>
    </div>
  );
};
