import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDb, type TestDb } from "@/db/__tests__/create-test-db";
import {
  admins,
  adminTrainingNoteItems,
  adminTrainingNotes,
  exerciseLibrary,
} from "@/db/schema";
import type { TrainingNoteInput } from "@/features/training-notes/utils/note-schema";

const state = vi.hoisted(() => ({ db: null as unknown, adminId: 1 }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn(async () => "vi") }));
vi.mock("@/services/logger", () => ({ logServerError: vi.fn() }));
vi.mock("@/db", () => ({
  db: new Proxy(
    {},
    { get: (_target, property) => Reflect.get(state.db as object, property) },
  ),
}));
vi.mock("@/services/auth-guard", () => ({
  requireAdmin: vi.fn(async () => ({ id: state.adminId, role: "pt" })),
}));

const { deleteTrainingNoteAction, saveTrainingNoteAction } =
  await import("@/features/training-notes/services/training-note-actions");
const { getExerciseProgress, listExerciseProgress, listTrainingNotes } =
  await import("@/features/training-notes/services/training-note-queries");

const TODAY = "2026-11-30";

let db: TestDb;
let alice: number;
let bob: number;

const addAdmin = async (name: string) => {
  const [row] = await db
    .insert(admins)
    .values({
      username: name,
      usernameKey: name,
      passwordHash: "x",
      role: "pt",
    })
    .returning({ id: admins.id });

  return row.id;
};

const bench = (
  date: string,
  kg: number,
  reps: number,
  exerciseRef?: string,
): TrainingNoteInput => ({
  date,
  title: null,
  note: null,
  items: [
    {
      exerciseName: "Bench Press",
      exerciseRef,
      sets: [
        { unit: "reps", reps, durationSec: null, weightKg: kg, note: null },
      ],
    },
  ],
});

beforeEach(async () => {
  db = await createTestDb();
  state.db = db;
  alice = await addAdmin("alice");
  bob = await addAdmin("bob");
  state.adminId = alice;
  vi.mocked(revalidatePath).mockClear();
});

describe("live update", () => {
  it("save and delete revalidate the stats pages with the layout scope", async () => {
    const created = await saveTrainingNoteAction(bench("2026-11-20", 50, 8));

    if (created.status !== "success") {
      throw new Error("create failed");
    }
    expect(revalidatePath).toHaveBeenCalledWith("/admin/notes");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/notes/stats", "layout");
    vi.mocked(revalidatePath).mockClear();

    await deleteTrainingNoteAction(created.id);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/notes/stats", "layout");
  });
});

describe("listExerciseProgress", () => {
  it("computes the caller's progress from saved notes", async () => {
    await saveTrainingNoteAction(bench("2026-11-01", 50, 8));
    await saveTrainingNoteAction(bench("2026-11-15", 60, 5));

    const [result] = await listExerciseProgress(alice, "all", TODAY);

    expect(result).toMatchObject({
      key: "bench press",
      name: "Bench Press",
      kind: "weighted",
      sessionsInRange: 2,
      spark: [50, 60],
      trend: { metric: "kg", current: 60, delta: 10 },
    });
    expect(result.sessions.map((s) => s.pr)).toEqual([null, "kg"]);
  });

  it("never includes another admin's notes", async () => {
    state.adminId = bob;
    await saveTrainingNoteAction(bench("2026-11-01", 100, 3));
    await saveTrainingNoteAction(bench("2026-11-10", 110, 3));
    state.adminId = alice;
    await saveTrainingNoteAction(bench("2026-11-05", 50, 8));

    const [result] = await listExerciseProgress(alice, "all", TODAY);

    expect(result.records.sessions).toBe(1);
    expect(result.records.heaviest?.kg).toBe(50);
    expect(
      await listExerciseProgress(await addAdmin("carol"), "all", TODAY),
    ).toEqual([]);
  });

  it("leaves out future-dated notes", async () => {
    await saveTrainingNoteAction(bench("2026-11-20", 50, 8));
    await saveTrainingNoteAction(bench("2026-12-20", 90, 3));

    const [result] = await listExerciseProgress(alice, "all", TODAY);

    expect(result.records.heaviest?.kg).toBe(50);
    expect(result.lastDate).toBe("2026-11-20");
  });

  it("reads legacy item rows without set rows", async () => {
    const [created] = await db
      .insert(adminTrainingNotes)
      .values({ adminId: alice, date: "2026-11-01", title: null, note: null })
      .returning({ id: adminTrainingNotes.id });

    await db.insert(adminTrainingNoteItems).values({
      noteId: created.id,
      position: 0,
      exerciseName: "Deadlift",
      sets: 3,
      reps: 5,
      weightKg: 100,
    });
    const [result] = await listExerciseProgress(alice, "all", TODAY);

    expect(result.sessions[0]).toMatchObject({ kg: 100, reps: 5, e1rm: 116.5 });
    expect(result.sessions[0].sets).toHaveLength(3);
  });

  it("keeps the library ref and saved name after the exercise is deleted", async () => {
    const [custom] = await db
      .insert(exerciseLibrary)
      .values({
        adminId: alice,
        name: "Kéo xà",
        primaryMuscles: '["lats"]',
        secondaryMuscles: "[]",
      })
      .returning({ id: exerciseLibrary.id });
    const ref = `c:${custom.id}`;

    await saveTrainingNoteAction(bench("2026-11-01", 50, 8, ref));
    await saveTrainingNoteAction(bench("2026-11-08", 55, 8, ref));
    const [linked] = await listExerciseProgress(alice, "all", TODAY);

    expect(linked.muscles).toEqual(["lats"]);
    await db.delete(exerciseLibrary).where(eq(exerciseLibrary.id, custom.id));
    const [orphan] = await listExerciseProgress(alice, "all", TODAY);

    expect(orphan).toMatchObject({
      key: ref,
      name: "Bench Press",
      source: "custom",
      muscles: [],
      sessionsInRange: 2,
    });
  });
});

describe("getExerciseProgress", () => {
  it("finds an exercise by key and returns null for an unknown or foreign one", async () => {
    await saveTrainingNoteAction(bench("2026-11-01", 50, 8));
    state.adminId = bob;
    await saveTrainingNoteAction({
      ...bench("2026-11-01", 20, 8),
      items: [
        { ...bench("2026-11-01", 20, 8).items[0], exerciseName: "Secret Move" },
      ],
    });
    state.adminId = alice;

    expect(
      (await getExerciseProgress(alice, "all", "bench press", TODAY))?.name,
    ).toBe("Bench Press");
    expect(await getExerciseProgress(alice, "all", "nope", TODAY)).toBeNull();
    expect(
      await getExerciseProgress(alice, "all", "secret move", TODAY),
    ).toBeNull();
  });

  it("reaches an exercise whose library row was deleted by its saved ref, never by a same-name free-text group", async () => {
    const [custom] = await db
      .insert(exerciseLibrary)
      .values({
        adminId: alice,
        name: "Kéo xà",
        primaryMuscles: "[]",
        secondaryMuscles: "[]",
      })
      .returning({ id: exerciseLibrary.id });
    const ref = `c:${custom.id}`;

    await saveTrainingNoteAction(bench("2026-11-01", 50, 8, ref));
    await saveTrainingNoteAction(bench("2026-11-08", 55, 8, ref));
    await saveTrainingNoteAction(bench("2026-11-09", 20, 8));
    await db.delete(exerciseLibrary).where(eq(exerciseLibrary.id, custom.id));

    const notes = await listTrainingNotes(alice, { today: TODAY });
    const orphanItem = notes
      .flatMap((entry) => entry.items)
      .find((entry) => entry.savedRef === ref);

    // The notes list reads the ref as no link but still hands over the saved one.
    expect(orphanItem).toMatchObject({ exerciseRef: null, savedRef: ref });
    const byRef = await getExerciseProgress(alice, "all", ref, TODAY);
    const byName = await getExerciseProgress(
      alice,
      "all",
      "bench press",
      TODAY,
    );

    expect(byRef?.records.sessions).toBe(2);
    expect(byRef?.records.heaviest?.kg).toBe(55);
    expect(byName?.records.sessions).toBe(1);
    expect(byName?.records.heaviest?.kg).toBe(20);
  });
});
