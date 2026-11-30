import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/db";
import { chatGroupMessages } from "@/db/schema";
import { loadShownNames } from "@/features/chat-groups/services/group-names";
import {
  loadPinViews,
  type PinMessageInfo,
  type PinSource,
} from "@/features/chat-pins/services/pin-store";
import { pinKindOf, toPinText } from "@/features/chat-pins/utils/pin-rules";

// Pinned messages of a group. Staff (super admins and PTs) pin; every member
// reads. Names are the reader's own (alias first), like the rest of the thread,
// so the source is built per viewer.

export const groupPinSource = (
  groupId: number,
  viewerKey: string,
): PinSource => ({
  scope: "group",
  threadId: groupId,
  describe: async (messageIds) => {
    if (messageIds.length === 0) {
      return new Map();
    }
    const rows = await db
      .select({
        id: chatGroupMessages.id,
        senderKey: chatGroupMessages.senderKey,
        body: chatGroupMessages.body,
        stickerRef: chatGroupMessages.stickerRef,
        photoId: chatGroupMessages.photoId,
        deletedAt: chatGroupMessages.deletedAt,
        hiddenAt: chatGroupMessages.hiddenAt,
      })
      .from(chatGroupMessages)
      .where(
        and(
          eq(chatGroupMessages.groupId, groupId),
          eq(chatGroupMessages.kind, "message"),
          isNull(chatGroupMessages.audience),
          inArray(chatGroupMessages.id, messageIds),
        ),
      );
    const { nameOf } = await loadShownNames(
      viewerKey,
      rows.flatMap((row) => (row.senderKey === null ? [] : [row.senderKey])),
    );

    return new Map<number, PinMessageInfo>(
      rows.map((row) => [
        row.id,
        {
          senderKey: row.senderKey ?? "",
          senderName: row.senderKey === null ? null : nameOf(row.senderKey),
          kind: pinKindOf({
            hasSticker: row.stickerRef !== null,
            hasPhoto: row.photoId !== null,
          }),
          text: toPinText(row.body),
          isGone: row.deletedAt !== null || row.hiddenAt !== null,
        },
      ]),
    );
  },
  namesOf: async (keys) => {
    const { nameOf } = await loadShownNames(viewerKey, keys);

    return new Map(keys.map((key) => [key, nameOf(key)]));
  },
});

// The pins every full thread payload carries (see loadGroupThread).
export const loadGroupPins = (groupId: number, viewerKey: string) =>
  loadPinViews(groupPinSource(groupId, viewerKey));
