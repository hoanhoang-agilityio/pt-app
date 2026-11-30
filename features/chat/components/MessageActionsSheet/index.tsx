"use client";

import clsx from "clsx";
import { Copy, Flag, Pencil, Pin, PinOff, Reply, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { BottomSheet } from "@/components/common/BottomSheet";
import { ReactionRow } from "@/components/ReactionRow";
import {
  canEditOrUnsend,
  formatSentAt,
  myReactionOf,
  type ThreadMessage,
  type ThreadViewer,
} from "@/features/chat/utils/chat-thread-rules";

interface MessageActionsSheetProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  message: ThreadMessage;
  viewer: ThreadViewer;
  // False while chat is locked: the thread is read-only, only Copy remains.
  canWrite: boolean;
  // Set only when the viewer may report this message (see canReportMessage).
  onReport?: () => void;
  onReact: (emoji: string | null) => void;
  onReply: () => void;
  onCopy: () => void;
  onEdit: () => void;
  onUnsend: () => void;
  // Pin or unpin this message; left out when the viewer may not pin here.
  pin?: { isPinned: boolean; onToggle: () => void };
  // Rows a screen adds after the standard ones (group chat: hide / unhide).
  extra?: ReactNode;
}

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-base font-medium text-fg transition active:bg-line";

const ActionRow = ({
  icon,
  label,
  onClick,
  isDanger = false,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  isDanger?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={clsx(ROW, isDanger && "text-danger")}
  >
    {icon}
    {label}
  </button>
);

// Long-press sheet: the reactions (mine highlighted, tap again removes),
// the exact send time, then Reply / Copy / Edit / Unsend. Edit and Unsend are
// only offered on my own messages; Report only on the other side's; a sticker offers neither Copy nor Edit.
export const MessageActionsSheet = ({
  isOpen,
  onOpenChange,
  message,
  viewer,
  canWrite,
  onReact,
  onReply,
  onCopy,
  onEdit,
  onUnsend,
  onReport,
  pin,
  extra,
}: MessageActionsSheetProps) => {
  const locale = useLocale();
  const t = useTranslations("chat.messageActions");
  const tPin = useTranslations("chatPins");
  const mine = myReactionOf(message, viewer);
  // A sticker has no text: it can be reacted to, replied to and unsent only.
  // A photo without a caption has no text to copy or edit either.
  const isSticker =
    Boolean(message.sticker) || (Boolean(message.photo) && !message.body);
  const canModify = canWrite && canEditOrUnsend(message, viewer);

  return (
    <BottomSheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("title")}
      description={t("sentAt", {
        time: formatSentAt(message.createdAt, locale),
      })}
    >
      {canWrite && (
        <ReactionRow mine={mine} label={t("reactions")} onPick={onReact} />
      )}
      <div className="flex flex-col">
        {canWrite && (
          <ActionRow
            icon={<Reply className="size-5" aria-hidden />}
            label={t("reply")}
            onClick={onReply}
          />
        )}
        {pin && (
          <ActionRow
            icon={
              pin.isPinned ? (
                <PinOff className="size-5" aria-hidden />
              ) : (
                <Pin className="size-5" aria-hidden />
              )
            }
            label={pin.isPinned ? tPin("actions.unpin") : tPin("actions.pin")}
            onClick={pin.onToggle}
          />
        )}
        {!isSticker && (
          <ActionRow
            icon={<Copy className="size-5" aria-hidden />}
            label={t("copy")}
            onClick={onCopy}
          />
        )}
        {canModify && !isSticker && (
          <ActionRow
            icon={<Pencil className="size-5" aria-hidden />}
            label={t("edit")}
            onClick={onEdit}
          />
        )}
        {canModify && (
          <ActionRow
            icon={<Undo2 className="size-5" aria-hidden />}
            label={t("unsend")}
            onClick={onUnsend}
            isDanger
          />
        )}
        {onReport && (
          <ActionRow
            icon={<Flag className="size-5" aria-hidden />}
            label={t("report")}
            onClick={onReport}
            isDanger
          />
        )}
        {extra}
      </div>
    </BottomSheet>
  );
};
