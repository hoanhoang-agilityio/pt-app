import { z } from "zod";

import {
  HOME_TILE_KEYS,
  HOME_TILE_LAYOUT_MAX,
  type HomeTileKey,
} from "@/features/dashboard/constants/home-tiles";

export interface HomeTileLayout {
  // Every tile of the role, hidden ones included.
  order: HomeTileKey[];
  // A subset of `order`.
  hidden: HomeTileKey[];
}

const keySchema = z.enum(HOME_TILE_KEYS);

const hasNoDuplicates = (keys: string[]) => new Set(keys).size === keys.length;

// What a save may write: shape and rules only. Whether the keys fit the
// admin's role is checked by the action.
export const HomeTileLayoutSchema = z
  .object({
    order: z.array(keySchema).max(HOME_TILE_LAYOUT_MAX),
    hidden: z.array(keySchema).max(HOME_TILE_LAYOUT_MAX),
  })
  .refine((layout) => hasNoDuplicates(layout.order), {
    message: "Duplicate tile in order",
    path: ["order"],
  })
  .refine((layout) => hasNoDuplicates(layout.hidden), {
    message: "Duplicate tile in hidden",
    path: ["hidden"],
  })
  .refine((layout) => layout.hidden.every((k) => layout.order.includes(k)), {
    message: "Hidden tile missing from order",
    path: ["hidden"],
  })
  .refine((layout) => layout.order.some((k) => !layout.hidden.includes(k)), {
    message: "At least one tile must stay visible",
    path: ["hidden"],
  });

export type HomeTileLayoutInput = z.infer<typeof HomeTileLayoutSchema>;

const defaultLayout = (allowed: HomeTileKey[]): HomeTileLayout => ({
  order: [...allowed],
  hidden: [],
});

const asKeyList = (value: unknown): HomeTileKey[] | null =>
  Array.isArray(value) ? (value as HomeTileKey[]) : null;

// Turns a stored value (the JSON string, or an already parsed object) into a
// layout that is safe to render: anything unreadable gives the default,
// unknown or not-allowed keys are dropped, tiles added since the layout was
// saved come last and visible, and a layout hiding everything is ignored.
export const resolveTileLayout = (
  allowedKeysInDefaultOrder: HomeTileKey[],
  saved: unknown,
): HomeTileLayout => {
  let value = saved;

  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return defaultLayout(allowedKeysInDefaultOrder);
    }
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return defaultLayout(allowedKeysInDefaultOrder);
  }
  const record = value as Record<string, unknown>;
  const savedOrder = asKeyList(record.order);
  const savedHidden = asKeyList(record.hidden) ?? [];

  if (!savedOrder) {
    return defaultLayout(allowedKeysInDefaultOrder);
  }
  const allowed = new Set<string>(allowedKeysInDefaultOrder);
  const order: HomeTileKey[] = [];

  for (const key of savedOrder) {
    if (allowed.has(key) && !order.includes(key)) {
      order.push(key);
    }
  }
  for (const key of allowedKeysInDefaultOrder) {
    if (!order.includes(key)) {
      order.push(key);
    }
  }
  const hidden = order.filter((key) => savedHidden.includes(key));

  return hidden.length === order.length
    ? defaultLayout(allowedKeysInDefaultOrder)
    : { order, hidden };
};
