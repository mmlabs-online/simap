## SIM-139 consult (frontend, read-only)

Key caveat: SIM-136, SIM-137 and SIM-138 are all still PLANNING. `src/lib/season.ts`, `src/ui/shell/SeasonController.tsx` and the season CSS don't exist yet. Every name below that comes from those tickets (registry exports, controller hook) is an assumption to pin in the plan.

### Findings

**Page structure (follow device-types, not characters; characters is much bigger)**
- The route file is a thin wrapper: `src/app/(app)/device-types/page.tsx:1-5` is `import { DeviceTypesPage } from "@/ui"; export default function Page() { return <DeviceTypesPage />; }`. map-items and characters are identical (`map-items/page.tsx:1-5`; `characters/page.tsx:1-4`).
- Pages are exported from the `src/ui/index.ts` barrel (lines 36-38).
- Per-feature folder in `src/ui/<feature>/`, split into:
  - Page: a container with the hooks. See `src/ui/deviceTypes/DeviceTypesPage.tsx:26-42`.
  - View: a pure component taking props. See `src/ui/deviceTypes/DeviceTypesView.tsx:23`.
  - `*-api.ts`: a factory taking the fetcher. See `src/ui/deviceTypes/device-types-api.ts:22`.
  - `*-state.ts`: pure helpers. See `src/ui/deviceTypes/device-types-state.ts`.
- Suggested layout: `src/app/(app)/configurations/theme/page.tsx`, with `src/ui/theme/{ThemePage,ThemeView,SeasonPreview,theme-api,theme-state}.ts(x)` and `src/ui/copy/theme.ts`.
- Page title: pages take `shellCopy.pages.<x>.title` (`DeviceTypesView.tsx:25`, `src/ui/copy/shell.ts:122-123`). Add a `theme` entry there. Nav labels live at `shell.ts:66-68`.
- The route path must match what SIM-138 links to. Its ticket only says "the SIM-139 page path" and doesn't fix it. The existing sub-pages are `/device-types`, `/map-items` and `/characters` (`src/lib/nav.ts:52,60`). SIM-138 also adds `/configurations` for mobile. Fix the path (`/configurations/theme` or `/theme`) in the plan and make it the single source in `nav.ts`.
- Layout classes: `page-library flex flex-col gap-6`, `<h1 className="text-display text-text-primary">` and the `Card` kit (`DeviceTypesView.tsx:29-40`). The clean UI kit (D52) means `Button`, `Card` and tokens only. `src/ui/screen-tokens.test.ts:8-` lists migrated files, and a later describe guards every non-test src file against legacy classes, raw type and palette. Add the new files to `MIGRATED`.

**Admin-only handling**
- Pattern: `useSession()` (`src/ui/session.tsx:32`) gives `session.tier`. The page does `if (!canManageX(session?.tier)) return <View access="forbidden" .../>`, and only then mounts the inner component that holds the data hooks (`DeviceTypesPage.tsx:27-41`, `CharactersPage.tsx:92-111`).
- The gate is `atLeastTier(tier, "admin")` (`device-types-state.ts:8-10`). So a Manager or User triggers no fetch and sees a `role="alert"` card with copy like `deviceTypesCopy.noAccess` ("Only admins can manage device types.", `src/ui/copy/deviceTypes.ts:6`). Use the same for Theme: "Only admins can change the theme." This is the "project's not-allowed handling" for AC1.
- The API still enforces it (SIM-136: 403 from the auth wrapper).
- Gotcha: `Session.tier` is the UX gate only (R6 says `members.tier` is never used for authorization). Hiding is cosmetic, which matches SYS-01.

**Data fetching**
- `useApiFetch()` (`src/ui/auth/api-fetch-context.tsx:14`) returns the bearer fetcher, which is only valid under the gate. Wrap it with a `createThemeApi(fetcher)` that never throws and returns `{ok:true,value}|{ok:false,code}`. Copy `call()` from `device-types-api.ts:23-43`: it maps `ApiAccessError` (`signed_out` becomes `unauthenticated`), other throws become `unavailable`, and it reads the error code from `{error:{code}}`.
- Calls: `get: () => GET /api/org/settings` and `put: (season: string|null) => PUT` with `{season}` as JSON (see `withBody`, `device-types-api.ts:47-51`).
- Load with `useList` (`src/ui/groups/useList.ts`), which is list-typed (`T[]`). A single-value `useLoaded`-style hook is needed instead. `src/ui/characters/useLoaded.ts` exists, so check whether it fits. Otherwise write a small `useSetting` with the same stale-response guard (counter ref plus mounted ref, `useList.ts:10-30`). The `load` function must be memoised via `useMemo(() => createThemeApi(apiFetch), [apiFetch])` (`DeviceTypesPage.tsx:46`).
- Error text comes from `apiErrorMessage(code)` (`src/ui/copy/api.ts:122`). Check that `unprocessable`/`validation` codes have messages. `auth.test.ts:78` already asserts every API code has non-empty copy.

**Controls and preview**
- The dropdown has no kit Select. The convention is a labelled native `<select>` in a bordered span: `src/ui/checkin/CheckinWelcome.tsx:64-81` (`sr-only` label via `htmlFor`, `min-h-control rounded-lg border border-border bg-surface`). The test at `CheckinWelcome.test.tsx:50` asserts `<select id=...`. Options are "None" (value `""`, mapped to `null`) plus the registry keys with display names. The registry has an English display name per season (spec SHL-04), but the copy AC says "season names from the registry". Use the registry name, and keep only the labels and "None" in `src/ui/copy/theme.ts`.
- Scoped preview, which should work without app changes:
  - `src/styles/tokens.css` defines the base colours under `@theme static` (line 11) and `:root` (93), and the dark set under a bare `[data-theme="dark"] {…}` (134). It isn't `html[data-theme=dark]`, and `globals.css:14,19` also uses a bare `[data-theme="dark"]` selector. So a wrapper `<div data-theme="dark">` already re-scopes the dark tokens for its subtree.
  - The Tailwind utilities read `var(--color-…)` at the element, so a nested override resolves correctly. This holds for `bg-surface`, `bg-workspace-action` and so on, since `@theme static` emits the variables.
  - Proposed preview: two side-by-side panels, `<div data-theme="light" data-season={key}>` and `<div data-theme="dark" data-season={key}>`, each styled `bg-surface text-text-primary`. Each holds sample chrome: a filled `Button`, a `variant="pixel"` Button, a focus ring sample, and a swatch row for the 7 tokens.
  - The SIM-137 CSS must key on the attribute (`[data-season="christmas"]` and `[data-theme="dark"][data-season="christmas"]`), not on `html[...]`, or the preview won't work. This is the main cross-ticket dependency to pin in the SIM-137 plan.
  - Specificity trap: a `[data-season=x]` rule set on the wrapper must beat the `:root` and `[data-theme=dark]` defaults. The spec's "cascade trap" (a light-only override leaking into dark) applies here too. Define season CSS as `[data-season="x"]{light}` plus `[data-theme="dark"][data-season="x"]{dark}`, with no leading `html`.
  - An element with `data-theme="dark"` inside a light page does not reset `color-scheme` unless `[data-theme=dark]` sets it (`globals.css:14-16` does). `data-theme="light"` inside a dark app would not re-set `color-scheme` or restore the light tokens. `:root` is the only light definition. So a light preview inside a dark app would show dark tokens. Fix: add a `[data-theme="light"]` re-declaration. Otherwise the plan must state that the light panel is only right when the app is light. This is a real bug risk for AC2, so put an explicit `[data-theme="light"]` block in tokens.css (High-adjacent, CSS only), or build the light panel with explicit token values read from the registry palette.
  - "None" preview: render both panels without `data-season` (shows base colours). Preview also needs to follow the dropdown value, not the saved one.
  - The preview must not show a decoration (§10 out of scope). Mark it `aria-hidden` or `role="group" aria-label`, and label each panel "Light" and "Dark" in text.

**Save and apply-now**
- Local state: `saved` (from GET), `draft` (dropdown), `status: idle|saving|saved|error`. `dirty = draft !== saved`; disable Save while `!dirty || saving`. Use `aria-busy` as in `CheckinWelcome.tsx:92`.
- On PUT success: set `saved = result.value.season`, show a `role="status"` "Theme saved" message (pattern: `CharactersView.tsx:218`), and apply at once through the SIM-137 controller.
- On failure: show `role="alert"` with `apiErrorMessage(code)` (as at `CheckinWelcome.tsx:82-86`), keep the draft as is, and don't change `saved` or the applied season (AC3: "keeps the previous value").
- Apply-now needs an API from SeasonController that doesn't exist yet. SIM-137 describes an `/api/me`-sourced season held in the app shell, a per-org device cache and a storage event. The plan needs a context hook, e.g. `useSeasonActions().setSeason(season)`. It would apply `data-season` on `<html>`, write the per-org cache and (via the storage event) update other tabs. Without it, the page would have to duplicate the cache keys and the apply logic. Ask SIM-137 to export it. Fallback: the page only fires a `storage`-style custom event. This is worse.
- R7: the page may see 401/403. `apiFetch` re-sends once on 401/403, and the PUT is idempotent, so that is safe. The 403 handling comes from `apiErrorMessage("forbidden")`.
- Double click: guard the handler with `status === "saving"` (`useList.ts:21-29` shows the counter-ref pattern for stale responses).
- The unmount case: guard `setState` after unmount with the mounted ref.

**Tests (important constraint)**
- Vitest runs `environment: "node"` (`vitest.config.ts:16`), and there are no jsdom or testing-library imports in `src/ui`. Existing UI tests are `renderToStaticMarkup` snapshots of pure Views (`DeviceTypesView.test.tsx:1-23`, `CharactersView.test.tsx:1-6`) plus api tests with a fake fetcher (`device-types-api.test.ts:7-18`).
- So "UI test for load, preview and save with a mocked fetch" must be assembled from layers:
  - `theme-api.test.ts` with the fake `ApiFetch` pattern: GET parse and `null`; PUT sends `{"season":"christmas"}` with a JSON content-type header; `null` clears; 403/422 maps to the code; a throw maps to `unavailable`; `signed_out` maps to `unauthenticated`.
  - `theme-state.test.ts` (pure): `dirty`, `settleSave` (as in `device-types-state.ts:15-18`), and the "keep previous value on failure" transition. If the page logic is a reducer, test the reducer for saving, success and failure.
  - `ThemeView.test.tsx` static markup for access forbidden (alert, no `<button`, as at `DeviceTypesView.test.tsx:35-41`), loading (`aria-busy="true"`), error with retry, ready with the current season selected (`<option value="christmas" selected>`), "None" selected for `null`, both preview panels carrying `data-season="christmas"` plus `data-theme="light"` and `"dark"`, Save disabled when clean, and the error message shown.
  - If a real render with a mocked `fetch` is wanted for the full flow, the plan must add jsdom and testing-library. That is a new dev dependency, which CLAUDE.md treats as a stack change needing Ming's decision. Don't do it silently. The better option is to keep the container thin (hook plus View) and cover the flow with api plus state tests.
- Registry coverage test: every `SEASONS` key has a display name and appears as an option, so adding a season needs no page change.
- Also add the files to `screen-tokens.test.ts` MIGRATED and check `pnpm check:layers` (R1: the page may import `@/ui` and `@/lib` only; the view may import `@/lib/season` but not `@/server`).

### Recommendations
1. AC1: the `ThemePage` gate (`canManageTheme(tier)`, a copy of `canManageDeviceTypes`) with a forbidden View and no data hook for non-admins; add a copy file `src/ui/copy/theme.ts` (title, noAccess, label, none, preview headings, save, saved, retry).
2. AC2: the preview as two scoped wrappers (`data-theme`/`data-season`), driven by `draft`. Land SIM-137's CSS keyed on `[data-season]`, not `html[data-season]`, and add a `[data-theme="light"]` reset. Without this, the light panel is wrong in a dark app.
3. AC3: `createThemeApi` plus a small state module. Save disabled when unchanged; success updates `saved` and calls the SeasonController apply hook; failure shows an alert and leaves `saved` and the applied season alone.
4. AC4: the three test files above, plus the registry-coverage test. State in the plan that jsdom isn't available.
5. Pin in the plan: the route path (shared with SIM-138 `nav.ts`), the registry exports used by the page (a `SEASONS` list with `key` and `name`, `parseSeason`), and the controller API for immediate apply. If SIM-136/137 aren't merged, the plan should say 139 builds on those branches or lands after them.
6. Keep the ticket's size S: three small modules plus copy and a route file.

### Risks
- The controller and registry shapes don't exist yet, so the 139 plan can drift from SIM-137's actual API. The cheapest fix is for the SIM-137 plan to commit to `useSeasonActions().setSeason`.
- The light preview inside a dark app shows dark tokens unless a `[data-theme="light"]` block exists. Separately, the `:root` base declarations apply `color-scheme: light` only on the root.
- With `@theme static` plus `[data-theme="dark"]` overrides, a season rule that is less specific than the dark block loses in dark mode. The SIM-137 equal-sets token test guards this for the real app, but not for a nested wrapper.
- No DOM test environment, so the interactive save flow gets only logic-level tests. A reviewer holding to "UI test" literally could object.
- The PUT response must return the saved `season` (SIM-136 AC says "returns the new value"). If it doesn't, the page falls back to the sent value.
- Two admins saving at once: last write wins, since SIM-136 has no version column. That is acceptable (D146, no realtime).

### Open questions
1. Final page path: `/configurations/theme` or `/theme`? SIM-138 only says "the SIM-139 page path".
2. What does SIM-137 export for immediate apply, and does it also update the per-org cache and other tabs?
3. Is it acceptable to cover the save flow with api plus state plus static-markup tests, or does Ming want jsdom added (a stack decision)?
4. Should the preview panels show a fixed set of sample elements (buttons, focus ring, swatches), or a miniature of a real screen? I recommend the fixed samples, which keeps decorations out of scope.
5. Does the page need to show who last changed the setting and when (`updated_by`/`updated_at` are stored)? Out of the ticket's scope, so I'd leave it out.

Files cited: `/home/user/simap/work/tickets/SIM-139/ticket.md`, `/home/user/simap/work/tickets/SIM-136/ticket.md`, `/home/user/simap/work/tickets/SIM-137/ticket.md`, `/home/user/simap/work/tickets/SIM-138/ticket.md`, `/home/user/simap/src/app/(app)/device-types/page.tsx`, `/home/user/simap/src/ui/deviceTypes/DeviceTypesPage.tsx`, `/home/user/simap/src/ui/deviceTypes/DeviceTypesView.tsx`, `/home/user/simap/src/ui/deviceTypes/device-types-api.ts`, `/home/user/simap/src/ui/deviceTypes/device-types-state.ts`, `/home/user/simap/src/ui/characters/CharactersPage.tsx`, `/home/user/simap/src/ui/groups/useList.ts`, `/home/user/simap/src/ui/session.tsx`, `/home/user/simap/src/ui/auth/api-fetch-context.tsx`, `/home/user/simap/src/ui/checkin/CheckinWelcome.tsx`, `/home/user/simap/src/styles/tokens.css`, `/home/user/simap/src/app/globals.css`, `/home/user/simap/src/ui/screen-tokens.test.ts`, `/home/user/simap/vitest.config.ts`, `/home/user/simap/src/lib/nav.ts`, `/home/user/simap/docs/spec-v1.md` (SHL-04 line 1019, SHL-05 line 1066).
