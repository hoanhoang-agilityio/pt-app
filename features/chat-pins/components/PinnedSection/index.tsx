"use client";

import { PinnedBar } from "@/features/chat-pins/components/PinnedBar";
import { PinnedListSheet } from "@/features/chat-pins/components/PinnedListSheet";
import type { PinnedMessages } from "@/features/chat-pins/hooks/use-pinned-messages";
import type { PinView } from "@/features/chat-pins/types";

interface PinnedSectionProps {
  pinned: PinnedMessages;
  labelOf: (key: string, name: string | null) => string;
  avatarOf?: (key: string) => string | null;
  // Scrolls to the message (the thread's useScrollToMessage).
  onJump: (messageId: number) => void;
}

// The pinned bar and its list sheet, wired to usePinnedMessages. Nothing is
// drawn while the thread has no pins.
export const PinnedSection = ({
  pinned,
  labelOf,
  avatarOf,
  onJump,
}: PinnedSectionProps) => {
  const { pins, isListOpen, setIsListOpen } = pinned;

  if (pins.length === 0) {
    return null;
  }
  // The bar jumps to the pin on show, then moves on to the next older one
  // (the newest again after the oldest).
  const handleBarSelect = (pin: PinView) => {
    onJump(pin.messageId);
    pinned.advance();
  };
  const handleListSelect = (pin: PinView) => {
    setIsListOpen(false);
    onJump(pin.messageId);
  };

  return (
    <>
      <PinnedBar
        pins={pins}
        activeIndex={pinned.position - 1}
        labelOf={labelOf}
        onSelect={handleBarSelect}
        onOpenList={() => setIsListOpen(true)}
      />
      <PinnedListSheet
        isOpen={isListOpen}
        onOpenChange={setIsListOpen}
        pins={pins}
        labelOf={labelOf}
        avatarOf={avatarOf}
        canUnpin={pinned.canPin}
        onSelect={handleListSelect}
        onUnpin={(messageId) => void pinned.unpin(messageId)}
      />
    </>
  );
};
