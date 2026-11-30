import { ROUTES } from "@/constants/routes";

export const HOME_TILE_KEYS = [
  "addMember",
  "foods",
  "pts",
  "reports",
  "notes",
  "trainingStats",
  "exercises",
  "social",
  "messages",
] as const;

export type HomeTileKey = (typeof HOME_TILE_KEYS)[number];

export type HomeTileRole = "super" | "pt";

export const HOME_TILE_LAYOUT_MAX = 20;

interface HomeTileDefinition {
  key: HomeTileKey;
  // Key under dashboard.homeTiles, e.g. "tiles.foods". addMember has none:
  // it reuses members.addMember.trigger.
  labelKey?: `tiles.${Exclude<HomeTileKey, "addMember">}`;
  roles: readonly HomeTileRole[];
  // Link tiles only; addMember opens a sheet instead.
  href?: string;
}

// Today's tiles in their default order. Icons live in the client component
// (keyed by `key`) so no component crosses the server/client boundary.
export const ADMIN_HOME_TILES: readonly HomeTileDefinition[] = [
  // A super admin adds accounts on the "PT & học viên" page.
  { key: "addMember", roles: ["pt"] },
  {
    key: "foods",
    labelKey: "tiles.foods",
    roles: ["super"],
    href: ROUTES.ADMIN_FOODS,
  },
  {
    key: "pts",
    labelKey: "tiles.pts",
    roles: ["super"],
    href: ROUTES.ADMIN_PTS,
  },
  {
    key: "reports",
    labelKey: "tiles.reports",
    roles: ["super"],
    href: ROUTES.ADMIN_REPORTS,
  },
  {
    key: "notes",
    labelKey: "tiles.notes",
    roles: ["super", "pt"],
    href: ROUTES.ADMIN_NOTES,
  },
  {
    key: "trainingStats",
    labelKey: "tiles.trainingStats",
    roles: ["super", "pt"],
    href: ROUTES.ADMIN_NOTES_STATS,
  },
  {
    key: "exercises",
    labelKey: "tiles.exercises",
    roles: ["super", "pt"],
    href: ROUTES.ADMIN_EXERCISES,
  },
  {
    key: "social",
    labelKey: "tiles.social",
    roles: ["super", "pt"],
    href: ROUTES.ADMIN_SOCIAL,
  },
  {
    key: "messages",
    labelKey: "tiles.messages",
    roles: ["super", "pt"],
    href: ROUTES.ADMIN_MESSAGES,
  },
];

// The tile keys a role may see, in default order.
export const getAllowedTileKeys = (role: HomeTileRole): HomeTileKey[] =>
  ADMIN_HOME_TILES.filter((tile) => tile.roles.includes(role)).map(
    (tile) => tile.key,
  );
