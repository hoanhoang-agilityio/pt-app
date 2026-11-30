import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { chatPins } from "@/db/schema";
import { MAX_PINS, PIN_MESSAGES } from "@/features/chat-pins/constants";
import {
  listPinRows,
  loadPinViews,
  type PinSource,
} from "@/features/chat-pins/services/pin-store";
import type { ListPinsResult, PinResult } from "@/features/chat-pins/types";
import { pickOldest } from "@/features/chat-pins/utils/pin-rules";

// Pin and unpin for every scope. The caller has already checked the session,
// that the person may open the thread and that they may pin (canPin); this
// module checks the message and keeps the thread within MAX_PINS.

export interface PinContext extends PinSource {
  // "user" / "admin:<id>" (coach chat), "user:<id>" / "admin:<id>" otherwise.
  actorKey: string;
  // The message of this thread, or null when it is not in it.
  loadTarget: (messageId: number) => Promise<{ isGone: boolean } | null>;
  // After a real change: move the thread's change cursor, tell the open
  // screens, and (groups) write the system line. Never throws.
  afterChange: (change: {
    messageId: number;
    kind: "pin" | "unpin";
  }) => Promise<void>;
}

type Outcome =
  | { kind: "created" }
  | { kind: "exists" }
  | { kind: "limit" }
  | { kind: "gone" };

// One transaction: the count, the optional removal of the oldest pin and the
// insert see the same rows, so two people pinning at once cannot pass the max.
const insertPin = async (
  context: PinContext,
  messageId: number,
  replaceOldest: boolean,
  now: Date,
): Promise<Outcome> => {
  // The messages are read on the shared connection, which a transaction
  // holds, so liveness is read just before it; the rows are re-read inside.
  const known = await listPinRows(context.scope, context.threadId);
  const infos = await context.describe([
    ...new Set([...known.map((row) => row.messageId), messageId]),
  ]);
  // A pin added after the snapshot has no info yet and counts as live.
  const isLive = (id: number) => {
    const info = infos.get(id);

    return info === undefined
      ? !known.some((row) => row.messageId === id)
      : !info.isGone;
  };

  // The target may have been unsent since loadTarget.
  if (!isLive(messageId) || !infos.has(messageId)) {
    return { kind: "gone" };
  }
  return db.transaction(async (tx) => {
    const allRows = await listPinRows(context.scope, context.threadId, tx);
    // Rows whose message is unsent, hidden or missing are not shown; they
    // must not count toward the max or be picked as "the oldest".
    const stale = allRows.filter((row) => !isLive(row.messageId));

    if (stale.length > 0) {
      await tx.delete(chatPins).where(
        inArray(
          chatPins.id,
          stale.map((row) => row.id),
        ),
      );
    }
    const rows = allRows.filter((row) => isLive(row.messageId));

    if (rows.some((row) => row.messageId === messageId)) {
      return { kind: "exists" } as const;
    }
    if (rows.length >= MAX_PINS) {
      if (!replaceOldest) {
        return { kind: "limit" } as const;
      }
      const oldest = pickOldest(rows);

      if (oldest) {
        await tx.delete(chatPins).where(eq(chatPins.id, oldest.id));
      }
    }
    await tx.insert(chatPins).values({
      scope: context.scope,
      threadId: context.threadId,
      messageId,
      pinnedByKey: context.actorKey,
      pinnedAt: now,
    });
    return { kind: "created" } as const;
  });
};

export const pinMessage = async (
  context: PinContext,
  {
    messageId,
    replaceOldest = false,
  }: { messageId: number; replaceOldest?: boolean },
  now = new Date(),
): Promise<PinResult> => {
  const target = await context.loadTarget(messageId);

  if (!target) {
    return { status: "error", message: PIN_MESSAGES.MESSAGE_NOT_FOUND };
  }
  if (target.isGone) {
    return { status: "error", message: PIN_MESSAGES.MESSAGE_UNSENT };
  }
  const outcome = await insertPin(context, messageId, replaceOldest, now);

  if (outcome.kind === "gone") {
    return { status: "error", message: PIN_MESSAGES.MESSAGE_UNSENT };
  }
  if (outcome.kind === "limit") {
    return { status: "needs-confirm", pins: await loadPinViews(context) };
  }
  if (outcome.kind === "created") {
    await context.afterChange({ messageId, kind: "pin" });
  }
  return { status: "success", pins: await loadPinViews(context) };
};

// Idempotent: unpinning a message that is not pinned just returns the list.
export const unpinMessage = async (
  context: PinContext,
  { messageId }: { messageId: number },
): Promise<PinResult> => {
  const removed = await db
    .delete(chatPins)
    .where(
      and(
        eq(chatPins.scope, context.scope),
        eq(chatPins.threadId, context.threadId),
        eq(chatPins.messageId, messageId),
      ),
    )
    .returning({ id: chatPins.id });

  if (removed.length > 0) {
    await context.afterChange({ messageId, kind: "unpin" });
  }
  return { status: "success", pins: await loadPinViews(context) };
};

export const listPins = async (
  context: PinSource,
): Promise<ListPinsResult> => ({
  status: "success",
  pins: await loadPinViews(context),
});
