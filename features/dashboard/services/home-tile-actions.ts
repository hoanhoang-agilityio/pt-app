"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { ROUTES } from "@/constants/routes";
import { db } from "@/db";
import { admins } from "@/db/schema";
import { getAllowedTileKeys } from "@/features/dashboard/constants/home-tiles";
import { homeTileRoleOf } from "@/features/dashboard/services/home-tile-layout";
import { HomeTileLayoutSchema } from "@/features/dashboard/utils/home-tiles";
import { withResultErrorHandling } from "@/services/action-errors";
import { requireAdmin } from "@/services/auth-guard";
import type { ActionResult } from "@/types/error";

export const saveHomeTileLayoutAction = withResultErrorHandling(
  "saveHomeTileLayout",
  async (input: unknown): Promise<ActionResult> => {
    const admin = await requireAdmin();
    const parsed = HomeTileLayoutSchema.safeParse(input);

    if (!parsed.success) {
      return {
        status: "error",
        message: "Bố cục thao tác không hợp lệ",
      };
    }
    const allowed = getAllowedTileKeys(homeTileRoleOf(admin));

    const { order } = parsed.data;

    if (
      order.length !== allowed.length ||
      !allowed.every((key) => order.includes(key))
    ) {
      return {
        status: "error",
        message: "Bố cục thao tác không hợp lệ",
      };
    }
    await db
      .update(admins)
      .set({ homeTiles: JSON.stringify(parsed.data) })
      .where(eq(admins.id, admin.id));
    revalidatePath(ROUTES.ADMIN);

    return { status: "success" };
  },
);

// Back to the default layout.
export const resetHomeTileLayoutAction = withResultErrorHandling(
  "resetHomeTileLayout",
  async (): Promise<ActionResult> => {
    const admin = await requireAdmin();

    await db
      .update(admins)
      .set({ homeTiles: null })
      .where(eq(admins.id, admin.id));
    revalidatePath(ROUTES.ADMIN);

    return { status: "success" };
  },
);
