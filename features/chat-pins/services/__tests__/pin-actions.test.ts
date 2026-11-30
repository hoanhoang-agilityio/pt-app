import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDb, type TestDb } from "@/db/__tests__/create-test-db";
import {
  chatConversations,
  chatGroupMessages,
  chatMessages,
  chatPins,
  dmConversations,
  dmMessages,
  users,
} from "@/db/schema";
import {
  seedAdmin,
  seedGroup,
  seedMessage,
  seedUser,
} from "@/features/chat-groups/services/__tests__/seed";
import { MAX_PINS } from "@/features/chat-pins/constants";
import { TERMS_VERSION } from "@/features/social/constants/social";

type Actor =
  | { kind: "admin"; id: number; role: "super_admin" | "pt" }
  | {
      kind: "user";
      id: number;
      chatEnabled: boolean | null;
      termsVersion: number | null;
    };

const state = vi.hoisted(() => ({
  db: null as unknown,
  actor: null as unknown,
  events: [] as string[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/db", () => ({
  db: new Proxy(
    {},
    { get: (_target, property) => Reflect.get(state.db as object, property) },
  ),
}));
vi.mock("@/services/admin-lock", () => ({
  canSeeHiddenUsers: vi.fn(async () => false),
  isAdminLocked: vi.fn(async () => false),
}));
// Realtime: record what would be published, never reach Ably.
vi.mock("@/features/chat/services/chat-realtime", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/features/chat/services/chat-realtime")
  >()),
  publishChatEvent: vi.fn(async (channel: string, name: string) => {
    state.events.push(`${channel}|${name}`);
  }),
  publishMessageUpdate: vi.fn(async (conversationId: number) => {
    state.events.push(`coach:${conversationId}|update`);
  }),
}));
vi.mock("@/features/social/services/dm-notify", () => ({
  publishDmEvent: vi.fn(async (kind: string, conversationId: number) => {
    state.events.push(`dm:${conversationId}|${kind}`);
  }),
  scheduleDmPush: vi.fn(),
}));
vi.mock("@/services/auth-guard", () => ({
  requireAdmin: vi.fn(async () => {
    const actor = state.actor as Actor;

    if (actor.kind !== "admin") {
      throw new Error("requireAdmin: no admin session");
    }
    return { id: actor.id, role: actor.role, username: `pt${actor.id}` };
  }),
  requireUser: vi.fn(async () => {
    const actor = state.actor as Actor;

    if (actor.kind !== "user") {
      throw new Error("requireUser: no user session");
    }
    return {
      id: actor.id,
      chatEnabled: actor.chatEnabled,
      termsVersion: actor.termsVersion,
      name: "x",
    };
  }),
}));

const userActions = await import("@/features/chat-pins/services/pin-actions");
const adminActions =
  await import("@/features/chat-pins/services/pin-admin-actions");
const chatMutations = await import("@/features/chat/services/chat-mutations");
const groupMutations =
  await import("@/features/chat-groups/services/group-mutations");
const groupAccess =
  await import("@/features/chat-groups/services/group-access");
const groupQueries =
  await import("@/features/chat-groups/services/group-queries");
const dmMutations = await import("@/features/social/services/dm-mutations");
const dmQueries = await import("@/features/social/services/dm-queries");
const coachPins = await import("@/features/chat/services/chat-pins");

let db: TestDb;
let superId: number;
let ptId: number;
let anId: number;
let binhId: number;
let seq = 0;

const asAdmin = (id: number, role: "super_admin" | "pt") => {
  state.actor = { kind: "admin", id, role } satisfies Actor;
};
const asUser = (
  id: number,
  { chatEnabled = true }: { chatEnabled?: boolean | null } = {},
) => {
  state.actor = {
    kind: "user",
    id,
    chatEnabled,
    termsVersion: TERMS_VERSION,
  } satisfies Actor;
};

const pinsOf = async (scope: "coach" | "group" | "dm", threadId: number) =>
  db
    .select()
    .from(chatPins)
    .where(and(eq(chatPins.scope, scope), eq(chatPins.threadId, threadId)));

const coachMessage = async (
  conversationId: number,
  sender: { role: "user" } | { role: "admin"; adminId: number },
  body: string,
  extra: Partial<typeof chatMessages.$inferInsert> = {},
) => {
  seq += 1;
  const [row] = await db
    .insert(chatMessages)
    .values({
      conversationId,
      senderRole: sender.role,
      senderAdminId: sender.role === "admin" ? sender.adminId : null,
      body,
      clientId: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
      createdAt: new Date(Date.UTC(2026, 10, 10, 0, 0, seq)),
      ...extra,
    })
    .returning({ id: chatMessages.id });

  return row.id;
};

const dmMessage = async (
  conversationId: number,
  senderId: number,
  body: string,
  extra: Partial<typeof dmMessages.$inferInsert> = {},
) => {
  seq += 1;
  const [row] = await db
    .insert(dmMessages)
    .values({
      conversationId,
      senderId,
      body,
      clientId: `00000000-0000-4000-9000-${String(seq).padStart(12, "0")}`,
      createdAt: new Date(Date.UTC(2026, 10, 10, 0, 0, seq)),
      ...extra,
    })
    .returning({ id: dmMessages.id });

  return row.id;
};

beforeEach(async () => {
  vi.clearAllMocks();
  state.events = [];
  db = await createTestDb();
  state.db = db;
  seq = 0;
  superId = await seedAdmin(db, "Boss", "super_admin");
  ptId = await seedAdmin(db, "Coach", "pt");
  anId = await seedUser(db, "An", { ptAdminId: ptId });
  binhId = await seedUser(db, "Binh", { ptAdminId: ptId });
  await db
    .update(users)
    .set({ termsVersion: TERMS_VERSION })
    .where(eq(users.id, anId));
  await db
    .update(users)
    .set({ termsVersion: TERMS_VERSION })
    .where(eq(users.id, binhId));
});

describe("coach chat", () => {
  let conversationId: number;
  let anMessage: number;
  let ptMessage: number;

  beforeEach(async () => {
    const [conversation] = await db
      .insert(chatConversations)
      .values({ userId: anId })
      .returning({ id: chatConversations.id });

    conversationId = conversation.id;
    anMessage = await coachMessage(conversationId, { role: "user" }, "Em chào");
    ptMessage = await coachMessage(
      conversationId,
      { role: "admin", adminId: ptId },
      "Chào An",
    );
  });

  it("lets the trainee pin any message and returns the list with names", async () => {
    asUser(anId);
    const result = await userActions.pinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: ptMessage,
    });

    expect(result).toMatchObject({
      status: "success",
      pins: [
        {
          messageId: ptMessage,
          pinnedByKey: "user",
          pinnedByName: "An",
          senderKey: `admin:${ptId}`,
          senderName: "Coach",
          kind: "text",
          text: "Chào An",
        },
      ],
    });
    expect(await pinsOf("coach", conversationId)).toHaveLength(1);
  });

  it("lets any admin pin and unpin, and the trainee sees it", async () => {
    asAdmin(ptId, "pt");
    await adminActions.adminPinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });
    asUser(anId);
    const listed = await userActions.listPinsAction({
      scope: "coach",
      threadId: conversationId,
    });

    expect(listed).toMatchObject({
      status: "success",
      pins: [{ messageId: anMessage, pinnedByKey: `admin:${ptId}` }],
    });
    asAdmin(superId, "super_admin");
    const removed = await adminActions.adminUnpinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });

    expect(removed).toEqual({ status: "success", pins: [] });
  });

  it("moves the change cursor and publishes an update on pin and unpin", async () => {
    asUser(anId);
    await userActions.pinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });
    const [afterPin] = await db
      .select({ at: chatConversations.lastChangeAt })
      .from(chatConversations)
      .where(eq(chatConversations.id, conversationId));

    expect(afterPin.at).not.toBeNull();
    expect(state.events).toEqual([`coach:${conversationId}|update`]);
    await userActions.unpinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });
    const [afterUnpin] = await db
      .select({ at: chatConversations.lastChangeAt })
      .from(chatConversations)
      .where(eq(chatConversations.id, conversationId));

    expect(afterUnpin.at!.getTime()).toBeGreaterThan(afterPin.at!.getTime());
    expect(state.events).toHaveLength(2);
  });

  it("is idempotent: pinning twice changes nothing and publishes once", async () => {
    asUser(anId);
    const input = {
      scope: "coach" as const,
      threadId: conversationId,
      messageId: anMessage,
    };

    await userActions.pinMessageAction(input);
    const again = await userActions.pinMessageAction(input);

    expect(again).toMatchObject({ status: "success" });
    expect(await pinsOf("coach", conversationId)).toHaveLength(1);
    expect(state.events).toHaveLength(1);
  });

  it("does not publish when unpinning a message that is not pinned", async () => {
    asUser(anId);
    const result = await userActions.unpinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });

    expect(result).toEqual({ status: "success", pins: [] });
    expect(state.events).toEqual([]);
  });

  it("rejects an unsent message and one of another conversation", async () => {
    const [other] = await db
      .insert(chatConversations)
      .values({ userId: binhId })
      .returning({ id: chatConversations.id });
    const foreign = await coachMessage(other.id, { role: "user" }, "của Binh");
    const unsent = await coachMessage(conversationId, { role: "user" }, "x", {
      deletedAt: new Date(),
    });

    asUser(anId);
    expect(
      await userActions.pinMessageAction({
        scope: "coach",
        threadId: conversationId,
        messageId: unsent,
      }),
    ).toMatchObject({
      status: "error",
      message: expect.stringMatching(/thu hồi/),
    });
    expect(
      await userActions.pinMessageAction({
        scope: "coach",
        threadId: conversationId,
        messageId: foreign,
      }),
    ).toMatchObject({ status: "error" });
    expect(await db.select().from(chatPins)).toHaveLength(0);
  });

  it("answers 'not found' for another trainee's conversation", async () => {
    asUser(binhId);
    const result = await userActions.pinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });

    expect(result).toMatchObject({ status: "error" });
    expect(await db.select().from(chatPins)).toHaveLength(0);
  });

  it("keeps the pins readable but not changeable while chat is locked", async () => {
    await db
      .update(users)
      .set({ chatEnabled: false })
      .where(eq(users.id, anId));
    asUser(anId, { chatEnabled: false });
    const result = await userActions.pinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });
    const listed = await userActions.listPinsAction({
      scope: "coach",
      threadId: conversationId,
    });

    expect(result).toMatchObject({ status: "error" });
    expect(listed).toMatchObject({ status: "success" });
  });

  it("rejects bad input before touching anything", async () => {
    asUser(anId);
    for (const bad of [
      null,
      { scope: "coach", threadId: "1", messageId: 2 },
      { scope: "nope", threadId: 1, messageId: 2 },
    ]) {
      expect(await userActions.pinMessageAction(bad)).toMatchObject({
        status: "error",
      });
    }
  });

  it("holds MAX_PINS: the 11th needs confirmation, then replaces the oldest", async () => {
    asUser(anId);
    const ids: number[] = [];

    for (let i = 0; i < MAX_PINS + 1; i += 1) {
      ids.push(await coachMessage(conversationId, { role: "user" }, `m${i}`));
    }
    for (const messageId of ids.slice(0, MAX_PINS)) {
      await userActions.pinMessageAction({
        scope: "coach",
        threadId: conversationId,
        messageId,
      });
    }
    const eleventh = {
      scope: "coach" as const,
      threadId: conversationId,
      messageId: ids[MAX_PINS],
    };
    const blocked = await userActions.pinMessageAction(eleventh);

    expect(blocked.status).toBe("needs-confirm");
    expect(await pinsOf("coach", conversationId)).toHaveLength(MAX_PINS);
    const eventsBefore = state.events.length;
    const replaced = await userActions.pinMessageAction({
      ...eleventh,
      replaceOldest: true,
    });

    expect(replaced.status).toBe("success");
    const rows = await pinsOf("coach", conversationId);

    expect(rows).toHaveLength(MAX_PINS);
    expect(rows.some((row) => row.messageId === ids[0])).toBe(false);
    expect(rows.some((row) => row.messageId === ids[MAX_PINS])).toBe(true);
    // The newest is first in the answer.
    expect(
      (replaced as { pins: { messageId: number }[] }).pins[0].messageId,
    ).toBe(ids[MAX_PINS]);
    expect(state.events.length).toBe(eventsBefore + 1);
  });

  describe("stale rows do not count toward the max", () => {
    const staleRow = async (pinnedAt: Date) => {
      const messageId = await coachMessage(
        conversationId,
        { role: "user" },
        "stale",
      );

      await db
        .update(chatMessages)
        .set({ hiddenByAdminId: ptId })
        .where(eq(chatMessages.id, messageId));
      await db.insert(chatPins).values({
        scope: "coach",
        threadId: conversationId,
        messageId,
        pinnedByKey: "user",
        pinnedAt,
      });
      return messageId;
    };

    it("9 live pins + 1 stale row: the next pin succeeds without confirm", async () => {
      asUser(anId);
      const ids: number[] = [];

      for (let i = 0; i < MAX_PINS; i += 1) {
        ids.push(await coachMessage(conversationId, { role: "user" }, `m${i}`));
      }
      await staleRow(new Date(Date.now() - 1_000_000));
      for (const messageId of ids.slice(0, MAX_PINS - 1)) {
        await userActions.pinMessageAction({
          scope: "coach",
          threadId: conversationId,
          messageId,
        });
      }
      const result = await userActions.pinMessageAction({
        scope: "coach",
        threadId: conversationId,
        messageId: ids[MAX_PINS - 1],
      });

      expect(result.status).toBe("success");
      expect(await pinsOf("coach", conversationId)).toHaveLength(MAX_PINS);
    });

    it("replaceOldest removes the oldest live pin, not a stale one", async () => {
      asUser(anId);
      const ids: number[] = [];

      for (let i = 0; i < MAX_PINS + 1; i += 1) {
        ids.push(await coachMessage(conversationId, { role: "user" }, `m${i}`));
      }
      // The stale row is older than every live pin.
      await staleRow(new Date(Date.now() - 1_000_000));
      for (const messageId of ids.slice(0, MAX_PINS)) {
        await userActions.pinMessageAction({
          scope: "coach",
          threadId: conversationId,
          messageId,
        });
      }
      const result = await userActions.pinMessageAction({
        scope: "coach",
        threadId: conversationId,
        messageId: ids[MAX_PINS],
        replaceOldest: true,
      });

      expect(result.status).toBe("success");
      const rows = await pinsOf("coach", conversationId);

      expect(rows).toHaveLength(MAX_PINS);
      expect(rows.some((row) => row.messageId === ids[0])).toBe(false);
      expect(rows.some((row) => row.messageId === ids[1])).toBe(true);
      expect(rows.some((row) => row.messageId === ids[MAX_PINS])).toBe(true);
    });
  });

  it("drops the pin when the message is unsent, and the list skips gone messages", async () => {
    asUser(anId);
    await userActions.pinMessageAction({
      scope: "coach",
      threadId: conversationId,
      messageId: anMessage,
    });
    await chatMutations.unsendChatMessage(
      { role: "user", userId: anId, name: "An" },
      { id: conversationId, userId: anId },
      { messageId: anMessage },
    );

    expect(await pinsOf("coach", conversationId)).toHaveLength(0);

    // A stale row (message hidden some other way) is not listed either.
    await db.insert(chatPins).values({
      scope: "coach",
      threadId: conversationId,
      messageId: ptMessage,
      pinnedByKey: "user",
      pinnedAt: new Date(),
    });
    await db
      .update(chatMessages)
      .set({ hiddenByAdminId: ptId })
      .where(eq(chatMessages.id, ptMessage));
    expect(
      await coachPins.loadCoachPins({ id: conversationId, userId: anId }),
    ).toEqual([]);
  });

  it("describes a sticker and a photo without text", async () => {
    const sticker = await coachMessage(conversationId, { role: "user" }, "", {
      stickerRef: "pack:x",
      stickerUrl: "/s.png",
    });
    const photo = await coachMessage(conversationId, { role: "user" }, "", {
      photoId: 1,
    });

    asUser(anId);
    for (const messageId of [sticker, photo]) {
      await userActions.pinMessageAction({
        scope: "coach",
        threadId: conversationId,
        messageId,
      });
    }
    const listed = await userActions.listPinsAction({
      scope: "coach",
      threadId: conversationId,
    });

    expect(listed).toMatchObject({
      pins: [
        { messageId: photo, kind: "photo", text: "" },
        { messageId: sticker, kind: "sticker", text: "" },
      ],
    });
  });
});

describe("group chat", () => {
  let groupId: number;
  let ptMessage: number;
  let anMessage: number;

  beforeEach(async () => {
    groupId = await seedGroup(db, {
      createdByKey: `admin:${ptId}`,
      members: [`admin:${ptId}`, `user:${anId}`, `user:${binhId}`],
    });
    ptMessage = await seedMessage(db, groupId, `admin:${ptId}`, "Lịch mới");
    anMessage = await seedMessage(db, groupId, `user:${anId}`, "Dạ ok");
  });

  const systemEvents = async () =>
    (
      await db
        .select()
        .from(chatGroupMessages)
        .where(
          and(
            eq(chatGroupMessages.groupId, groupId),
            eq(chatGroupMessages.kind, "system"),
          ),
        )
    ).map((row) => JSON.parse(row.systemEvent!));

  it("lets a PT pin, writes the system line and bumps the cursor", async () => {
    asAdmin(ptId, "pt");
    const result = await adminActions.adminPinMessageAction({
      scope: "group",
      threadId: groupId,
      messageId: anMessage,
    });

    expect(result).toMatchObject({
      status: "success",
      pins: [
        {
          messageId: anMessage,
          pinnedByKey: `admin:${ptId}`,
          pinnedByName: "Coach",
          senderKey: `user:${anId}`,
          senderName: "An",
        },
      ],
    });
    expect(await systemEvents()).toEqual([
      { type: "pin", actorKey: `admin:${ptId}`, messageId: anMessage },
    ]);
    const group = await groupAccess.findGroupById(groupId);

    expect(group?.lastChangeAt).not.toBeNull();
    expect(state.events.some((event) => event.endsWith("|message"))).toBe(true);
  });

  it("writes no second line when the message is already pinned, nor on unpin", async () => {
    asAdmin(ptId, "pt");
    const input = {
      scope: "group" as const,
      threadId: groupId,
      messageId: anMessage,
    };

    await adminActions.adminPinMessageAction(input);
    await adminActions.adminPinMessageAction(input);
    await adminActions.adminUnpinMessageAction(input);

    expect(await systemEvents()).toHaveLength(1);
    expect(await pinsOf("group", groupId)).toHaveLength(0);
  });

  it("lets a super admin who is not a member pin", async () => {
    asAdmin(superId, "super_admin");
    const result = await adminActions.adminPinMessageAction({
      scope: "group",
      threadId: groupId,
      messageId: ptMessage,
    });

    expect(result).toMatchObject({ status: "success" });
  });

  it("keeps trainees to reading: no pin, no unpin, but the list works", async () => {
    asAdmin(ptId, "pt");
    await adminActions.adminPinMessageAction({
      scope: "group",
      threadId: groupId,
      messageId: ptMessage,
    });
    asUser(anId);
    const pin = await userActions.pinMessageAction({
      scope: "group",
      threadId: groupId,
      messageId: anMessage,
    });
    const unpin = await userActions.unpinMessageAction({
      scope: "group",
      threadId: groupId,
      messageId: ptMessage,
    });
    const listed = await userActions.listPinsAction({
      scope: "group",
      threadId: groupId,
    });

    expect(pin).toMatchObject({
      status: "error",
      message: expect.stringMatching(/quản lý/),
    });
    expect(unpin).toMatchObject({ status: "error" });
    expect(listed).toMatchObject({
      status: "success",
      pins: [{ messageId: ptMessage }],
    });
    expect(await pinsOf("group", groupId)).toHaveLength(1);
  });

  it("answers 'not found' to a non-member and to a PT outside the group", async () => {
    const outsider = await seedUser(db, "Chi");
    const otherPt = await seedAdmin(db, "Other", "pt");

    asUser(outsider);
    expect(
      await userActions.listPinsAction({ scope: "group", threadId: groupId }),
    ).toMatchObject({ status: "error" });
    asAdmin(otherPt, "pt");
    expect(
      await adminActions.adminPinMessageAction({
        scope: "group",
        threadId: groupId,
        messageId: anMessage,
      }),
    ).toMatchObject({ status: "error" });
  });

  it("refuses a system line, an unsent and a hidden message", async () => {
    const line = await seedMessage(db, groupId, null, "");
    const unsent = await seedMessage(db, groupId, `user:${anId}`, "x", {
      deletedAt: new Date(),
    });
    const hidden = await seedMessage(db, groupId, `user:${anId}`, "y", {
      hiddenAt: new Date(),
      hiddenByKey: `admin:${ptId}`,
    });

    asAdmin(ptId, "pt");
    for (const messageId of [line, unsent, hidden]) {
      expect(
        await adminActions.adminPinMessageAction({
          scope: "group",
          threadId: groupId,
          messageId,
        }),
      ).toMatchObject({ status: "error" });
    }
    expect(await pinsOf("group", groupId)).toHaveLength(0);
  });

  it("is blocked in a dissolved group", async () => {
    const dissolved = await seedGroup(db, {
      createdByKey: `admin:${ptId}`,
      members: [`admin:${ptId}`],
      dissolved: true,
    });
    const message = await seedMessage(db, dissolved, `admin:${ptId}`, "hi");

    asAdmin(ptId, "pt");
    expect(
      await adminActions.adminPinMessageAction({
        scope: "group",
        threadId: dissolved,
        messageId: message,
      }),
    ).toMatchObject({ status: "error" });
  });

  it("drops the pin on unsend and on hide, and the payload carries the pins", async () => {
    asAdmin(ptId, "pt");
    for (const messageId of [ptMessage, anMessage]) {
      await adminActions.adminPinMessageAction({
        scope: "group",
        threadId: groupId,
        messageId,
      });
    }
    const context = await groupAccess.loadGroupActor(
      groupId,
      groupAccess.sessionOfAdmin({ id: ptId, role: "pt" }),
    );

    await groupMutations.unsendGroupMessage(context!, null, {
      groupId,
      messageId: ptMessage,
    });
    await groupMutations.setGroupMessageHidden(anMessage, `admin:${ptId}`);

    expect(await pinsOf("group", groupId)).toHaveLength(0);
    const payload = await groupQueries.loadGroupThread(
      context!.group,
      context!.actor,
      {},
      undefined,
    );

    expect(payload.pins).toEqual([]);
  });

  it("names pinned messages with the reader's alias", async () => {
    asAdmin(ptId, "pt");
    await adminActions.adminPinMessageAction({
      scope: "group",
      threadId: groupId,
      messageId: anMessage,
    });
    const context = await groupAccess.loadGroupActor(
      groupId,
      groupAccess.sessionOfUser({ id: binhId }),
    );
    const payload = await groupQueries.loadGroupThread(
      context!.group,
      context!.actor,
      {},
      undefined,
    );

    expect(payload.pins).toMatchObject([
      { messageId: anMessage, senderName: "An", pinnedByName: "Coach" },
    ]);
  });
});

describe("friend chat", () => {
  let conversationId: number;
  let anMessage: number;
  let binhMessage: number;

  beforeEach(async () => {
    const [conversation] = await db
      .insert(dmConversations)
      .values({
        userLow: Math.min(anId, binhId),
        userHigh: Math.max(anId, binhId),
        createdAt: new Date(),
      })
      .returning({ id: dmConversations.id });

    conversationId = conversation.id;
    anMessage = await dmMessage(conversationId, anId, "Mai tập gì?");
    binhMessage = await dmMessage(conversationId, binhId, "Chân nhé");
  });

  it("lets either member pin; the other sees it in the thread poll", async () => {
    asUser(anId);
    const result = await userActions.pinMessageAction({
      scope: "dm",
      threadId: conversationId,
      messageId: binhMessage,
    });

    expect(result).toMatchObject({
      status: "success",
      pins: [
        {
          messageId: binhMessage,
          pinnedByKey: `user:${anId}`,
          pinnedByName: "An",
          senderKey: `user:${binhId}`,
          senderName: "Binh",
        },
      ],
    });
    expect(state.events).toEqual([`dm:${conversationId}|UPDATE`]);
    const page = await dmQueries.listDmThread(conversationId, {
      otherId: binhId,
      viewer: { kind: "user", id: binhId },
    });

    expect(page.pins.map((pin) => pin.messageId)).toEqual([binhMessage]);
    asUser(binhId);
    expect(
      await userActions.unpinMessageAction({
        scope: "dm",
        threadId: conversationId,
        messageId: binhMessage,
      }),
    ).toEqual({ status: "success", pins: [] });
  });

  it("denies a non-member, an admin and a missing conversation", async () => {
    const carol = await seedUser(db, "Carol");

    await db
      .update(users)
      .set({ termsVersion: TERMS_VERSION })
      .where(eq(users.id, carol));
    asUser(carol);
    expect(
      await userActions.pinMessageAction({
        scope: "dm",
        threadId: conversationId,
        messageId: anMessage,
      }),
    ).toMatchObject({ status: "error" });
    asAdmin(superId, "super_admin");
    expect(
      await adminActions.adminPinMessageAction({
        scope: "dm",
        threadId: conversationId,
        messageId: anMessage,
      }),
    ).toMatchObject({ status: "error" });
    asUser(anId);
    expect(
      await userActions.pinMessageAction({
        scope: "dm",
        threadId: 9999,
        messageId: anMessage,
      }),
    ).toMatchObject({ status: "error" });
    expect(await db.select().from(chatPins)).toHaveLength(0);
  });

  it("drops the pin when the message is unsent", async () => {
    asUser(anId);
    await userActions.pinMessageAction({
      scope: "dm",
      threadId: conversationId,
      messageId: anMessage,
    });
    await dmMutations.unsendDmMessage(conversationId, anMessage, anId);

    expect(await pinsOf("dm", conversationId)).toHaveLength(0);
  });

  it("removes the pins with the conversation when the account is deleted", async () => {
    asUser(anId);
    await userActions.pinMessageAction({
      scope: "dm",
      threadId: conversationId,
      messageId: anMessage,
    });
    await dmMutations.deleteDmDataOfUser(db, anId);

    expect(await pinsOf("dm", conversationId)).toHaveLength(0);
  });
});
