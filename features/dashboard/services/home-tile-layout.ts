import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { admins } from "@/db/schema";
import {
  getAllowedTileKeys,
  type HomeTileRole,
} from "@/features/dashboard/constants/home-tiles";
import {
  type HomeTileLayout,
  resolveTileLayout,
} from "@/features/dashboard/utils/home-tiles";
import { type AdminRole, isSuperAdmin } from "@/services/admin-scope";

export const homeTileRoleOf = (admin: { role: AdminRole }): HomeTileRole =>
  isSuperAdmin(admin) ? "super" : "pt";

// The admin's saved home layout, resolved against the tiles their role has.
export const loadHomeTileLayout = async (admin: {
  id: number;
  role: AdminRole;
}): Promise<HomeTileLayout> => {
  const [row] = await db
    .select({ homeTiles: admins.homeTiles })
    .from(admins)
    .where(eq(admins.id, admin.id))
    .limit(1);

  return resolveTileLayout(
    getAllowedTileKeys(homeTileRoleOf(admin)),
    row?.homeTiles ?? null,
  );
};
