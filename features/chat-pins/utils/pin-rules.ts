import { z } from "zod";

import {
  MAX_INDICATOR_SEGMENTS,
  MAX_PINS,
  PIN_PREVIEW_LENGTH,
} from "@/features/chat-pins/constants";
import type { PinDraft, PinScope, PinView } from "@/features/chat-pins/types";

// Pure rules of the pinned messages, shared by the server actions and the
// screens (no I/O, tested without a browser or a database).

const id = z.number().int().positive();
const scope = z.enum(["coach", "group", "dm"]);

export const pinInputSchema = z.object({
  scope,
  threadId: id,
  messageId: id,
  // Set after the person confirmed "unpin the oldest and pin".
  replaceOldest: z.boolean().optional(),
});

export const unpinInputSchema = z.object({
  scope,
  threadId: id,
  messageId: id,
});

export const listPinsInputSchema = z.object({ scope, threadId: id });

export type PinInput = z.infer<typeof pinInputSchema>;

// Who may pin or unpin. The coach chat and a friend chat: any member (a friend
// chat has no admin side; a super admin only reads it). A group: staff only
// (super admins and PTs); trainees see the bar and the list but no action.
export const canPin = ({
  scope: pinScope,
  role,
  isGroupStaff = false,
}: {
  scope: PinScope;
  role: "user" | "admin";
  isGroupStaff?: boolean;
}) => {
  switch (pinScope) {
    case "coach":
      return true;
    case "group":
      return isGroupStaff;
    case "dm":
      return role === "user";
  }
};

export const isPinLimitReached = (count: number) => count >= MAX_PINS;

interface Timed {
  pinnedAt: number | Date | string;
  id?: number;
}

const timeOf = (value: number | Date | string) =>
  value instanceof Date ? value.getTime() : new Date(value).getTime();

const byAge = (a: Timed, b: Timed) =>
  timeOf(a.pinnedAt) - timeOf(b.pinnedAt) || (a.id ?? 0) - (b.id ?? 0);

// The pin to drop when the thread is full: the oldest, the lowest id on a tie.
export const pickOldest = <T extends Timed>(rows: readonly T[]): T | null =>
  rows.reduce<T | null>(
    (oldest, row) => (oldest === null || byAge(row, oldest) < 0 ? row : oldest),
    null,
  );

export const sortNewestFirst = <T extends Timed>(rows: readonly T[]): T[] =>
  [...rows].sort((a, b) => byAge(b, a));

// Tapping the bar moves on to the next older pin and wraps to the newest.
export const nextPinIndex = (index: number, count: number) =>
  count <= 0 ? 0 : (index + 1) % count;

export const clampPinIndex = (index: number, count: number) =>
  count <= 0 ? 0 : Math.min(Math.max(index, 0), count - 1);

// The small vertical indicator: one segment per pin up to the maximum, and
// beyond it the active segment follows the position proportionally.
export const indicatorSegments = (
  count: number,
  index: number,
  max = MAX_INDICATOR_SEGMENTS,
) => {
  const total = Math.min(Math.max(count, 0), max);

  return {
    total,
    active:
      count <= max
        ? clampPinIndex(index, count)
        : Math.floor((clampPinIndex(index, count) * max) / count),
  };
};

// One line of a message for the bar and the list: whitespace collapsed, cut
// to PIN_PREVIEW_LENGTH.
export const toPinText = (text: string | null | undefined) =>
  (text ?? "").replace(/\s+/g, " ").trim().slice(0, PIN_PREVIEW_LENGTH);

export const pinKindOf = (message: {
  hasSticker: boolean;
  hasPhoto: boolean;
}): PinView["kind"] =>
  message.hasSticker ? "sticker" : message.hasPhoto ? "photo" : "text";

// An optimistic pin shown until the server answers with the real list.
export const provisionalPin = (
  draft: PinDraft,
  by: { key: string; name: string | null },
  now: Date,
): PinView => ({
  messageId: draft.messageId,
  pinnedAt: now.toISOString(),
  pinnedByKey: by.key,
  pinnedByName: by.name,
  senderKey: draft.senderKey,
  senderName: draft.senderName,
  kind: draft.kind,
  text: toPinText(draft.text),
});

// Adds a pin at the front (newest); an already pinned message stays as it is.
// With `replaceOldest` the oldest pin leaves first when the thread is full.
export const withPin = (
  pins: readonly PinView[],
  pin: PinView,
  replaceOldest = false,
): PinView[] => {
  if (pins.some((entry) => entry.messageId === pin.messageId)) {
    return [...pins];
  }
  const kept =
    replaceOldest && isPinLimitReached(pins.length)
      ? pins.filter((entry) => entry !== pickOldest(pins))
      : pins;

  return [pin, ...kept];
};

export const withoutPin = (pins: readonly PinView[], messageId: number) =>
  pins.filter((entry) => entry.messageId !== messageId);
