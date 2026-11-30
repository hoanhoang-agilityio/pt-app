"use server";

import { PIN_MESSAGES } from "@/features/chat-pins/constants";
import { resolveAdminPinAccess } from "@/features/chat-pins/services/pin-access";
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
import { requireAdmin } from "@/services/auth-guard";

// Pinned messages for a signed-in admin (super admin or PT): the coach chat of
// a trainee they may work with and the groups they belong to. A friend chat is
// not theirs to pin in (it answers "not found").

const invalid = () => ({
  status: "error" as const,
  message: PIN_MESSAGES.INVALID_INPUT,
});

export const adminPinMessageAction = withResultErrorHandling(
  "adminPinMessage",
  async (input: unknown): Promise<PinResult> => {
    const admin = await requireAdmin();
    const parsed = pinInputSchema.safeParse(input);

    if (!parsed.success) {
      return invalid();
    }
    const access = await resolveAdminPinAccess(admin, parsed.data, "pin");

    return access.ok
      ? pinMessage(access.context, parsed.data)
      : { status: "error", message: access.message };
  },
);

export const adminUnpinMessageAction = withResultErrorHandling(
  "adminUnpinMessage",
  async (input: unknown): Promise<PinResult> => {
    const admin = await requireAdmin();
    const parsed = unpinInputSchema.safeParse(input);

    if (!parsed.success) {
      return invalid();
    }
    const access = await resolveAdminPinAccess(admin, parsed.data, "unpin");

    return access.ok
      ? unpinMessage(access.context, parsed.data)
      : { status: "error", message: access.message };
  },
);

export const adminListPinsAction = withResultErrorHandling(
  "adminListPins",
  async (input: unknown): Promise<ListPinsResult> => {
    const admin = await requireAdmin();
    const parsed = listPinsInputSchema.safeParse(input);

    if (!parsed.success) {
      return invalid();
    }
    const access = await resolveAdminPinAccess(admin, parsed.data, "read");

    return access.ok
      ? listPins(access.context)
      : { status: "error", message: access.message };
  },
);
