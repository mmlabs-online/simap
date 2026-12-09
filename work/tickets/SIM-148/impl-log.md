# Implementation log — SIM-148

## Attempt 1

### Files touched
New: `src/app/(app)/configurations/points/page.tsx`, `src/ui/points/{PointsSettingsPage,PointsSettingsView}.tsx`, `src/ui/points/{points-state,points-api}.ts`, `src/ui/copy/points.ts`, tests `points-state.test.ts`, `points-api.test.ts`, `PointsSettingsView.test.tsx`, `PointsSettingsPage.test.tsx` (all in `src/ui/points/`).
Modified (all per plan): `src/ui/index.ts`, `src/lib/nav.ts` (+`POINTS_PATH`), `src/lib/icons.ts` (`star`), `src/ui/copy/shell.ts`, `src/ui/copy/configurations.ts`, `src/lib/nav.test.ts`, `src/ui/AppShellView.test.tsx`, `src/ui/NavGroup.test.tsx`, `src/ui/configurations/ConfigurationsView.test.tsx`, `src/ui/page-container.test.ts`.

### Tests added
State (mapping, cutoff, validation incl. cross-field, flow), API (get/put), view (labels, errors, states), page (tier gate); nav tests updated for Points last.

### Deviations from the plan (merged code followed)
- Merged SIM-145/146 names matched the plan (`PointsSettings`, bounds constants, `/api/admin/points/settings`, 422 `invalid_points`); `invalid_points` copy already in `src/ui/copy/api.ts`, nothing added there.
- GET/PUT body is `{settings, ...}` as planned. Cross-field rule matches `src/lib/validate/points.ts` lines 82-83.
- Page test cannot assert "admin calls get once": there is no DOM/effect test environment (static render only). It asserts manager/user never touch the fetcher and admin renders loading. 
- Cutoff select gets the "(UTC+7)" label and hint; Save is a form submit button (Enter submits).
- `nav.test.ts`: the last-child assertion moved to `at(-2)` for Music plus a new Points assertion.

### Check results
- `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: Types generated successfully (tsc clean). `pnpm check:layers`: 1886 files, no violations.
- `pnpm test`: Test Files 743 passed | 1 skipped; Tests 7617 passed | 7 skipped.
- `pnpm build`: succeeded; `/configurations/points` in route list.

### Screenshots
`work/tickets/SIM-148/points-desktop.png` (1280) and `points-mobile.png` (390), deviceScaleFactor 2, static render of the view with the built CSS (Points on, cutoff 08:15, kudos points 1001 showing a field error). No horizontal scroll (scrollWidth 1280 / 390).

### Out-of-plan files
None.

### Follow-ups
- If SIM-146 later names the failing field in the 422, map it to the field.
- Not run: manual keyboard and live-API checks (no Identity token / DB).

### Scope self-check
Only plan files changed; no API, DB or auth code touched; not committed.

## Rework 1

Fixed review blocker: the three rule point inputs all had the label "Points".
- `src/ui/points/PointsSettingsView.tsx`: rule points label now renders `<span class="sr-only">{rule name} </span>Points` (visible text stays "Points"; accessible name e.g. "Early check-in Points"). `NumberField`/`number` label type widened to `ReactNode`. Rule names come from existing `pointsCopy.rules.*.label` (D36), so `src/ui/copy/points.ts` is unchanged.
- `src/ui/points/PointsSettingsView.test.tsx`: new test: 10 non-switch labels, all distinct, and each rule points label contains its rule name.
- The onSave double-validation nit was left as is (not trivial / out of scope).

Checks: format:check clean; typecheck and check:layers (1886 files, no violations) clean; `pnpm test` 743 files passed | 1 skipped, 7618 tests passed | 7 skipped; `pnpm build` succeeded. Not committed.
