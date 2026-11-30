import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDb, type TestDb } from "@/db/__tests__/create-test-db";
import { admins } from "@/db/schema";

const state = vi.hoisted(() => ({
  db: null as unknown,
  adminId: 1,
  role: "super_admin" as "super_admin" | "pt",
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/logger", () => ({ logServerError: vi.fn() }));
vi.mock("@/db", () => ({
  db: new Proxy(
    {},
    { get: (_target, property) => Reflect.get(state.db as object, property) },
  ),
}));
vi.mock("@/services/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({ id: state.adminId, role: state.role })),
}));

const { resetHomeTileLayoutAction, saveHomeTileLayoutAction } =
  await import("@/features/dashboard/services/home-tile-actions");
const { loadHomeTileLayout } =
  await import("@/features/dashboard/services/home-tile-layout");

let db: TestDb;
let alice: number;
let bob: number;

const storedOf = async (id: number) => {
  const [row] = await db
    .select({ homeTiles: admins.homeTiles })
    .from(admins)
    .where(eq(admins.id, id));

  return row.homeTiles;
};

beforeEach(async () => {
  db = await createTestDb();
  state.db = db;
  state.role = "super_admin";
  const rows = await db
    .insert(admins)
    .values([
      { username: "alice", usernameKey: "alice", passwordHash: "x" },
      { username: "bob", usernameKey: "bob", passwordHash: "x" },
    ])
    .returning({ id: admins.id });

  alice = rows[0].id;
  bob = rows[1].id;
  state.adminId = alice;
});

describe("saveHomeTileLayoutAction", () => {
  it("stores the layout as JSON for the signed-in admin only", async () => {
    const layout = {
      order: [
        "messages",
        "notes",
        "foods",
        "pts",
        "reports",
        "trainingStats",
        "exercises",
        "social",
      ],
      hidden: ["foods"],
    };
    const result = await saveHomeTileLayoutAction(layout);

    expect(result).toEqual({ status: "success" });
    expect(JSON.parse((await storedOf(alice)) ?? "null")).toEqual(layout);
    expect(await storedOf(bob)).toBeNull();
  });

  it("rejects a malformed layout and writes nothing", async () => {
    const result = await saveHomeTileLayoutAction({
      order: ["notes"],
      hidden: ["notes"],
    });

    expect(result.status).toBe("error");
    expect(await storedOf(alice)).toBeNull();
  });

  it("rejects keys not allowed for a PT", async () => {
    state.role = "pt";
    const result = await saveHomeTileLayoutAction({
      order: ["notes", "reports"],
      hidden: [],
    });

    expect(result.status).toBe("error");
    expect(await storedOf(alice)).toBeNull();
  });

  it("rejects a partial order", async () => {
    const result = await saveHomeTileLayoutAction({
      order: ["notes", "exercises"],
      hidden: [],
    });

    expect(result.status).toBe("error");
    expect(await storedOf(alice)).toBeNull();
  });

  it("rejects an order with an extra not-allowed key", async () => {
    state.role = "pt";
    const result = await saveHomeTileLayoutAction({
      order: ["addMember", "notes", "exercises", "social", "messages", "foods"],
      hidden: [],
    });

    expect(result.status).toBe("error");
    expect(await storedOf(alice)).toBeNull();
  });

  it("rejects addMember for a super admin", async () => {
    const result = await saveHomeTileLayoutAction({
      order: ["notes", "addMember"],
      hidden: [],
    });

    expect(result.status).toBe("error");
    expect(await storedOf(alice)).toBeNull();
  });
});

describe("resetHomeTileLayoutAction", () => {
  it("clears the saved layout of the signed-in admin only", async () => {
    await db
      .update(admins)
      .set({ homeTiles: '{"order":["notes"],"hidden":[]}' });

    const result = await resetHomeTileLayoutAction();

    expect(result).toEqual({ status: "success" });
    expect(await storedOf(alice)).toBeNull();
    expect(await storedOf(bob)).toBe('{"order":["notes"],"hidden":[]}');
  });
});

describe("loadHomeTileLayout", () => {
  it("returns the default layout when nothing is saved", async () => {
    const layout = await loadHomeTileLayout({ id: alice, role: "super_admin" });

    expect(layout.order).toEqual([
      "foods",
      "pts",
      "reports",
      "notes",
      "trainingStats",
      "exercises",
      "social",
      "messages",
    ]);
    expect(layout.hidden).toEqual([]);
  });

  it("applies a saved layout and appends tiles added since", async () => {
    // A layout saved before newer tiles existed.
    await db
      .update(admins)
      .set({ homeTiles: '{"order":["messages","notes"],"hidden":["notes"]}' })
      .where(eq(admins.id, alice));
    const layout = await loadHomeTileLayout({ id: alice, role: "super_admin" });

    expect(layout.order).toEqual([
      "messages",
      "notes",
      "foods",
      "pts",
      "reports",
      "trainingStats",
      "exercises",
      "social",
    ]);
    expect(layout.hidden).toEqual(["notes"]);
  });
});
