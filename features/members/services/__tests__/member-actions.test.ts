import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDb, type TestDb } from "@/db/__tests__/create-test-db";
import {
  adminHiddenUsers,
  chatColorOverrides,
  chatConversations,
  chatGroupMembers,
  chatGroupMessages,
  chatGroupReactions,
  chatGroups,
  chatMessages,
  chatMutes,
  chatNicknames,
  chatPins,
  chatReads,
  contactAliases,
  pushSubscriptions,
  userRestrictions,
  users,
} from "@/db/schema";

const state = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/services/session", () => ({
  readSession: vi.fn(async () => ({ role: "admin", adminId: 1 })),
}));
vi.mock("@/services/admins", () => ({
  findAdminById: vi.fn(async (id: number) => ({
    id,
    username: "pt",
    role: "super_admin",
    verified: false,
  })),
}));
vi.mock("@/services/users", () => ({ findUserById: vi.fn() }));
vi.mock("@/db", () => ({
  db: new Proxy(
    {},
    { get: (_target, property) => Reflect.get(state.db as object, property) },
  ),
}));

const { deleteMemberAction } =
  await import("@/features/members/services/member-actions");

let db: TestDb;

const seedTrainee = async (name: string) => {
  const [user] = await db
    .insert(users)
    .values({ name, nameKey: name.toLowerCase() })
    .returning({ id: users.id });
  const [conversation] = await db
    .insert(chatConversations)
    .values({ userId: user.id })
    .returning({ id: chatConversations.id });

  await db.insert(chatMessages).values([
    {
      conversationId: conversation.id,
      senderRole: "user",
      body: `${name} hello`,
      clientId: `${name}-1`,
      createdAt: new Date(),
    },
    {
      conversationId: conversation.id,
      senderRole: "admin",
      senderAdminId: 1,
      body: `reply to ${name}`,
      clientId: `${name}-2`,
      createdAt: new Date(),
    },
  ]);
  await db.insert(chatReads).values([
    { conversationId: conversation.id, readerKey: "user" },
    { conversationId: conversation.id, readerKey: "admin:1" },
  ]);
  return { userId: user.id, conversationId: conversation.id };
};

beforeEach(async () => {
  db = await createTestDb();
  state.db = db;
});

describe("deleteMemberAction chat cleanup", () => {
  it("removes the trainee's chat rows and leaves another trainee's intact", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");

    const result = await deleteMemberAction(gone.userId);

    expect(result.status).toBe("success");
    expect(
      await db.select().from(users).where(eq(users.id, gone.userId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(chatConversations)
        .where(eq(chatConversations.userId, gone.userId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.conversationId, gone.conversationId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(chatReads)
        .where(eq(chatReads.conversationId, gone.conversationId)),
    ).toHaveLength(0);

    expect(await db.select().from(chatConversations)).toHaveLength(1);
    expect(await db.select().from(chatMessages)).toHaveLength(2);
    expect(await db.select().from(chatReads)).toHaveLength(2);
    expect(
      (await db.select().from(chatMessages)).map((row) => row.conversationId),
    ).toEqual([kept.conversationId, kept.conversationId]);
  });

  it("removes the trainee's legacy nicknames, private nicknames and colour overrides only", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");

    await db.insert(chatNicknames).values(
      [gone, kept].map((member) => ({
        conversationId: member.conversationId,
        targetKey: "pt",
        nickname: "Coach",
        setByKey: "user",
        updatedAt: new Date(),
      })),
    );
    await db.insert(chatColorOverrides).values(
      [gone, kept].map((member) => ({
        conversationId: member.conversationId,
        adminId: 1,
        color: "green",
      })),
    );
    await db.insert(contactAliases).values(
      [
        // Set by and for the removed member, and an unrelated pair.
        ["user:" + gone.userId, "pt"],
        ["admin:1", "user:" + gone.userId],
        ["admin:1", "user:" + kept.userId],
      ].map(([ownerKey, targetKey]) => ({
        ownerKey,
        targetKey,
        alias: "Coach",
        updatedAt: new Date(),
      })),
    );

    await deleteMemberAction(gone.userId);

    expect(
      (await db.select().from(contactAliases)).map((r) => r.targetKey),
    ).toEqual(["user:" + kept.userId]);
    expect(
      (await db.select().from(chatNicknames)).map((r) => r.conversationId),
    ).toEqual([kept.conversationId]);
    expect(
      (await db.select().from(chatColorOverrides)).map((r) => r.conversationId),
    ).toEqual([kept.conversationId]);
  });

  it("removes the notification mutes set on or by the removed trainee only", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");

    await db.insert(chatMutes).values([
      { ownerKey: "admin:1", targetKey: "user:" + gone.userId },
      { ownerKey: "admin:1", targetKey: "user:" + kept.userId },
      { ownerKey: "user:" + gone.userId, targetKey: "user:" + kept.userId },
    ]);

    await deleteMemberAction(gone.userId);

    expect((await db.select().from(chatMutes)).map((r) => r.targetKey)).toEqual(
      ["user:" + kept.userId],
    );
  });

  it("removes the trainee's hidden-chat rows for every admin, only theirs", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");

    await db.insert(adminHiddenUsers).values([
      { adminId: 1, userId: gone.userId },
      { adminId: 2, userId: gone.userId },
      { adminId: 1, userId: kept.userId },
    ]);

    await deleteMemberAction(gone.userId);

    expect(
      (await db.select().from(adminHiddenUsers)).map((r) => [
        r.adminId,
        r.userId,
      ]),
    ).toEqual([[1, kept.userId]]);
  });

  it("removes the trainee's push subscriptions only", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");
    const sub = (ownerKey: string, n: number) => ({
      ownerKey,
      endpoint: `https://push.example/${n}`,
      p256dh: "p",
      auth: "a",
    });

    await db
      .insert(pushSubscriptions)
      .values([
        sub(`user:${gone.userId}`, 1),
        sub(`user:${gone.userId}`, 2),
        sub(`user:${kept.userId}`, 3),
        sub("admin:1", 4),
      ]);

    await deleteMemberAction(gone.userId);

    expect(
      (await db.select().from(pushSubscriptions)).map((row) => row.endpoint),
    ).toEqual(["https://push.example/3", "https://push.example/4"]);
  });

  it("removes the trainee's restrictions, history included, and only theirs", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");
    const row = (userId: number, reason: string, liftedAt: Date | null) => ({
      userId,
      level: "suspended" as const,
      until: null,
      reason,
      createdByAdminId: 1,
      createdAt: new Date(),
      liftedAt,
    });

    await db
      .insert(userRestrictions)
      .values([
        row(gone.userId, "old, lifted", new Date()),
        row(gone.userId, "active", null),
        row(kept.userId, "other trainee", null),
      ]);

    await deleteMemberAction(gone.userId);

    expect(
      (await db.select().from(userRestrictions)).map((r) => [
        r.userId,
        r.reason,
      ]),
    ).toEqual([[kept.userId, "other trainee"]]);
  });

  it("deletes a trainee who never opened a conversation", async () => {
    const [user] = await db
      .insert(users)
      .values({ name: "Chi", nameKey: "chi" })
      .returning({ id: users.id });

    const result = await deleteMemberAction(user.id);

    expect(result.status).toBe("success");
    expect(await db.select().from(users)).toHaveLength(0);
  });
});

describe("deleteMemberAction pin cleanup", () => {
  it("removes the trainee's coach pins and keeps another trainee's", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");
    const pin = (member: { conversationId: number }, messageId: number) => ({
      scope: "coach" as const,
      threadId: member.conversationId,
      messageId,
      pinnedByKey: "user",
      pinnedAt: new Date(),
    });
    // A group pin that happens to share the thread id must stay.
    await db
      .insert(chatPins)
      .values([
        pin(gone, 1),
        pin(kept, 3),
        { ...pin(gone, 5), scope: "group" as const },
      ]);

    await deleteMemberAction(gone.userId);

    const rows = await db.select().from(chatPins);

    expect(rows.map((row) => [row.scope, row.threadId]).sort()).toEqual([
      ["coach", kept.conversationId],
      ["group", gone.conversationId],
    ]);
  });
});

describe("deleteMemberAction group chat cleanup", () => {
  it("removes the trainee's group rows and keeps the group's messages", async () => {
    const gone = await seedTrainee("An");
    const kept = await seedTrainee("Binh");
    const [group] = await db
      .insert(chatGroups)
      .values({ name: "Lớp", createdByKey: "admin:1", createdAt: new Date() })
      .returning({ id: chatGroups.id });

    await db.insert(chatGroupMembers).values(
      [gone, kept].map((member) => ({
        groupId: group.id,
        memberKey: `user:${member.userId}`,
        addedByKey: "admin:1",
        joinedAt: new Date(),
      })),
    );
    const [message] = await db
      .insert(chatGroupMessages)
      .values({
        groupId: group.id,
        kind: "message",
        senderKey: `user:${gone.userId}`,
        body: "tin của An",
        clientId: "c1",
        createdAt: new Date(),
      })
      .returning({ id: chatGroupMessages.id });

    await db.insert(chatGroupReactions).values(
      [gone, kept].map((member) => ({
        messageId: message.id,
        reactorKey: `user:${member.userId}`,
        emoji: "💪",
        createdAt: new Date(),
      })),
    );

    await deleteMemberAction(gone.userId);

    expect(
      (await db.select().from(chatGroupMembers)).map((row) => row.memberKey),
    ).toEqual([`user:${kept.userId}`]);
    expect(
      (await db.select().from(chatGroupReactions)).map((row) => row.reactorKey),
    ).toEqual([`user:${kept.userId}`]);
    expect(
      (await db.select().from(chatGroupMessages)).map((row) => row.body),
    ).toEqual(["tin của An"]);
  });
});
