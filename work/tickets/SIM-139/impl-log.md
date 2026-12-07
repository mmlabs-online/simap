# Implementation log — SIM-139

## Attempt 1 — 2026-12-07

### Files touched
| File | Required because |
|---|---|
| `src/app/(app)/configurations/theme/page.tsx` (new) | Route at `THEME_PATH` |
| `src/ui/index.ts` | Export `ThemeSettingsPage` (R1) |
| `src/ui/theme/ThemeSettingsPage.tsx` (new) | Tier gate + container (`useLoaded`, `publishSeason`) |
| `src/ui/theme/ThemeSettingsView.tsx` (new) | Pure page body |
| `src/ui/theme/SeasonPreview.tsx` (new) | Light and dark preview panels |
| `src/ui/theme/theme-api.ts` (new) | GET/PUT `/api/org/settings` |
| `src/ui/theme/theme-state.ts` (new) | Pure form state and `runSave` |
| `src/ui/copy/theme.ts` (new) | D36 copy |
| `src/styles/tokens.css` | `:where([data-theme="light"])` scope block + header sentence |
| `src/app/globals.css` | `[data-theme="light"] { color-scheme: light; }` |
| `src/lib/nav.ts` | `THEME_PAGE_READY = true` |
| `src/lib/color/tokens.test.ts` | `parseBlocks` 3 buckets; light-scope and globals tests |
| `src/lib/nav.test.ts` | 4 Configurations children |
| `src/ui/AppShellView.test.tsx` | 4 sub-entries; new Theme-current test |
| `src/ui/configurations/ConfigurationsView.test.tsx` | 4 cards |
| `src/ui/page-container.test.ts`, `src/ui/screen-tokens.test.ts` | Guards cover new files |
| `src/ui/theme/*.test.ts(x)` (5 new) | Tests below |

### Tests added / changed
- `theme-api.test.ts`, `theme-state.test.ts`, `ThemeSettingsView.test.tsx`, `SeasonPreview.test.tsx`, `theme-flow.test.tsx` (load, preview, save on/off, 403/422/throw failures, no orgId).
- `tokens.test.ts › light scope` (one block; same token set as dark with light values) and `globals.css › [data-theme="light"] sets only color-scheme: light`.
- Updated: `nav.test.ts` (2 tests), `AppShellView.test.tsx`, `ConfigurationsView.test.tsx`, `NavGroup.test.tsx`.

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0 (next typegen + tsc); check:layers: 1583 files, no violations.
- test: Test Files 1 failed | 621 passed | 1 skipped; Tests 2 failed | 6386 passed. The 2 failures are the known `scripts/ci-workflows.test.ts` ones (also fail on main).
- build: exit 0; `/configurations/theme` is in the route list.

### Out-of-plan files
- `src/ui/NavGroup.test.tsx` — SIM-138 asserted 3 flyout sub-entries; updated for Theme as the 4th.

### Deviations from the plan (names that differ in the merged code)
- UI folder for device types is `src/ui/deviceTypes/` (plan said `device-types`); no effect, the pattern was copied from it.
- `useSession().orgId` and `publishSeason(orgId, season)` exist as the plan assumed; `THEME_PAGE_READY` flipped in `nav.ts`.
- Plan said `configurationItemsFor("admin")` has 4 items: asserted in `nav.test.ts`.
- Page title comes from `themeCopy.title` (as the plan chose), not `shellCopy.pages`.
- Manual `pnpm dev` pass (Admin Christmas/None, second tab, Manager account) not done here: no browser or second account. Left to Ming's verification.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
