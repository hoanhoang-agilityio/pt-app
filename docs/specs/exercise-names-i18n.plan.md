# Plan: exercise names follow the app language

## Source

- Intent: none (owner request in chat)
- Spec: `docs/specs/exercise-names-i18n.md`
- KAN key: to be filed

## Files that change

- `db/schema.ts`: nullable `name_vi`, `name_en`, `name_zh` on `exercise_library` (additive).
- `features/exercise-library/constants/catalog-translations.json`: vi/zh names by catalog id.
- `features/exercise-library/services/exercise-catalog.ts`: `names` and `nameKeys` per entry.
- `features/exercise-library/utils/exercise-names.ts` (new): pure name helpers.
- `features/exercise-library/utils/exercise-search.ts`: match on any-language `nameKeys`, rank on the displayed key.
- `features/exercise-library/services/exercise-queries.ts`: `locale` through search and detail; `findExerciseLinks` (replaces `findExerciseMuscles`); `findExerciseRefsByName`.
- `features/exercise-library/services/exercise-actions.ts`: read the locale, save `name_<locale>`.
- `features/exercise-library/types/exercise.ts`: `ExerciseLink`.
- `features/training-notes/utils/note-exercise-name.ts` (new): read-time name rule.
- `features/training-notes/services/training-note-queries.ts`, `training-note-actions.ts`, `app/admin/(protected)/notes/page.tsx`: locale, localized names, search by ref, suggestions.
- Tests next to each, and the spec files.

## Order of work

1. Schema columns and translations file.
2. Pure helpers and search util with tests.
3. Catalog, queries and actions with locale.
4. Training notes (read-time rule, search, suggestions).
5. `pnpm verify`.

## Follow-up: instructions (D4)

- `constants/catalog-instructions.json`: vi/zh steps by catalog id; `exercise-catalog.ts` adds `steps` per locale (fallback to English when missing or a different length); `getExerciseDetail` returns `steps[locale]` for built-ins. Tests: completeness, fallback, action-level locale test.

## Risks

- A wrong or missing translation shows English: covered by the completeness test and the en fallback.
- Notes search by ref can match many refs for a short query: bounded by 876 built-ins plus the admin's customs.
- A custom exercise named in one language shows that name in the others (accepted, D3).

## Proof

- Tests listed in the spec matrix; `pnpm verify`.
- Browser check: switch language and see library, picker and note names change with no mixed language.

## Deviations

- `listTrainingNotes` and `listExerciseNames` default `locale` to vi so callers that do not care keep working; the page and actions pass it explicitly.
