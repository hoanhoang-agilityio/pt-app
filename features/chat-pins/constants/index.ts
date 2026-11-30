// Pinned messages (docs/specs/pin-messages.md).

// Most pins one thread keeps. Pinning one more asks to replace the oldest.
export const MAX_PINS = 10;

// Segments of the vertical indicator on the pinned bar.
export const MAX_INDICATOR_SEGMENTS = 4;

// Longest preview line the server sends for a pinned message.
export const PIN_PREVIEW_LENGTH = 120;

// Messages that leave the server; Vietnamese like the other constants and
// localized on the way out (messages/*/errors.json, group "chatPins").
export const PIN_MESSAGES = {
  INVALID_INPUT: "Không ghim được tin nhắn này",
  THREAD_NOT_FOUND: "Không tìm thấy cuộc trò chuyện",
  MESSAGE_NOT_FOUND: "Không tìm thấy tin nhắn",
  MESSAGE_UNSENT: "Không thể ghim tin nhắn đã thu hồi",
  NOT_ALLOWED: "Chỉ quản lý mới ghim được tin nhắn trong nhóm",
} as const;
