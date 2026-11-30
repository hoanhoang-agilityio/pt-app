import {
  adminReaderKey,
  parseAdminTarget,
  USER_READER_KEY,
} from "@/features/chat/utils/chat-rules";
import { adminLabel } from "@/features/chat/utils/chat-settings";
import {
  type CoachViewer,
  photosOf,
  type ThreadMessage,
} from "@/features/chat/utils/chat-thread-rules";
import { displayNameFor } from "@/features/chat/utils/display-name";
import type { PinDraft } from "@/features/chat-pins/types";

// How the coach chat words and keys its pinned messages. The server keys pins
// like the read cursors: "user" or "admin:<id>".

export const coachViewerKey = (viewer: CoachViewer) =>
  viewer.role === "admin" ? adminReaderKey(viewer.adminId) : USER_READER_KEY;

export const coachSenderKey = (
  message: Pick<ThreadMessage, "senderRole" | "senderAdminId">,
) =>
  message.senderRole === "user"
    ? USER_READER_KEY
    : adminReaderKey(message.senderAdminId ?? 0);

// What a bubble tells the pinned bar before the server answers.
export const coachPinDraft = (
  message: ThreadMessage,
  messageId: number,
  viewer: CoachViewer,
): PinDraft => ({
  messageId,
  senderKey: coachSenderKey(message),
  senderName:
    message.senderRole === "admin"
      ? message.senderAdminName
      : viewer.role === "admin"
        ? viewer.peerName
        : null,
  kind: message.sticker
    ? "sticker"
    : photosOf(message).length > 0
      ? "photo"
      : "text",
  text: message.body,
});

// The shown name of a sender or pinner: "you" for me, the shared nicknames
// otherwise (a trainee sees the PT side under the "pt" nickname), the real
// name as the fallback.
export const coachPinLabel = ({
  key,
  name,
  viewer,
  nicknames,
  labels,
}: {
  key: string;
  name: string | null;
  viewer: CoachViewer;
  nicknames: Readonly<Record<string, string>>;
  labels: { you: string; trainee: string; deletedAdmin: string };
}) => {
  if (key === coachViewerKey(viewer)) {
    return labels.you;
  }
  if (key === USER_READER_KEY) {
    return displayNameFor(nicknames, "user", name ?? labels.trainee);
  }
  const adminId = parseAdminTarget(key);

  return name === null
    ? labels.deletedAdmin
    : adminLabel(
        nicknames,
        adminId,
        name,
        viewer.role === "user" ? "pt" : undefined,
      );
};
