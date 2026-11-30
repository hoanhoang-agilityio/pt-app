"use client";

import { Pin } from "lucide-react";
import { useTranslations } from "next-intl";

import { PtChangeAlertLine } from "@/features/chat-groups/components/PtChangeAlertLine";
import {
  showsAlertButtons,
  systemLineOf,
} from "@/features/chat-groups/utils/group-display";
import type { SystemEvent } from "@/features/chat-groups/utils/system-event";

interface GroupSystemLineProps {
  groupId: number;
  messageId: number | null;
  event: SystemEvent | null;
  eventNames: Readonly<Record<string, string | null>>;
  // Only a super admin gets Keep / Remove on an open alert.
  canResolveAlert: boolean;
  onChanged: () => void;
  // The "pinned a message" line jumps to that message when tapped.
  onJumpToMessage?: (messageId: number) => void;
}

// A grey, centred line (no bubble) worded from the event in the reader's
// language. An open PT-change alert becomes a card with buttons for super
// admins; once resolved it is a plain line saying what was chosen.
export const GroupSystemLine = ({
  groupId,
  messageId,
  event,
  eventNames,
  canResolveAlert,
  onChanged,
  onJumpToMessage,
}: GroupSystemLineProps) => {
  const t = useTranslations("chatGroups");
  const line = systemLineOf(event, eventNames, {
    deletedMember: t("thread.deletedMember"),
    noPt: t("alert.noPt"),
  });
  // Keys come from systemLineOf, always under "systemLine.".
  const text = t(line.key as "systemLine.unknown", line.params);

  if (messageId !== null && showsAlertButtons(event, canResolveAlert)) {
    return (
      <PtChangeAlertLine
        groupId={groupId}
        messageId={messageId}
        text={text}
        onChanged={onChanged}
      />
    );
  }
  if (event?.type === "pin" && onJumpToMessage) {
    return (
      <p className="mx-4 mt-3 mb-1 flex justify-center">
        <button
          type="button"
          onClick={() => onJumpToMessage(event.messageId)}
          className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-xs text-muted transition active:bg-line"
        >
          <Pin className="size-3.5 shrink-0 text-accent" aria-hidden />
          <span className="truncate">{text}</span>
        </button>
      </p>
    );
  }
  return (
    <p className="mx-4 mt-3 mb-1 text-center text-xs text-muted">{text}</p>
  );
};
