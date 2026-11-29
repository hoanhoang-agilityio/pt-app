# Admin home tiles

Ticket: none (approved in the project thread 2026-11-29). Owner approved the decisions below on 2026-11-29.

## Goal

Admins reorder the "Thao tác" (actions) tiles on the admin home by drag and drop, and show or hide each tile. The layout is saved per admin account in the database, so it follows them to every device. The "Trainees" card under the tiles stays fixed. Out of scope: the monorepo web app (NestJS `GET`/`PUT`/`DELETE /v1/admin/me/home-tiles`, Postgres `jsonb`) and the Expo mobile app. Both are designed in the prototype but not built.

## Decisions

- T1. Saved per account in the database (`admins.home_tiles`), not per browser.
- T2. Edit mode starts from a "Tùy chỉnh" (Customize) button beside the section title. No long-press.
- T3. Hidden tiles sit in a "Đã ẩn (n)" (Hidden) tray under the grid. Tapping a chip shows the tile again, at the end of the grid.
- T4. A tile added in a later release is appended to the end of the grid and is visible.
- T5. The Trainees card is not draggable and cannot be hidden.
- T6. At least one tile stays visible. When only one is left, its hide control is disabled and a toast says so.

Flow (from the prototype, built as described): Done saves and shows "Đã lưu bố cục"; Cancel drops the draft; a failed save rolls the screen back and stays in edit mode with the draft; "Khôi phục mặc định" (Restore defaults) asks for confirmation before it clears the saved layout.

## Rules (`features/dashboard/utils/home-tiles.ts`)

| Constant or rule       | Value                   | Meaning                                                                       |
| ---------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| `HOME_TILE_LAYOUT_MAX` | 20                      | most entries allowed in `order` and in `hidden`                               |
| Stored value           | JSON `{order, hidden}`  | `order` holds every tile of the role; `hidden` is a subset of `order`         |
| `null` in the column   | default layout          | the default is the registry order for the role (`ADMIN_HOME_TILES`)           |
| Default, super admin   | 7 tiles                 | foods, pts, reports, notes, exercises, social, messages                       |
| Default, PT            | 5 tiles                 | addMember, notes, exercises, social, messages                                 |
| Touch to drag          | 150 ms hold, 5 px slack | keeps vertical scroll working; a fast swipe still scrolls the page            |
| Mouse to drag          | 4 px                    | a click without movement stays a click                                        |
| Keyboard               | arrow keys              | dnd-kit `sortableKeyboardCoordinates`; moves are announced for screen readers |
| Grid                   | 3 columns               | `grid-cols-3`, as before                                                      |

- Read (`resolveTileLayout`): `null`, bad JSON or a wrong shape gives the default. Keys that are unknown or not allowed for the role are dropped. Repeated keys keep the first. Tiles missing from the saved order are appended and visible. Hidden keys that are not in the order are ignored. A layout that hides everything gives the default.
- Save (`HomeTileLayoutSchema` plus the action): keys come from the enum, no duplicates, `hidden` is a subset of `order`, at least one tile visible, at most 20 entries. The schema checks shape only. The action then requires `order` to hold exactly the tiles of the admin's role, so a PT cannot save `reports` and a super admin cannot save `addMember`. A bad layout returns an error and writes nothing.
- Reset writes `NULL` to the admin's own row.

## Schema (additive)

- `admins.home_tiles`: `text`, nullable, no default, no backfill. Generated SQL: `ALTER TABLE admins ADD COLUMN home_tiles text`. Old rows read as the default.

## Components

- `SortableTileGrid` (shared, generic over item type): dnd-kit with `rectSortingStrategy`, sensors for mouse, touch and keyboard. It receives `isEditing` and passes the state to each cell.
- `HiddenItemsTray` (shared): the "Đã ẩn (n)" chips; hidden when n is 0.
- `EditModeBar` (shared): Cancel, title and Done.
- `useTileLayout` (`features/dashboard/hooks/use-tile-layout.ts`): the draft, `start`, `cancel`, `done`, `reorder`, `hide`, `show`, `reset` and `canHide`.
- `AdminActionTiles` (`features/dashboard/components/AdminActionTiles`): the section. While editing, tiles are not links, so a drag never opens a page. Number badges (open reports, unread messages) stay visible in edit mode and move to the bottom corner so the hide control keeps the top corner.

## Test matrix

| Rule                                                   | Test                                                                                                                         |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| R: null, bad JSON and wrong shapes give the default    | `features/dashboard/utils/__tests__/home-tiles.test.ts` ("returns the default layout for null, bad JSON and wrong shapes")   |
| R: a valid saved layout, from JSON or an object        | same file ("keeps a valid saved order and hidden list, from JSON or an object")                                              |
| R: unknown and not-allowed keys dropped                | same file ("drops unknown keys and keys the role is not allowed")                                                            |
| R: repeated keys keep the first                        | same file ("dedupes repeated keys keeping the first")                                                                        |
| R: missing tiles appended and visible (T4)             | same file ("appends tiles missing from the saved order, visible")                                                            |
| R: hidden keys outside the order ignored               | same file ("ignores hidden keys that are not in the order")                                                                  |
| R: all hidden gives the default (T6)                   | same file ("falls back to the default when every tile is hidden")                                                            |
| R: only unknown keys visible gives the default         | same file ("falls back to the default when only unknown keys were visible")                                                  |
| R: input list not mutated                              | same file ("does not mutate the allowed list")                                                                               |
| S: valid layout accepted                               | same file, `HomeTileLayoutSchema` ("accepts a valid layout")                                                                 |
| S: unknown keys rejected                               | same file ("rejects unknown keys")                                                                                           |
| S: duplicates in order or hidden rejected              | same file ("rejects duplicates in order and in hidden")                                                                      |
| S: hidden key not in order rejected                    | same file ("rejects hidden keys that are not in order")                                                                      |
| S: no visible tile rejected (T6)                       | same file ("rejects a layout with no visible tile")                                                                          |
| S: more than 20 entries rejected                       | same file ("rejects more than 20 entries")                                                                                   |
| S: non-array input rejected                            | same file ("rejects non-array input")                                                                                        |
| A: save stores JSON for the signed-in admin only       | `features/dashboard/services/__tests__/home-tile-actions.test.ts` ("stores the layout as JSON for the signed-in admin only") |
| A: malformed layout rejected, nothing written          | same file ("rejects a malformed layout and writes nothing")                                                                  |
| A: PT cannot save a super-admin tile                   | same file ("rejects keys not allowed for a PT")                                                                              |
| A: partial order rejected                              | same file ("rejects a partial order")                                                                                        |
| A: PT order with an extra tile rejected                | same file ("rejects an order with an extra not-allowed key")                                                                 |
| A: super admin cannot save `addMember`                 | same file ("rejects addMember for a super admin")                                                                            |
| A: reset clears only the signed-in admin's row         | same file, `resetHomeTileLayoutAction` ("clears the saved layout of the signed-in admin only")                               |
| A: load gives the default when nothing is saved        | same file, `loadHomeTileLayout` ("returns the default layout when nothing is saved")                                         |
| A: load applies a saved layout and appends newer tiles | same file ("applies a saved layout and appends tiles added since")                                                           |
| UI strings in vi, en and zh                            | messages test (`dashboard.homeTiles.*`)                                                                                      |

Not covered by tests: drag feel with touch and mouse, keyboard moves, the hold delay, the tray chips, the toasts, the spring-back on a failed save, and the layout on the real page. Use `browser-proof` before release: desktop drag, a touch-emulated drag and a vertical scroll, the keyboard, hide and show, reload, and a PT account.

## Open questions

- Hiding "Báo cáo" (Reports) also hides its open-report count, because that count shows only on the tile. This was not in the 2026-11-29 decisions. The prototype asked the owner to confirm it. Confirm before release.
