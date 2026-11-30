import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { admins, chatMessages, users } from "@/db/schema";
import {
  bumpConversationChange,
  findStoredMessage,
} from "@/features/chat/services/chat-queries";
import { publishMessageUpdate } from "@/features/chat/services/chat-realtime";
import {
  parseAdminTarget,
  USER_READER_KEY,
} from "@/features/chat/utils/chat-rules";
import type { PinContext } from "@/features/chat-pins/services/pin-service";
import {
  loadPinViews,
  type PinMessageInfo,
  type PinSource,
} from "@/features/chat-pins/services/pin-store";
import { pinKindOf, toPinText } from "@/features/chat-pins/utils/pin-rules";
import { logServerError } from "@/services/logger";

// Pinned messages of the coach chat (trainee and admins, one thread per
// trainee). Keys are the chat's own: "user" for the trainee, "admin:<id>".

interface Conversation {
  id: number;
  userId: number;
}

const loadTraineeName = async (userId: number) => {
  const [row] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return row?.name ?? null;
};

export const coachPinSource = (conversation: Conversation): PinSource => ({
  scope: "coach",
  threadId: conversation.id,
  describe: async (messageIds) => {
    if (messageIds.length === 0) {
      return new Map();
    }
    const [rows, traineeName] = await Promise.all([
      db
        .select({
          id: chatMessages.id,
          senderRole: chatMessages.senderRole,
          senderAdminId: chatMessages.senderAdminId,
          senderAdminName: admins.username,
          body: chatMessages.body,
          stickerRef: chatMessages.stickerRef,
          photoId: chatMessages.photoId,
          deletedAt: chatMessages.deletedAt,
          hiddenByAdminId: chatMessages.hiddenByAdminId,
        })
        .from(chatMessages)
        .leftJoin(admins, eq(admins.id, chatMessages.senderAdminId))
        .where(
          and(
            eq(chatMessages.conversationId, conversation.id),
            inArray(chatMessages.id, messageIds),
          ),
        ),
      loadTraineeName(conversation.userId),
    ]);

    return new Map<number, PinMessageInfo>(
      rows.map((row) => [
        row.id,
        {
          senderKey:
            row.senderRole === "user"
              ? USER_READER_KEY
              : `admin:${row.senderAdminId}`,
          senderName:
            row.senderRole === "user" ? traineeName : row.senderAdminName,
          kind: pinKindOf({
            hasSticker: row.stickerRef !== null,
            hasPhoto: row.photoId !== null,
          }),
          text: toPinText(row.body),
          isGone: row.deletedAt !== null || row.hiddenByAdminId !== null,
        },
      ]),
    );
  },
  namesOf: async (keys) => {
    const adminIds = keys.flatMap((key) => {
      const id = parseAdminTarget(key);

      return id === null ? [] : [id];
    });
    const [adminRows, traineeName] = await Promise.all([
      adminIds.length
        ? db
            .select({ id: admins.id, name: admins.username })
            .from(admins)
            .where(inArray(admins.id, adminIds))
        : [],
      keys.includes(USER_READER_KEY)
        ? loadTraineeName(conversation.userId)
        : null,
    ]);
    const names = new Map<string, string | null>(
      adminRows.map((row) => [`admin:${row.id}`, row.name]),
    );

    if (keys.includes(USER_READER_KEY)) {
      names.set(USER_READER_KEY, traineeName);
    }
    return names;
  },
});

// The pins every full thread payload carries, so a pin made on another device
// shows up with the change cursor (pin and unpin bump it).
export const loadCoachPins = (conversation: Conversation) =>
  loadPinViews(coachPinSource(conversation));

export const coachPinContext = (
  conversation: Conversation,
  actorKey: string,
): PinContext => ({
  ...coachPinSource(conversation),
  actorKey,
  loadTarget: async (messageId) => {
    const stored = await findStoredMessage(messageId);

    return stored && stored.conversationId === conversation.id
      ? {
          isGone: stored.deletedAt !== null || stored.hiddenByAdminId !== null,
        }
      : null;
  },
  afterChange: async ({ messageId }) => {
    try {
      await bumpConversationChange(conversation.id);
      await publishMessageUpdate(conversation.id, messageId);
    } catch (error) {
      logServerError("coachPinChange", error, {
        conversationId: conversation.id,
      });
    }
  },
});
