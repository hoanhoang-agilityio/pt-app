# Plan: Admin home tiles

Ticket: none (approved in the project thread 2026-11-29). Approved by Hoan on 2026-11-29 (prototype https://claude.ai/artifact/AdsgVnwwZ2ppaERotW9MpY).

## Source

- Intent: none (built from the spec directly)
- Spec: `docs/specs/admin-home-tiles.md`
- KAN key: none

## Files that change

- `db/schema.ts`: `admins.homeTiles` (nullable text, no default, no FK).
- `features/dashboard/constants/home-tiles.ts` (new): `HOME_TILE_KEYS`, `ADMIN_HOME_TILES` registry with roles and links, `HOME_TILE_LAYOUT_MAX`, `getAllowedTileKeys`.
- `features/dashboard/utils/home-tiles.ts` (new): `HomeTileLayoutSchema` and the pure `resolveTileLayout`.
- `features/dashboard/services/home-tile-layout.ts` (new, server-only): `homeTileRoleOf`, `loadHomeTileLayout`.
- `features/dashboard/services/home-tile-actions.ts` (new, server actions): `saveHomeTileLayoutAction`, `resetHomeTileLayoutAction`.
- `features/dashboard/hooks/use-tile-layout.ts` (new): draft, save with rollback, cancel, reorder, hide, show, reset, `canHide`.
- `features/dashboard/components/AdminActionTiles/index.tsx` (new): the section, Customize button, tile links and badges, tray, reset confirmation.
- `components/SortableTileGrid/index.tsx`, `components/HiddenItemsTray/index.tsx`, `components/EditModeBar/index.tsx` (new, shared, no app knowledge).
- `app/admin/(protected)/(home)/page.tsx`: loads the layout in the existing `Promise.all`, renders `AdminActionTiles` in place of the hard-coded tiles; `loading.tsx` updated.
- `messages/{vi,en,zh}/dashboard.json`: `dashboard.homeTiles.*` (tile labels, customize strings, toasts).
- `messages/{vi,en,zh}/adminPages.json`: updated with the page change.

## Order of work

1. Pure rules and their tests (`utils/home-tiles.ts`, `utils/__tests__/home-tiles.test.ts`). No UI, runs alone.
2. Registry (`constants/home-tiles.ts`) and the additive column (`db/schema.ts`).
3. Server side: `loadHomeTileLayout`, the save and reset actions, and their tests (`home-tile-actions.test.ts`). Every action calls `requireAdmin()` first and writes only the signed-in admin's row.
4. Client: `use-tile-layout`, the shared `SortableTileGrid`, `HiddenItemsTray` and `EditModeBar`, then `AdminActionTiles`.
5. Wire into the admin home page and its loading state.
6. i18n strings in vi, en, zh.
7. Review fixes (commit `6b836f0`), built as the feature commit `fb07dac`.

## Risks

- Schema: additive nullable column, no default and no backfill, so `drizzle-kit push` on Vercel is safe. Old rows read as the default.
- Stale data: a saved key that was removed or belongs to the other role is dropped when read. No data migration is needed.
- Authorization: the action refuses keys outside the admin's role, so a PT cannot write a super-admin tile into their own layout.
- Touch: the 150 ms hold keeps vertical scroll working. Not yet checked on a real phone.
- Two devices: the last save wins. The layout is small, so no version lock.
- Failed save: the screen goes back to the saved layout and stays in edit mode with the draft, so no change is lost silently.
- Hiding Reports removes its open-report count from the home screen (see open questions in the spec).

## Proof

- Unit tests: `features/dashboard/utils/__tests__/home-tiles.test.ts` (16 cases: `resolveTileLayout` and `HomeTileLayoutSchema`) and `features/dashboard/services/__tests__/home-tile-actions.test.ts` (9 cases: save, reset, load).
- Messages test covers `dashboard.homeTiles.*` in vi, en and zh.
- Commands: `pnpm verify` before the PR (paste the tail of its output).
- For UI changes: `browser-proof` on the admin home. Check desktop drag, a touch-emulated drag and a vertical scroll, keyboard moves, hide and show, reload to confirm the saved order, and a PT account.

## Deviations

Built code differs from the prototype in these places. The built code is the reference; the prototype is stale on these points.

- Storage: the prototype's first Design paragraph says the layout is saved per browser. The owner's decision T1 (per account, in the database) is what is built.
- Names: the prototype used `constants/admin-home-tiles.ts`, `utils/tile-layout.ts` and `tile-layout.test.ts`. The built files are `constants/home-tiles.ts`, `utils/home-tiles.ts` and `home-tiles.test.ts`. `resolveTileLayout` keeps its name.
- Touch tolerance: the prototype says 8 px; the built `TouchSensor` uses 5 px (delay 150 ms unchanged).
- Add-member tile: the prototype gave it an `action` field. The built registry gives `addMember` no link and no label key of its own (it reuses `members.addMember.trigger`).
- Server action result: the prototype's save returns the resolved layout. The built action returns `{ status }` (`ActionResult`), and the client keeps its own draft.
- i18n keys: the prototype used `adminPages.home.customize.*`. The built keys are `dashboard.homeTiles.customize.*` and `dashboard.homeTiles.tiles.*`.
- Not built: the NestJS endpoints (`GET`/`PUT`/`DELETE /v1/admin/me/home-tiles`), the `jsonb` column in the monorepo and the Expo app. These stay in the prototype only.
