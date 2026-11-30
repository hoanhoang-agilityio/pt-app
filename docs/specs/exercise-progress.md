# Spec: Exercise progress stats

- KAN key: not filed yet (add it to the branch and commit subjects when it exists)
- Prototype: `prototypes/admin-training-stats/index.html` (approved)
- Scope: web production only. The monorepo and Expo apps are not part of this change.

## Goal

A "Training stats" tile on the admin home opens a list of the admin's exercises with best set, trend, sparkline and a recent-record badge. Each exercise has a page with a chart, record cards and the session history. Everything is derived at read time from the admin's own training notes. No schema change.

## Decisions

| Id  | Decision                                                                                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | The chart's default metric is the heaviest kg. Est. 1RM and most reps are the other choices for weighted exercises.                        |
| D2  | Est. 1RM is shown, always labelled "estimated". Epley: `kg * (1 + reps / 30)`, only sets of 1 to 12 reps with a weight, rounded to 0.5 kg. |
| D3  | The default range is 3 months. Options: 4 weeks, 3 months, all. A bad `?range=` falls back to 3 months.                                    |
| D4  | A record (PR) is a new max kg, or more reps at a kg already done. The kg record wins when both hold. The first session is never a record.  |
| D5  | Own notes only. The admin id always comes from the `requireAdmin()` session.                                                               |
| D6  | Charts are our own SVG (sparkline and line chart). No chart library.                                                                       |
| D7  | Tapping the chart icon next to an exercise in `NoteCard` opens its progress page (only when the exercise has a measurable set).            |

## Rules

- Grouping key: `exercise_ref` when present, else the name trimmed, lower-cased (`vi`) and with spaces collapsed (accents kept). Display name comes from the latest note. A deleted library exercise keeps its ref and saved name. The notes list reads such a ref as "no link" but also returns it as `savedRef`, which the NoteCard link uses, so the page key is the ref. A key is matched exactly; `getExerciseProgress` reads only the rows of that ref (or, for a name key, the rows without a ref).
- Legacy item rows (item-level sets/reps/weight) go through `toItemSets`.
- Kind: any rep set makes it a rep exercise (weighted when some rep set has weight > 0, else bodyweight); only seconds sets make it timed.
- Notes dated after today are ignored everywhere. Ranges are in the app time zone (`Asia/Ho_Chi_Minh`): 4 weeks is today - 27, 3 months is today - 89, both including today.
- Records are judged against the whole history, then cut to the range. Two notes on one day are two sessions ordered by note id.
- Trend: best of the range minus best of the previous period of the same length; with no session there, minus the first session of the range; under 2 sessions in the range the delta is null ("New"). A drop is shown neutral, not red.
- Recent record: the latest record within 14 days (today included).
- Charts space sessions evenly by order, not by date.

## Files

- `features/training-notes/utils/exercise-progress.ts` (pure), `progress-chart.ts`, `progress-filters.ts`, `progress-schema.ts`
- `features/training-notes/services/training-note-queries.ts`: `listExerciseProgress`, `getExerciseProgress` (admin id + date filter, three queries joined on the admin's notes)
- Pages `app/admin/(protected)/notes/stats/page.tsx` and `[exerciseKey]/page.tsx`, fetched on the server; `?range=` in the URL
- Components: `ProgressSparkline`, `ProgressChart`, `PrBadge`, `PrCard`, `SessionSetChips`, `ExerciseProgressRow`, `ProgressRangeNav`, `ProgressListView`, `ProgressDetailView`
- Common filter: `components/common/{FilterButton,FilterPanel,ActiveFilterChips}` (generic groups config); the exercise library uses them through `useExerciseFilterGroups`
- Tile `trainingStats` in `features/dashboard/constants/home-tiles.ts`; saved layouts get it appended and visible
- Live update: save and delete note actions also `revalidatePath(ROUTES.ADMIN_NOTES_STATS, "layout")`; `useRefreshOnFocus` refreshes on tab focus (30 s throttle)
- Strings: `trainingNotes.stats`, `common.filter`, `dashboard.homeTiles.tiles.trainingStats` in vi, en, zh (zh is a draft for a Chinese reader to review)

## Boundary handling

- The key is decoded from the URL, trimmed, 1 to 120 characters (Zod); otherwise 404.
- An unknown key, or another admin's exercise, is a 404 (no leak). Notes with nothing measurable are skipped.
- No notes: empty state with a link to the notes page. No session in the range: message and a link to "All".

## Test matrix

| Area                  | Test                                                                                                                       | File                                                   |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Epley                 | 60 x 5 = 70; 13 reps, 0 reps, no weight give null; rounding to 0.5                                                         | `utils/__tests__/exercise-progress.test.ts`            |
| Grouping              | same ref, same name (case, spaces, accents), different refs apart, latest name, deleted ref, name fallback                 | same                                                   |
| Records               | first session none; kg record with delta; rep record at same kg only; kg wins; lighter is none; range vs older history     | same                                                   |
| Kinds                 | bodyweight (reps record, null kg/1RM); timed (seconds); rep + seconds sets; note-only sets skipped                         | same                                                   |
| Sessions and range    | same-day order by id; future notes excluded (also from records); boundary 27/28 and 89/90 days; zero sessions in range     | same                                                   |
| Trend                 | previous period; first-session fallback; null under 2 sessions; all; flat                                                  | same                                                   |
| Legacy and purity     | legacy rows equal new-style rows; frozen input untouched; ordering                                                         | same                                                   |
| Chart and filters     | spark points, nice ticks, scales, nearest index; filter OR/AND, accents; Zod range and key; URL decoding                   | `progress-chart.test.ts`, `progress-filters.test.ts`   |
| Query and actions     | own notes only; future excluded; legacy rows; deleted ref kept; unknown/foreign key null; save and delete revalidate stats | `services/__tests__/exercise-progress-queries.test.ts` |
| Tile                  | allowed for both roles with the route; appended visible to a saved layout; default order                                   | `features/dashboard/**/__tests__`                      |
| NoteCard link         | encoded href, label, none without a measurable set                                                                         | `components/NoteCard/__tests__/note-card.test.ts`      |
| Common filter helpers | toggle keeps option order, ignores unknown values, count and isSelected                                                    | `utils/__tests__/filter-selection.test.ts`             |

## Open questions

- The same exercise picked from the library in one note and typed in another is not merged (different keys). Merge by name when they match?
- Zero weight is treated as no weight.
- A weighted exercise done without weight in some sessions leaves those sessions out of the sparkline, best and trend. The first weighted session after bodyweight-only ones is not a kg record.
