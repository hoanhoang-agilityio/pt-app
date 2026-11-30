"use client";

import { PinOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Avatar } from "@/components/common/Avatar";
import { BottomSheet } from "@/components/common/BottomSheet";
import { ICON_BUTTON } from "@/constants/styles";
import { formatSentAt } from "@/features/chat/utils/chat-thread-rules";
import { PinPreview } from "@/features/chat-pins/components/PinPreview";
import type { PinView } from "@/features/chat-pins/types";

interface PinnedListSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  // Newest first.
  pins: readonly PinView[];
  labelOf: (key: string, name: string | null) => string;
  // Photo of a sender or null for initials.
  avatarOf?: (key: string) => string | null;
  // Shows the unpin button on every row.
  canUnpin: boolean;
  // A row was tapped: the caller closes the sheet and jumps.
  onSelect: (pin: PinView) => void;
  onUnpin: (messageId: number) => void;
}

// Every pin of the thread, newest first: who wrote it, a preview, who pinned
// it and when. Unpin is only offered to people who may pin.
export const PinnedListSheet = ({
  isOpen,
  onOpenChange,
  pins,
  labelOf,
  avatarOf,
  canUnpin,
  onSelect,
  onUnpin,
}: PinnedListSheetProps) => {
  const t = useTranslations("chatPins");
  const locale = useLocale();

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("list.title", { count: pins.length })}
    >
      <ul className="flex flex-col">
        {pins.map((pin) => {
          const sender = labelOf(pin.senderKey, pin.senderName);

          return (
            <li key={pin.messageId} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelect(pin)}
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left transition active:bg-line"
              >
                <Avatar
                  name={sender}
                  src={avatarOf?.(pin.senderKey) ?? null}
                  tone="soft"
                  className="size-9 text-sm"
                />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold text-fg">
                    {sender}
                  </span>
                  <span className="truncate text-sm text-muted">
                    <PinPreview pin={pin} />
                  </span>
                  <span className="truncate text-xs text-muted">
                    {t("list.pinnedBy", {
                      name: labelOf(pin.pinnedByKey, pin.pinnedByName),
                      time: formatSentAt(pin.pinnedAt, locale),
                    })}
                  </span>
                </span>
              </button>
              {canUnpin && (
                <button
                  type="button"
                  onClick={() => onUnpin(pin.messageId)}
                  aria-label={t("list.unpin")}
                  className={ICON_BUTTON}
                >
                  <PinOff className="size-[18px]" aria-hidden />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </BottomSheet>
  );
};
