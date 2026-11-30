# Exercise names follow the app language

Owner rule (Hoan, strict): "whatever language the app is in, everything shows in that language; no mixing, including when adding an exercise." Exercise names (built-in and custom) are shown in the app language (vi, en, zh) and never as a mix: no English subline, no extra inputs for other languages. No Jira ticket yet; add the KAN key here when one exists.

## Decisions

1. D1, static JSON by id: the 876 built-in names are translated in `features/exercise-library/constants/catalog-translations.json`, shaped `{"<catalogId>": {"vi": "...", "zh": "..."}}`. `catalog.json` stays English and is untouched. `services/exercise-catalog.ts` (server only) merges both: `names: {en, vi, zh}` (vi/zh fall back to en when missing) and `nameKeys` (deduped `toNameKey` of each name). A test requires every id to have non-empty vi and zh, no extra ids and no parentheses.
2. D2, one name field saved per current locale: the custom-exercise form keeps ONE name field. Create writes `name` and `name_<locale>`. Update writes `name_<locale>` when that column is already set or the submitted name differs from the shown one (a muscle-only edit does not freeze it), and also `name` when the old `name_<locale>` equalled the old `name`, or when the locale is vi and the row has no vi name (rows were typed in Vietnamese); otherwise `name` stays. This keeps other languages from showing a stale name. The locale comes from next-intl `getLocale()` on the server, never from input.
3. D3, gym-style names in ONE language, no English subline: every screen shows the name of the current locale only. A custom exercise shows `name_L ?? name ?? name_vi ?? name_en ?? name_zh` (first non-empty trimmed); it is user content, so a custom exercise with only a vi name shows that in en.
4. D4, instructions: done in a follow-up PR. Built-in step-by-step instructions are translated to vi and zh (`catalog-instructions.json`, by catalog id, same step count as English; en/missing/length mismatch falls back to English). Custom exercise instructions are user text and stay unchanged.
5. D5, old notes localized at read time when untouched: `admin_training_note_items.exercise_name` is a snapshot. At read time, if `exercise_ref` resolves (built-in, or this admin's custom) and the stored name is still one of the exercise's names (`isUntouchedName`), the note shows the exercise's current-locale name; otherwise the stored text. No backfill, no rewrite. Note history search also matches items whose ref has a name in any language matching the search ("squat" finds a note saved as "Gánh tạ đòn"). Name suggestions are localized and deduped the same way.
6. D6, no pinyin: Chinese names are Chinese characters only.
7. D7, no per-admin override of built-in names.

Search matches a name in ANY language (accent-insensitive); the row shows the current-locale name. A query matches when ONE name contains every word; words split across two languages' names do not match. Prefix rank and A-Z sort use the displayed name.

Known limitation: note history search finds an item by the any-language names of its ref, even when the item's snapshot name was edited by hand (the item still shows its own text).

## Database (additive)

```
exercise_library
  name text not null        -- as first created; last fallback
  name_vi text null
  name_en text null
  name_zh text null
```

Old rows keep null in the new columns and display `name`. The Vercel build's `drizzle-kit push` adds the columns.

## API (server actions)

`searchExercises`, `getExercise`, `createExercise`, `updateExercise` and the note actions read the locale on the server. Rows and detail return the localized `name`; the edit form prefills with it. `requireAdmin()`, Zod and the 60-character name cap are unchanged.

## Test matrix

| Area         | Test                                                                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name helpers | `features/exercise-library/utils/__tests__/exercise-names.test.ts`: locale fallbacks, custom fallback order, deduped keys, `isUntouchedName`                                                                           |
| Search       | `utils/__tests__/exercise-search.test.ts`: "ganh ta" and "squat" find Barbell Squat while showing the vi name, "深蹲" finds it, words split across languages do not match, prefix and sort use the displayed name      |
| Catalog data | `services/__tests__/exercise-catalog.test.ts`: every id has vi and zh, no extra ids, no parentheses                                                                                                                    |
| Actions      | `services/__tests__/exercise-actions.test.ts`: names per locale, create writes `name` and `name_<locale>`, update keeps `name` in step (stale-name cases)                                                              |
| Notes        | `features/training-notes/utils/__tests__/note-exercise-name.test.ts` (pure rule); `training-note-actions.test.ts`: read-time localization, edited name kept, search by another language, localized deduped suggestions |

## Targets

### (a) Current web (this PR)

Next.js server actions as above; the catalog and translations ship in the server bundle only.

### (b) Monorepo on NestJS + TypeORM + PostgreSQL

- Shared `packages/exercise-catalog` holds `catalog.json` and `catalog-translations.json` (the same files) plus the pure helpers (`localizeBuiltinName`, `localizeCustomName`, `customNameKeys`, `isUntouchedName`, `rankExercises`).
- Migration adds `name_vi`, `name_en`, `name_zh` (nullable) to `exercise_library`; `name` stays not null.
- `GET /exercises?q=&locale=vi` and `GET /exercises/:ref?locale=` return the localized `name`.
- `POST /exercises` and `PATCH /exercises/:id` take `name` and write `name_<locale>` from the request locale (`name` also on create).
- Note listing applies the D5 rule; note search resolves refs by any-language name.

### (c) Expo

Sends the app locale with every request and uses the same API. Shares the search util from the package; shows only the returned `name`.
