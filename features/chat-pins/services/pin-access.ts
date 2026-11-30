import "server-only";

import { CHAT_MESSAGES } from "@/features/chat/constants/messages";
import { isChatEnabled } from "@/features/chat/services/chat-permission";
import { coachPinContext } from "@/features/chat/services/chat-pins";
import {
  findConversationById,
  findConversationByUserId,
} from "@/features/chat/services/chat-queries";
import {
  adminReaderKey,
  USER_READER_KEY,
} from "@/features/chat/utils/chat-rules";
import {
  loadGroupActor,
  resolveSendBlock,
  sessionOfAdmin,
  sessionOfUser,
} from "@/features/chat-groups/services/group-access";
import { groupPinContext } from "@/features/chat-groups/services/group-pin-context";
import { PIN_MESSAGES } from "@/features/chat-pins/constants";
import type { PinContext } from "@/features/chat-pins/services/pin-service";
import type { PinScope } from "@/features/chat-pins/types";
import { canPin } from "@/features/chat-pins/utils/pin-rules";
import { restrictionErrorFor } from "@/features/restrictions/services/restriction-guard";
import { SOCIAL_MESSAGES } from "@/features/social/constants/social";
import { resolveDmView } from "@/features/social/services/dm-access";
import { dmPinContext } from "@/features/social/services/dm-pins";
import { hasAcceptedTerms } from "@/features/social/services/terms";
import { requireAdminForUser } from "@/services/admin-access";
import { findUserById } from "@/services/users";

// Who may open a thread and who may change its pins. The caller has already
// run requireUser() / requireAdmin() and validated the input; this answers
// with a context for pin-service or the message to return. A thread that is
// not the caller's answers "not found", so ids cannot be probed.
//
// `read` = list only; `pin` and `unpin` need the right to write. A restricted
// trainee may still unpin, like they may still unsend.

export type PinMode = "read" | "pin" | "unpin";

export type PinAccess =
  { ok: true; context: PinContext } | { ok: false; message: string };

const denied = (message: string): PinAccess => ({ ok: false, message });
const granted = (context: PinContext): PinAccess => ({ ok: true, context });

interface Target {
  scope: PinScope;
  threadId: number;
}

export interface PinUser {
  id: number;
  chatEnabled: boolean | null;
  termsVersion: number | null;
}

export interface PinAdmin {
  id: number;
  role: string | null | undefined;
}

export const resolveUserPinAccess = async (
  user: PinUser,
  { scope, threadId }: Target,
  mode: PinMode,
): Promise<PinAccess> => {
  const isWrite = mode !== "read";

  switch (scope) {
    case "coach": {
      const conversation = await findConversationByUserId(user.id);

      if (!conversation || conversation.id !== threadId) {
        return denied(CHAT_MESSAGES.CONVERSATION_NOT_FOUND);
      }
      if (isWrite && !isChatEnabled(user)) {
        return denied(CHAT_MESSAGES.CHAT_LOCKED);
      }
      const restricted =
        mode === "pin" ? await restrictionErrorFor(user.id) : null;

      return restricted
        ? denied(restricted)
        : granted(coachPinContext(conversation, USER_READER_KEY));
    }
    case "group": {
      const found = await loadGroupActor(threadId, sessionOfUser(user));

      if (!found) {
        return denied(CHAT_MESSAGES.CONVERSATION_NOT_FOUND);
      }
      if (
        isWrite &&
        !canPin({
          scope,
          role: "user",
          isGroupStaff: found.actor.role !== "trainee",
        })
      ) {
        return denied(PIN_MESSAGES.NOT_ALLOWED);
      }
      return granted(groupPinContext(found));
    }
    case "dm": {
      if (!hasAcceptedTerms(user)) {
        return denied(SOCIAL_MESSAGES.TERMS_REQUIRED);
      }
      const view = await resolveDmView(threadId, { kind: "user", id: user.id });

      if (!view || view.access !== "member") {
        return denied(CHAT_MESSAGES.CONVERSATION_NOT_FOUND);
      }
      const restricted =
        mode === "pin" ? await restrictionErrorFor(user.id) : null;

      // Sending is off between trainees (read-only history), but pinning is
      // not sending: a member may still pin and unpin in an old conversation.
      return restricted
        ? denied(restricted)
        : granted(dmPinContext(view.conversation.id, user.id));
    }
  }
};

export const resolveAdminPinAccess = async (
  admin: PinAdmin,
  { scope, threadId }: Target,
  mode: PinMode,
): Promise<PinAccess> => {
  const isWrite = mode !== "read";

  switch (scope) {
    case "coach": {
      const conversation = await findConversationById(threadId);
      const trainee = conversation
        ? await findUserById(conversation.userId)
        : null;

      if (!conversation || !trainee) {
        return denied(CHAT_MESSAGES.CONVERSATION_NOT_FOUND);
      }
      // PT workspace and hidden trainees, same as every admin chat action.
      await requireAdminForUser(trainee.id);
      if (isWrite && !isChatEnabled(trainee)) {
        return denied(CHAT_MESSAGES.CHAT_LOCKED);
      }
      return granted(coachPinContext(conversation, adminReaderKey(admin.id)));
    }
    case "group": {
      const found = await loadGroupActor(threadId, sessionOfAdmin(admin));

      if (!found) {
        return denied(CHAT_MESSAGES.CONVERSATION_NOT_FOUND);
      }
      if (isWrite) {
        const block = await resolveSendBlock({
          ...found,
          user: null,
          ignoreManagersOnly: true,
        });

        if (block) {
          return denied(block.message);
        }
      }
      return granted(groupPinContext(found));
    }
    case "dm":
      // The super admin only reads a friend chat; a PT never opens one.
      return denied(CHAT_MESSAGES.CONVERSATION_NOT_FOUND);
  }
};
