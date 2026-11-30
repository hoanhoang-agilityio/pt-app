import { describe, expect, it } from "vitest";

import { MAX_PINS } from "@/features/chat-pins/constants";
import type { PinView } from "@/features/chat-pins/types";
import {
  canPin,
  clampPinIndex,
  indicatorSegments,
  isPinLimitReached,
  listPinsInputSchema,
  nextPinIndex,
  pickOldest,
  pinInputSchema,
  pinKindOf,
  provisionalPin,
  sortNewestFirst,
  toPinText,
  unpinInputSchema,
  withoutPin,
  withPin,
} from "@/features/chat-pins/utils/pin-rules";

const pin = (messageId: number, at: number): PinView => ({
  messageId,
  pinnedAt: new Date(at).toISOString(),
  pinnedByKey: "user",
  pinnedByName: "An",
  senderKey: "user",
  senderName: "An",
  kind: "text",
  text: `m${messageId}`,
});

describe("canPin", () => {
  it("lets every member of a coach chat pin", () => {
    expect(canPin({ scope: "coach", role: "user" })).toBe(true);
    expect(canPin({ scope: "coach", role: "admin" })).toBe(true);
  });

  it("lets only staff pin in a group", () => {
    expect(canPin({ scope: "group", role: "admin", isGroupStaff: true })).toBe(
      true,
    );
    expect(canPin({ scope: "group", role: "user", isGroupStaff: false })).toBe(
      false,
    );
    expect(canPin({ scope: "group", role: "user" })).toBe(false);
  });

  it("lets a friend chat member pin but not the read-only admin", () => {
    expect(canPin({ scope: "dm", role: "user" })).toBe(true);
    expect(canPin({ scope: "dm", role: "admin" })).toBe(false);
  });
});

describe("pickOldest", () => {
  it("is null for no pins", () => {
    expect(pickOldest([])).toBeNull();
  });

  it("takes the earliest pinnedAt", () => {
    const rows = [
      { id: 1, pinnedAt: new Date(3000) },
      { id: 2, pinnedAt: new Date(1000) },
      { id: 3, pinnedAt: new Date(2000) },
    ];

    expect(pickOldest(rows)?.id).toBe(2);
  });

  it("breaks a tie with the lowest id", () => {
    const rows = [
      { id: 9, pinnedAt: 1000 },
      { id: 4, pinnedAt: 1000 },
    ];

    expect(pickOldest(rows)?.id).toBe(4);
  });
});

describe("sortNewestFirst", () => {
  it("orders newest first without touching the input", () => {
    const rows = [pin(1, 1000), pin(2, 3000), pin(3, 2000)];
    const sorted = sortNewestFirst(rows);

    expect(sorted.map((row) => row.messageId)).toEqual([2, 3, 1]);
    expect(rows.map((row) => row.messageId)).toEqual([1, 2, 3]);
  });
});

describe("nextPinIndex and clampPinIndex", () => {
  it("moves to the next older pin and wraps to the newest", () => {
    expect(nextPinIndex(0, 3)).toBe(1);
    expect(nextPinIndex(2, 3)).toBe(0);
  });

  it("stays on 0 with one or no pin", () => {
    expect(nextPinIndex(0, 1)).toBe(0);
    expect(nextPinIndex(5, 0)).toBe(0);
  });

  it("clamps a stale index after a pin was removed", () => {
    expect(clampPinIndex(4, 3)).toBe(2);
    expect(clampPinIndex(-1, 3)).toBe(0);
    expect(clampPinIndex(2, 0)).toBe(0);
  });
});

describe("indicatorSegments", () => {
  it("has one segment per pin up to four", () => {
    expect(indicatorSegments(3, 1)).toEqual({ total: 3, active: 1 });
    expect(indicatorSegments(4, 3)).toEqual({ total: 4, active: 3 });
  });

  it("caps at four and maps the position proportionally", () => {
    expect(indicatorSegments(10, 0)).toEqual({ total: 4, active: 0 });
    expect(indicatorSegments(10, 5)).toEqual({ total: 4, active: 2 });
    expect(indicatorSegments(10, 9)).toEqual({ total: 4, active: 3 });
  });

  it("has no segments without pins", () => {
    expect(indicatorSegments(0, 0)).toEqual({ total: 0, active: 0 });
  });
});

describe("toPinText and pinKindOf", () => {
  it("collapses whitespace and cuts long text", () => {
    expect(toPinText("  a \n\n b  ")).toBe("a b");
    expect(toPinText("x".repeat(500))).toHaveLength(120);
    expect(toPinText(null)).toBe("");
  });

  it("names sticker before photo before text", () => {
    expect(pinKindOf({ hasSticker: true, hasPhoto: false })).toBe("sticker");
    expect(pinKindOf({ hasSticker: false, hasPhoto: true })).toBe("photo");
    expect(pinKindOf({ hasSticker: false, hasPhoto: false })).toBe("text");
  });
});

describe("withPin and withoutPin", () => {
  it("puts the new pin first", () => {
    const next = withPin([pin(1, 1000)], pin(2, 2000));

    expect(next.map((row) => row.messageId)).toEqual([2, 1]);
  });

  it("ignores a message that is already pinned", () => {
    const next = withPin([pin(1, 1000)], pin(1, 2000));

    expect(next).toHaveLength(1);
    expect(next[0].pinnedAt).toBe(new Date(1000).toISOString());
  });

  it("drops the oldest only when full and asked to replace", () => {
    const full = Array.from({ length: MAX_PINS }, (_, i) =>
      pin(i + 1, (i + 1) * 1000),
    );
    const replaced = withPin(full, pin(99, 99_000), true);

    expect(replaced).toHaveLength(MAX_PINS);
    expect(replaced.some((row) => row.messageId === 1)).toBe(false);
    expect(replaced[0].messageId).toBe(99);
    expect(withPin(full.slice(0, 3), pin(99, 99_000), true)).toHaveLength(4);
  });

  it("removes one message", () => {
    expect(
      withoutPin([pin(1, 1), pin(2, 2)], 1).map((row) => row.messageId),
    ).toEqual([2]);
  });

  it("builds a provisional pin from the draft", () => {
    const made = provisionalPin(
      {
        messageId: 7,
        senderKey: "admin:2",
        senderName: "Lan",
        kind: "photo",
        text: "  hello \n world ",
      },
      { key: "user", name: "An" },
      new Date(5000),
    );

    expect(made).toMatchObject({
      messageId: 7,
      pinnedByKey: "user",
      kind: "photo",
      text: "hello world",
      pinnedAt: new Date(5000).toISOString(),
    });
  });
});

describe("limit and schemas", () => {
  it("reports the limit at MAX_PINS", () => {
    expect(isPinLimitReached(MAX_PINS - 1)).toBe(false);
    expect(isPinLimitReached(MAX_PINS)).toBe(true);
  });

  it("accepts a valid pin input and rejects bad ones", () => {
    expect(
      pinInputSchema.safeParse({
        scope: "group",
        threadId: 1,
        messageId: 2,
        replaceOldest: true,
      }).success,
    ).toBe(true);
    for (const bad of [
      { scope: "other", threadId: 1, messageId: 2 },
      { scope: "coach", threadId: 0, messageId: 2 },
      { scope: "coach", threadId: 1, messageId: 1.5 },
      { scope: "coach", threadId: 1, messageId: 2, replaceOldest: "yes" },
    ]) {
      expect(pinInputSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("validates unpin and list inputs", () => {
    expect(
      unpinInputSchema.safeParse({ scope: "dm", threadId: 3, messageId: 4 })
        .success,
    ).toBe(true);
    expect(
      unpinInputSchema.safeParse({ scope: "dm", threadId: 3 }).success,
    ).toBe(false);
    expect(
      listPinsInputSchema.safeParse({ scope: "dm", threadId: 3 }).success,
    ).toBe(true);
  });
});
