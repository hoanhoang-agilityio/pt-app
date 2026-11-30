"use server";

import { PIN_MESSAGES } from "@/features/chat-pins/constants";
import { resolveUserPinAccess } from "@/features/chat-pins/services/pin-access";
import {
  listPins,
  pinMessage,
  unpinMessage,
} from "@/features/chat-pins/services/pin-service";
import type { ListPinsResult, PinResult } from "@/features/chat-pins/types";
import {
  listPinsInputSchema,
  pinInputSchema,
  unpinInputSchema,
} from "@/features/chat-pins/utils/pin-rules";
import { withResultErrorHandling } from "@/services/action-errors";
import { requireUser } from "@/services/auth-guard";

// Pinned messages for a signed-in trainee: the coach chat, a group they are in
// (read only: pinning there is staff only) and a friend chat. Admins use
// pin-admin-actions.ts. Messages are never logged.

const invalid = () => ({
  status: "error" as const,
  message: PIN_MESSAGES.INVALID_INPUT,
});

export const pinMessageAction = withResultErrorHandling(
  "pinMessage",
  async (input: unknown): Promise<PinResult> => {
    const user = await requireUser();
    const parsed = pinInputSchema.safeParse(input);

    if (!parsed.success) {
      return invalid();
    }
    const access = await resolveUserPinAccess(user, parsed.data, "pin");

    return access.ok
      ? pinMessage(access.context, parsed.data)
      : { status: "error", message: access.message };
  },
);

export const unpinMessageAction = withResultErrorHandling(
  "unpinMessage",
  async (input: unknown): Promise<PinResult> => {
    const user = await requireUser();
    const parsed = unpinInputSchema.safeParse(input);

    if (!parsed.success) {
      return invalid();
    }
    const access = await resolveUserPinAccess(user, parsed.data, "unpin");

    return access.ok
      ? unpinMessage(access.context, parsed.data)
      : { status: "error", message: access.message };
  },
);

export const listPinsAction = withResultErrorHandling(
  "listPins",
  async (input: unknown): Promise<ListPinsResult> => {
    const user = await requireUser();
    const parsed = listPinsInputSchema.safeParse(input);

    if (!parsed.success) {
      return invalid();
    }
    const access = await resolveUserPinAccess(user, parsed.data, "read");

    return access.ok
      ? listPins(access.context)
      : { status: "error", message: access.message };
  },
);
