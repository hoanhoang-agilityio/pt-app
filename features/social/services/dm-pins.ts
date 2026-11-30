import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { dmMessages, users } from "@/db/schema";
import type { PinContext } from "@/features/chat-pins/services/pin-service";
import {
  loadPinViews,
  type PinMessageInfo,
  type PinSource,
} from "@/features/chat-pins/services/pin-store";
import { pinKindOf, toPinText } from "@/features/chat-pins/utils/pin-rules";
import { publishDmEvent } from "@/features/social/services/dm-notify";
import { logServerError } from "@/services/logger";

// Pinned messages of a friend chat. Keys are "user:<id>". A friend chat has no
// change cursor: the thread poll carries the pins on every answer and the
// "update" event (the one unsend uses) wakes the other member's screen.

const USER_KEY = /^user:([1-9]\d{0,14})$/;

const loadNames = async (userIds: number[]) =>
  userIds.length === 0
    ? []
    : db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(inArray(users.id, userIds));

export const dmPinSource = (conversationId: number): PinSource => ({
  scope: "dm",
  threadId: conversationId,
  describe: async (messageIds) => {
    if (messageIds.length === 0) {
      return new Map();
    }
    const rows = await db
      .select({
        id: dmMessages.id,
        senderId: dmMessages.senderId,
        body: dmMessages.body,
        photoId: dmMessages.photoId,
        deletedAt: dmMessages.deletedAt,
      })
      .from(dmMessages)
      .where(
        and(
          eq(dmMessages.conversationId, conversationId),
          inArray(dmMessages.id, messageIds),
        ),
      );
    const names = new Map(
      (await loadNames([...new Set(rows.map((row) => row.senderId))])).map(
        (row) => [row.id, row.name],
      ),
    );

    return new Map<number, PinMessageInfo>(
      rows.map((row) => [
        row.id,
        {
          senderKey: `user:${row.senderId}`,
          senderName: names.get(row.senderId) ?? null,
          kind: pinKindOf({
            hasSticker: false,
            hasPhoto: row.photoId !== null,
          }),
          text: toPinText(row.body),
          isGone: row.deletedAt !== null,
        },
      ]),
    );
  },
  namesOf: async (keys) => {
    const ids = keys.flatMap((key) => {
      const match = USER_KEY.exec(key);

      return match ? [Number(match[1])] : [];
    });

    return new Map<string, string | null>(
      (await loadNames(ids)).map((row) => [`user:${row.id}`, row.name]),
    );
  },
});

export const loadDmPins = (conversationId: number) =>
  loadPinViews(dmPinSource(conversationId));

export const dmPinContext = (
  conversationId: number,
  actorId: number,
): PinContext => ({
  ...dmPinSource(conversationId),
  actorKey: `user:${actorId}`,
  loadTarget: async (messageId) => {
    const [row] = await db
      .select({ deletedAt: dmMessages.deletedAt })
      .from(dmMessages)
      .where(
        and(
          eq(dmMessages.id, messageId),
          eq(dmMessages.conversationId, conversationId),
        ),
      )
      .limit(1);

    return row ? { isGone: row.deletedAt !== null } : null;
  },
  afterChange: async ({ messageId }) => {
    try {
      await publishDmEvent("UPDATE", conversationId, messageId, actorId);
    } catch (error) {
      logServerError("dmPinChange", error, { conversationId });
    }
  },
});
