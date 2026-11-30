export type PinScope = "coach" | "group" | "dm";

export type PinKind = "text" | "photo" | "sticker";

// One pinned message as the bar and the list draw it. Names are real names
// (the viewer's alias or nickname is applied by the screen); the preview is
// computed on the server so a pin whose message is not loaded still shows.
export interface PinView {
  messageId: number;
  // ISO time.
  pinnedAt: string;
  // The scope's key format: "user" / "admin:<id>" (coach chat), "user:<id>" /
  // "admin:<id>" (group and friend chat).
  pinnedByKey: string;
  pinnedByName: string | null;
  senderKey: string;
  senderName: string | null;
  kind: PinKind;
  // The text or caption, trimmed to PIN_PREVIEW_LENGTH; empty for a bare
  // photo or sticker.
  text: string;
}

export type PinResult =
  | { status: "success"; pins: PinView[] }
  // The thread already has MAX_PINS: ask the person, then retry with
  // `replaceOldest` (same status the delete-exercise confirmation uses).
  | { status: "needs-confirm"; pins: PinView[] }
  | { status: "error"; message: string };

export type ListPinsResult =
  { status: "success"; pins: PinView[] } | { status: "error"; message: string };

// What a screen knows about a message when it asks to pin it.
export interface PinDraft {
  messageId: number;
  senderKey: string;
  senderName: string | null;
  kind: PinKind;
  text: string;
}
