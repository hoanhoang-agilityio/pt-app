import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDb, type TestDb } from "@/db/__tests__/create-test-db";
import { admins, exerciseLibrary } from "@/db/schema";
import { EXERCISE_MESSAGES as MESSAGES } from "@/features/exercise-library/constants/messages";
import { CATALOG } from "@/features/exercise-library/services/exercise-catalog";

const state = vi.hoisted(() => ({
  db: null as unknown,
  adminId: 1,
  isAdmin: true,
  locale: "vi",
}));

vi.mock("server-only", () => ({}));
// A vi/zh translation for one built-in, so the test does not depend on the
// generated catalog-instructions.json being complete.
vi.mock(
  "@/features/exercise-library/constants/catalog-instructions.json",
  async () => {
    const { default: catalog } =
      await import("@/features/exercise-library/constants/catalog.json");
    const squat = (
      catalog as unknown as { id: string; instructions: string[] }[]
    ).find((entry) => entry.id === "Barbell_Squat");
    const steps = (lang: string) =>
      (squat?.instructions ?? []).map((_, i) => `${lang} bước ${i + 1}`);

    return { default: { Barbell_Squat: { vi: steps("vi"), zh: steps("zh") } } };
  },
);
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next-intl/server", () => ({
  getLocale: vi.fn(async () => state.locale),
}));
vi.mock("@/services/logger", () => ({
  logServerError: vi.fn(() => ({ code: "UNKNOWN", detail: "test" })),
}));
vi.mock("@/db", () => ({
  db: new Proxy(
    {},
    { get: (_target, property) => Reflect.get(state.db as object, property) },
  ),
}));
vi.mock("@/services/auth-guard", () => ({
  requireAdmin: vi.fn(async () => {
    if (!state.isAdmin) {
      throw new Error("NEXT_REDIRECT");
    }
    return { id: state.adminId, role: "pt" };
  }),
}));

const {
  createExercise,
  deleteExercise,
  getExercise,
  searchExercises,
  updateExercise,
} = await import("@/features/exercise-library/services/exercise-actions");

// A 1x1 lossless WebP, the smallest valid photo.
const WEBP_1X1 =
  "data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";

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

const create = async (name: string, extra = {}) => {
  const result = await createExercise({
    name,
    primary: ["lats"],
    secondary: ["biceps"],
    ...extra,
  });

  if (result.status !== "success" || !("ref" in result)) {
    throw new Error("create failed");
  }
  return Number(result.ref.slice(2));
};

beforeEach(async () => {
  db = await createTestDb();
  state.db = db;
  state.isAdmin = true;
  state.locale = "vi";
  alice = await addAdmin("alice");
  bob = await addAdmin("bob");
  state.adminId = alice;
});

describe("every action requires an admin", () => {
  it("rejects a caller without an admin session before touching data", async () => {
    state.isAdmin = false;

    expect((await createExercise({ name: "A" })).status).toBe("error");
    expect((await searchExercises({ q: "" })).status).toBe("error");
    expect((await getExercise("b:Squat")).status).toBe("error");
    expect((await updateExercise(1, { name: "A" })).status).toBe("error");
    expect((await deleteExercise(1)).status).toBe("error");
    expect(await db.select().from(exerciseLibrary)).toEqual([]);
  });
});

describe("createExercise", () => {
  it("stores a custom exercise for the caller with its muscles", async () => {
    const id = await create("  Kéo xà rộng  ", { equipment: "Xà đơn" });
    const [row] = await db.select().from(exerciseLibrary);

    expect(row).toMatchObject({
      id,
      adminId: alice,
      name: "Kéo xà rộng",
      primaryMuscles: '["lats"]',
      secondaryMuscles: '["biceps"]',
      equipment: "Xà đơn",
      instructions: null,
      photoData: null,
    });
  });

  it("rejects a bad name and an unknown muscle with the specific message", async () => {
    expect(await createExercise({ name: " " })).toMatchObject({
      status: "error",
      message: MESSAGES.NAME_REQUIRED,
    });
    expect(
      await createExercise({
        name: "A",
        primary: ["wings"] as unknown as ["lats"],
      }),
    ).toMatchObject({ status: "error", message: MESSAGES.MUSCLE_INVALID });
    expect(await db.select().from(exerciseLibrary)).toEqual([]);
  });

  it("stores a valid photo with its type and size read from the bytes", async () => {
    const id = await create("Có ảnh", { photo: WEBP_1X1 });
    const [row] = await db
      .select()
      .from(exerciseLibrary)
      .where(eq(exerciseLibrary.id, id));

    expect(row).toMatchObject({
      photoMime: "image/webp",
      photoWidth: 1,
      photoHeight: 1,
    });
    expect(row.photoSize).toBe(row.photoData?.length);
  });

  it("refuses a photo whose bytes are not the declared image", async () => {
    const fake = `data:image/webp;base64,${Buffer.from("hello world").toString("base64")}`;

    expect(await createExercise({ name: "A", photo: fake })).toMatchObject({
      status: "error",
      message: MESSAGES.PHOTO_INVALID,
    });
    expect(await db.select().from(exerciseLibrary)).toEqual([]);
  });
});

describe("updateExercise", () => {
  it("updates the caller's exercise and keeps the photo when it is not sent", async () => {
    const id = await create("Cũ", { photo: WEBP_1X1 });

    const result = await updateExercise(id, {
      name: "Mới",
      primary: ["chest"],
    });

    expect(result.status).toBe("success");
    const [row] = await db.select().from(exerciseLibrary);

    // Created in vi, edited in vi: `name` follows the edit.
    expect(row).toMatchObject({
      name: "Mới",
      nameVi: "Mới",
      primaryMuscles: '["chest"]',
      secondaryMuscles: "[]",
      photoMime: "image/webp",
    });
  });

  it("removes the photo when it is null", async () => {
    const id = await create("A", { photo: WEBP_1X1 });

    await updateExercise(id, { name: "A", photo: null });
    const [row] = await db.select().from(exerciseLibrary);

    expect(row).toMatchObject({
      photoMime: null,
      photoData: null,
      photoSize: null,
    });
  });

  it("answers not found for another admin's exercise and leaves it unchanged", async () => {
    const id = await create("Của Alice");

    state.adminId = bob;
    expect(await updateExercise(id, { name: "Của Bob" })).toMatchObject({
      status: "error",
      message: MESSAGES.NOT_FOUND,
    });
    const [row] = await db.select().from(exerciseLibrary);

    expect(row.name).toBe("Của Alice");
  });

  it("answers not found for a missing or invalid id", async () => {
    for (const id of [999, 0, -1, 1.5]) {
      expect(await updateExercise(id, { name: "A" })).toMatchObject({
        status: "error",
        message: MESSAGES.NOT_FOUND,
      });
    }
  });
});

describe("deleteExercise", () => {
  it("deletes only the caller's exercise", async () => {
    const id = await create("Của Alice");

    state.adminId = bob;
    expect(await deleteExercise(id)).toMatchObject({
      status: "error",
      message: MESSAGES.NOT_FOUND,
    });
    expect(await db.select().from(exerciseLibrary)).toHaveLength(1);

    state.adminId = alice;
    expect(await deleteExercise(id)).toEqual({ status: "success" });
    expect(await db.select().from(exerciseLibrary)).toEqual([]);
    // Gone: a second delete is "not found", not a crash.
    expect(await deleteExercise(id)).toMatchObject({
      status: "error",
      message: MESSAGES.NOT_FOUND,
    });
  });
});

describe("getExercise", () => {
  it("returns a built-in with its steps", async () => {
    state.locale = "en";
    const result = await getExercise("b:3_4_Sit-Up");

    expect(result).toMatchObject({
      status: "success",
      exercise: {
        ref: "b:3_4_Sit-Up",
        name: "3/4 Sit-Up",
        primary: ["abdominals"],
        isCustom: false,
        customId: null,
        level: "beginner",
      },
    });
    expect(
      result.status === "success" && result.exercise.instructions,
    ).toHaveLength(5);
  });

  it("returns a custom exercise split into steps, only to its owner", async () => {
    const id = await create("Kéo xà", { instructions: "Bước 1\n\n Bước 2 " });

    expect(await getExercise(`c:${id}`)).toMatchObject({
      status: "success",
      exercise: {
        name: "Kéo xà",
        isCustom: true,
        customId: id,
        instructions: ["Bước 1", "Bước 2"],
      },
    });
    state.adminId = bob;
    expect(await getExercise(`c:${id}`)).toMatchObject({
      status: "error",
      message: MESSAGES.NOT_FOUND,
    });
  });

  it("answers not found for unknown or malformed refs", async () => {
    for (const ref of ["b:nope", "c:999", "c:abc", "", "x:1"]) {
      expect(await getExercise(ref)).toMatchObject({
        status: "error",
        message: MESSAGES.NOT_FOUND,
      });
    }
  });
});

describe("searchExercises", () => {
  it("lists the caller's custom exercises first, then built-ins", async () => {
    await create("Squat riêng");
    const result = await searchExercises({ q: "squat", limit: 5 });

    expect(result.status).toBe("success");
    const rows = result.status === "success" ? result.rows : [];

    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ name: "Squat riêng", isCustom: true });
    expect(rows.slice(1).every((row) => !row.isCustom)).toBe(true);
    expect(rows.slice(1).every((row) => row.ref.startsWith("b:"))).toBe(true);
  });

  it("never shows another admin's custom exercises", async () => {
    await create("Bài bí mật");
    state.adminId = bob;
    const result = await searchExercises({ q: "bí mật" });

    expect(result).toEqual({ status: "success", rows: [] });
  });

  it("filters by muscle and source", async () => {
    await create("Kéo xà", { primary: ["lats"] });
    const mine = await searchExercises({ q: "", source: "mine" });
    const neck = await searchExercises({
      q: "",
      filters: { muscles: ["neck"] },
      source: "builtin",
      limit: 100,
    });

    expect(mine).toMatchObject({
      status: "success",
      rows: [{ name: "Kéo xà", primary: ["lats"], secondary: ["biceps"] }],
    });
    expect(neck.status === "success" && neck.rows.length).toBeGreaterThan(0);
    expect(
      neck.status === "success" &&
        neck.rows.every(
          (row) =>
            row.primary.includes("neck") || row.secondary.includes("neck"),
        ),
    ).toBe(true);
  });

  it("filters custom exercises by equipment text and drops them for a level", async () => {
    await create("Kéo cáp riêng", { equipment: "Body only" });
    await create("Kéo lạ riêng", { equipment: "Dây thừng" });
    await create("Kéo tạ riêng", { equipment: "Tạ đơn" });
    const byEquipment = await searchExercises({
      q: "riêng",
      filters: { equipment: ["body_only"] },
    });
    const byLevel = await searchExercises({
      q: "riêng",
      filters: { levels: ["beginner"] },
    });

    const byVietnamese = await searchExercises({
      q: "riêng",
      filters: { equipment: ["dumbbell"] },
    });

    expect(byEquipment).toMatchObject({
      status: "success",
      rows: [{ name: "Kéo cáp riêng", isCustom: true }],
    });
    expect(byVietnamese).toMatchObject({
      status: "success",
      rows: [{ name: "Kéo tạ riêng", isCustom: true }],
    });
    expect(byLevel).toEqual({ status: "success", rows: [] });
  });

  it("ANDs groups over the built-in catalog", async () => {
    const result = await searchExercises({
      q: "",
      source: "builtin",
      limit: 100,
      filters: {
        muscles: ["neck", "traps"],
        equipment: ["barbell"],
        levels: ["beginner"],
        categories: ["strength"],
      },
    });
    const everything = await searchExercises({
      q: "",
      source: "builtin",
      limit: 100,
      filters: { muscles: ["neck", "traps"] },
    });

    expect(result.status).toBe("success");
    expect(everything.status).toBe("success");
    if (result.status === "success" && everything.status === "success") {
      // 7 built-in barbell strength exercises for beginners work the neck
      // or the traps; the muscle filter alone finds far more.
      expect(result.rows).toHaveLength(7);
      expect(everything.rows.length).toBeGreaterThan(50);
      const entries = result.rows.map((row) =>
        CATALOG.find((entry) => `b:${entry.id}` === row.ref),
      );

      expect(
        entries.every(
          (entry) =>
            entry?.level === "beginner" && entry.category === "strength",
        ),
      ).toBe(true);
      expect(
        result.rows.every(
          (row) =>
            row.equipment === "barbell" &&
            [...row.primary, ...row.secondary].some(
              (key) => key === "neck" || key === "traps",
            ),
        ),
      ).toBe(true);
    }
  });

  it("rejects an unknown filter key", async () => {
    const result = await searchExercises({
      q: "",
      filters: { equipment: ["rope"] as unknown as ["cable"] },
    });

    expect(result).toEqual({
      status: "error",
      message: "Dữ liệu không hợp lệ",
    });
  });

  it("gives built-ins an image URL and a custom photo a versioned URL", async () => {
    const id = await create("Có ảnh", { photo: WEBP_1X1 });
    const mine = await searchExercises({ q: "có ảnh", limit: 1 });
    const builtin = await searchExercises({ q: "3/4 sit-up", limit: 1 });

    expect(mine).toMatchObject({
      rows: [
        {
          imageUrl: expect.stringMatching(
            new RegExp(`^/api/exercises/${id}/photo\\?v=\\d+$`),
          ),
        },
      ],
    });
    expect(builtin).toMatchObject({
      rows: [
        {
          imageUrl:
            "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/3_4_Sit-Up/0.jpg",
        },
      ],
    });
  });

  it("rejects an out-of-range limit", async () => {
    expect(await searchExercises({ q: "", limit: 1000 })).toMatchObject({
      status: "error",
      message: MESSAGES.INVALID_INPUT,
    });
  });
});

describe("names follow the app language", () => {
  const nameOf = async (q: string) => {
    const result = await searchExercises({ q, limit: 100 });

    return result.status === "success"
      ? result.rows.map((row) => row.name)
      : [];
  };

  it("shows a built-in in the current language and finds it in any", async () => {
    state.locale = "vi";
    expect((await nameOf("barbell squat"))[0]).toBe("Gánh tạ đòn");
    expect((await nameOf("ganh ta don"))[0]).toBe("Gánh tạ đòn");
    expect((await nameOf("深蹲")).includes("杠铃深蹲")).toBe(false);
    state.locale = "zh";
    expect((await nameOf("deep barbell squat")).length).toBe(0);
    expect(await nameOf("ganh ta don")).toContain("杠铃深蹲");
    state.locale = "en";
    expect(await nameOf("ganh ta don")).toContain("Barbell Squat");
    expect(await getExercise("b:Barbell_Squat")).toMatchObject({
      exercise: { name: "Barbell Squat" },
    });
  });

  it("shows built-in steps in the current language, English by default", async () => {
    const english =
      CATALOG.find((entry) => entry.id === "Barbell_Squat")?.instructions ?? [];
    const stepsOf = async () => {
      const result = await getExercise("b:Barbell_Squat");

      return result.status === "success" ? result.exercise.instructions : [];
    };

    expect(english.length).toBeGreaterThan(0);
    state.locale = "vi";
    expect(await stepsOf()).toEqual(english.map((_, i) => `vi bước ${i + 1}`));
    state.locale = "zh";
    expect(await stepsOf()).toEqual(english.map((_, i) => `zh bước ${i + 1}`));
    state.locale = "en";
    expect(await stepsOf()).toEqual(english);
  });

  it("saves the one name field for the current language", async () => {
    state.locale = "en";
    const id = await create("Cable row");

    expect((await db.select().from(exerciseLibrary))[0]).toMatchObject({
      name: "Cable row",
      nameEn: "Cable row",
      nameVi: null,
      nameZh: null,
    });
    state.locale = "vi";
    expect(await getExercise(`c:${id}`)).toMatchObject({
      exercise: { name: "Cable row" },
    });
    await updateExercise(id, { name: "Kéo cáp" });
    const [row] = await db.select().from(exerciseLibrary);

    expect(row).toMatchObject({
      name: "Kéo cáp",
      nameEn: "Cable row",
      nameVi: "Kéo cáp",
    });
    expect(await getExercise(`c:${id}`)).toMatchObject({
      exercise: { name: "Kéo cáp" },
    });
    state.locale = "en";
    expect(await nameOf("keo cap")).toContain("Cable row");
  });

  describe("an edit keeps the other languages current", () => {
    const view = async (id: number, locale: string) => {
      state.locale = locale;
      const result = await getExercise(`c:${id}`);

      return result.status === "success" ? result.exercise.name : null;
    };
    const edit = async (id: number, locale: string, name: string) => {
      state.locale = locale;
      await updateExercise(id, { name });
    };

    it("created in en then edited in en shows the edit in vi", async () => {
      state.locale = "en";
      const id = await create("C");

      await edit(id, "en", "D");
      expect(await view(id, "vi")).toBe("D");
    });

    it("a legacy row edited in en keeps its name in vi", async () => {
      const id = await create("A");

      await db
        .update(exerciseLibrary)
        .set({ nameVi: null, nameEn: null, nameZh: null });
      await edit(id, "en", "X");
      expect(await view(id, "vi")).toBe("A");
      expect(await view(id, "en")).toBe("X");
    });

    it("a legacy row edited in vi updates name and nameVi", async () => {
      const id = await create("A");

      await db
        .update(exerciseLibrary)
        .set({ nameVi: null, nameEn: null, nameZh: null });
      await edit(id, "vi", "B");
      expect((await db.select().from(exerciseLibrary))[0]).toMatchObject({
        name: "B",
        nameVi: "B",
      });
      expect(await view(id, "en")).toBe("B");
    });

    it("a legacy row edited in en then vi shows the vi edit in zh", async () => {
      const id = await create("A");

      await db
        .update(exerciseLibrary)
        .set({ nameVi: null, nameEn: null, nameZh: null });
      await edit(id, "en", "X");
      await edit(id, "vi", "B");
      expect((await db.select().from(exerciseLibrary))[0].name).toBe("B");
      expect(await view(id, "zh")).toBe("B");
    });

    it("a muscle-only edit does not freeze the name into that language", async () => {
      const id = await create("Gánh tạ");

      state.locale = "zh";
      await updateExercise(id, { name: "Gánh tạ", primary: ["chest"] });
      expect((await db.select().from(exerciseLibrary))[0].nameZh).toBeNull();
      await edit(id, "vi", "Gánh tạ đòn");
      expect(await view(id, "zh")).toBe("Gánh tạ đòn");
    });

    it("created in vi then edited in vi shows the edit in en", async () => {
      const id = await create("A");

      await edit(id, "vi", "B");
      expect(await view(id, "en")).toBe("B");
    });
  });
});
