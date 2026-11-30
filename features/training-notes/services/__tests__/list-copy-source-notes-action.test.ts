import { beforeEach, describe, expect, it, vi } from "vitest";

import { TRAINING_NOTE_MESSAGES } from "@/features/training-notes/constants/messages";
import type { TrainingNote } from "@/features/training-notes/types/training-note";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  listTrainingNotes: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/services/logger", () => ({
  logServerError: vi.fn(() => ({ code: "UNKNOWN", detail: "" })),
}));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn(async () => "vi") }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/services/auth-guard", () => ({
  requireAdmin: mocks.requireAdmin,
}));
vi.mock("@/features/training-notes/services/training-note-queries", () => ({
  listTrainingNotes: mocks.listTrainingNotes,
}));

const { listCopySourceNotesAction } =
  await import("@/features/training-notes/services/training-note-actions");

const notes: TrainingNote[] = [
  { id: 3, date: "2026-11-20", title: "Leg day", note: null, items: [] },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ id: 42, role: "pt" });
  mocks.listTrainingNotes.mockResolvedValue(notes);
});

describe("listCopySourceNotesAction", () => {
  it("lets the admin guard reject before anything is read", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("not an admin"));

    const result = await listCopySourceNotesAction({ q: "squat" });

    expect(result.status).toBe("error");
    expect(mocks.listTrainingNotes).not.toHaveBeenCalled();
  });

  it("checks the admin before validating the input", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("not an admin"));

    await listCopySourceNotesAction({ q: "x".repeat(500) });

    expect(mocks.requireAdmin).toHaveBeenCalledTimes(1);
    expect(mocks.listTrainingNotes).not.toHaveBeenCalled();
  });

  it("rejects a query longer than 100 characters", async () => {
    const result = await listCopySourceNotesAction({ q: "x".repeat(101) });

    expect(result).toEqual({
      status: "error",
      message: TRAINING_NOTE_MESSAGES.QUERY_INVALID,
    });
    expect(mocks.listTrainingNotes).not.toHaveBeenCalled();
  });

  it("rejects input that is not { q: string }", async () => {
    const result = await listCopySourceNotesAction({
      q: 5,
    } as unknown as { q: string });

    expect(result.status).toBe("error");
    expect(mocks.listTrainingNotes).not.toHaveBeenCalled();
  });

  it("accepts a query of exactly 100 characters", async () => {
    const q = "x".repeat(100);
    const result = await listCopySourceNotesAction({ q });

    expect(result.status).toBe("success");
    expect(mocks.listTrainingNotes).toHaveBeenCalledWith(42, {
      q,
      range: "all",
      locale: "vi",
    });
  });

  it("lists the caller's notes over the whole history and returns them", async () => {
    mocks.requireAdmin.mockResolvedValue({ id: 7, role: "pt" });

    const result = await listCopySourceNotesAction({ q: "" });

    expect(mocks.listTrainingNotes).toHaveBeenCalledTimes(1);
    expect(mocks.listTrainingNotes).toHaveBeenCalledWith(7, {
      q: "",
      range: "all",
      locale: "vi",
    });
    expect(result).toEqual({ status: "success", notes });
  });

  it("turns a failing query into an error result", async () => {
    mocks.listTrainingNotes.mockRejectedValue(new Error("db down"));

    const result = await listCopySourceNotesAction({ q: "squat" });

    expect(result.status).toBe("error");
  });
});

describe("listCopySourceNotesAction exercise notes", () => {
  it("returns the exercise note with each exercise", async () => {
    const withNote: TrainingNote[] = [
      {
        id: 4,
        date: "2026-11-21",
        title: "Push",
        note: null,
        items: [
          {
            id: 9,
            position: 0,
            exerciseName: "Bench press",
            exerciseRef: null,
            muscles: null,
            note: "Giữ lưng thẳng",
            sets: [],
          },
        ],
      },
    ];

    mocks.listTrainingNotes.mockResolvedValue(withNote);
    const result = await listCopySourceNotesAction({ q: "lưng" });

    expect(result).toEqual({ status: "success", notes: withNote });
    expect(mocks.listTrainingNotes).toHaveBeenCalledWith(42, {
      q: "lưng",
      range: "all",
      locale: "vi",
    });
  });
});
