import "server-only";

import type { GroupContext } from "@/features/chat-groups/services/group-access";
import { groupPinSource } from "@/features/chat-groups/services/group-pins";
import {
  bumpGroupChange,
  findStoredGroupMessage,
} from "@/features/chat-groups/services/group-queries";
import {
  publishGroupMessage,
  publishGroupUpdate,
} from "@/features/chat-groups/services/group-realtime";
import { appendSystemLine } from "@/features/chat-groups/services/group-system-lines";
import type { PinContext } from "@/features/chat-pins/services/pin-service";
import { logServerError } from "@/services/logger";

// What pin and unpin need in a group: the message check and the change that
// follows (cursor, realtime event, and the "pinned a message" system line).

export const groupPinContext = ({
  group,
  actor,
}: GroupContext): PinContext => ({
  ...groupPinSource(group.id, actor.key),
  actorKey: actor.key,
  loadTarget: async (messageId) => {
    const stored = await findStoredGroupMessage(group.id, messageId);

    // A system line or an alert is not a message anyone can pin.
    return stored && stored.kind === "message" && stored.audience === null
      ? { isGone: stored.deletedAt !== null || stored.hiddenAt !== null }
      : null;
  },
  afterChange: async ({ messageId, kind }) => {
    try {
      await bumpGroupChange(group.id);
      await publishGroupUpdate(group.id, messageId);
      if (kind === "pin") {
        const lineId = await appendSystemLine(group.id, {
          type: "pin",
          actorKey: actor.key,
          messageId,
        });

        await publishGroupMessage(group.id, lineId);
      }
    } catch (error) {
      logServerError("groupPinChange", error, { groupId: group.id });
    }
  },
});
