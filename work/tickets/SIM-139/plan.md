Status: READY

# Plan — SIM-139: Configurations → Theme page to set the org season

Depends on: SIM-136, SIM-137, SIM-138 (batch 2026-12-06-2 lands PRs one at a time, so all three are merged on `main`
before this ticket is built; see Assumptions for the names used).

## Scope summary
`docs/spec-v1.md` §6 SHL-04 (lines 1027-1034), **Org setting (Admin)**:
> An org Admin (including the D86 super-admin grant, Admin in the token's `org` only) turns a season on (picks one from
> the list) or off for their org [...] Managers and Users cannot change it (403 from the auth wrapper, R7). [...] A
> stored key that is no longer in the list counts as off. [...] The control is Configurations → Theme (SHL-05,
> OQ-101): a season dropdown ("None" plus every season in the list), a light and dark preview of the season colours,
> Save. The season stays on until an Admin turns it off; there is no automatic end date (OQ-103).

SHL-04 (1035-1036): "every member of the org sees it on every signed-in page, in light and in dark. Members cannot turn
it off for themselves". SHL-04 (1039-1043): a season overrides only the 7 tokens `--color-workspace-primary`,
`--color-workspace-hover`, `--color-workspace-action`, `--color-workspace-action-hover`, `--color-pixel-primary`,
`--color-pixel-hover`, `--color-focus`; "It never overrides text, surface, border or status tokens". SHL-04 (1058-1059):
"After an Admin changes the setting, the Admin sees the change at once, and other tabs of the same browser follow at
once." SHL-04 (1062-1064): decorations are out of scope.

SHL-05 (1067-1070): "four sub-entries, in this order: Device types, Map items, Characters and Theme (SHL-04). [...] Theme
is a new Admin page. Managers and Users do not see the entry (hiding is UX only; the APIs enforce permissions, SYS-01)."
D146 / D147 (`work/decisions.md`): manual on/off, no end date; Configurations holds Theme.

Ticket ACs (ticket.md:33-38) and scope (ticket.md:24-27). CLAUDE.md D36 (copy in `src/ui/copy/<feature>.ts`), D52
(clean UI kit), R1, R4, R5, R7.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The page shows the org's current season (or None) for an Admin; a Manager or User opening the URL sees the project's not-allowed handling, and the API still enforces it. | `ThemeSettingsView.test.tsx › forbidden: title, no-access alert, no select, no button`; `› ready with christmas saved: option christmas selected, "Current: Christmas"`; `› ready with null saved: option "" selected, "Current: None"`; `theme-state.test.ts › canManageTheme: admin true; manager, user, null, undefined false`; `theme-flow.test.tsx › load: GET /api/org/settings → ready form → markup shows the saved season`. Reviewer reads `ThemeSettingsPage.tsx`: below Admin it renders the forbidden view and mounts no data hook (same shape as `DeviceTypesPage.tsx:26-42`). API enforcement is SIM-136's `src/app/api/org/settings/route.test.ts › user and manager PUT -> 403 forbidden`. |
| 2 | Choosing a season shows a light and dark preview of its colours before saving. | `ThemeSettingsView.test.tsx › preview follows the draft: two panels data-theme="light" / "dark", both data-season="christmas" while saved is null`; `› None draft: both panels without data-season, caption "No season"`; `SeasonPreview.test.tsx › samples are inert and the panel is a labelled group`; `tokens.test.ts › light scope re-declares every token the dark block overrides, with the light value` (makes the light panel correct inside a dark app and the None panel correct under an active season; see Approach 1). Local run (`pnpm dev`, Admin, app in dark mode with a season on): pick None/Christmas → the light panel shows white surface + base or Christmas accents; the live app does not change before Save. |
| 3 | Save persists the choice, shows success, and the Admin's app switches to the new season (or off) at once; a failed save shows an error and keeps the previous value. | `theme-api.test.ts › put sends {"season":"christmas"} / {"season":null} as JSON with PUT`; `theme-flow.test.tsx › save success: PUT, form saved, publish(orgId, "christmas") called once, markup shows the saved status`; `› save off: publish(orgId, null)`; `› save failure (403 / 422 / throw): saved unchanged, draft kept, error code set, publish not called, markup shows role="alert" with apiErrorMessage and "Current: <old>"`; `› no orgId: saves but does not publish`; `theme-state.test.ts › startSave refuses when clean or already saving`. The apply itself is SIM-137's `publishSeason.test.ts` (sets `data-season`, cache, dispatches `SEASON_PUBLISH_EVENT`). Local run: Admin sets Christmas → app turns red/green at once; set None → base colours at once; a second tab of the same browser follows (SIM-137 storage event). |
| 4 | Copy in `src/ui/copy/` (season names from the registry); UI test for load, preview and save. | `src/ui/copy/no-literals.test.ts` green (no literals in the new `.tsx`); `ThemeSettingsView.test.tsx › every SEASONS entry is an option labelled with its registry name, after None`; the flow test file `theme-flow.test.tsx` is the "UI test for load, preview and save" (mocked fetcher + pure state + static markup; no jsdom, see Assumptions). |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green. |

## Ming verification after merge
- With a Manager or User account on the deployed app: opening `/configurations/theme` shows "Only admins can change the
  theme." and no Configurations entry in the nav (the implementer can only check this locally if a second local
  account is available; record in impl-log either way).
- Look of the preview panels on a real screen (light panel inside the dark app and the reverse), and that the Theme
  card and sub-entry now appear in Configurations (4th entry, SIM-138 flag flipped here).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/(app)/configurations/theme/page.tsx` (new) | One-liner: `import { ThemeSettingsPage } from "@/ui"; export default function Page() { return <ThemeSettingsPage />; }` (shape of `device-types/page.tsx:1-5`). | Route at `THEME_PATH` (SIM-138) | No |
| `src/ui/index.ts` | Add `export { ThemeSettingsPage } from "./theme/ThemeSettingsPage";` after the `CharactersPage` line (38). | R1: pages import from `@/ui` | No |
| `src/ui/theme/ThemeSettingsPage.tsx` (new, `"use client"`) | Tier gate + container (hooks only, no markup beyond the view). See Approach 4. | AC1, AC3 | No |
| `src/ui/theme/ThemeSettingsView.tsx` (new) | Pure page body: forbidden / loading / error / ready (select, current line, hint, preview, Save, status). | AC1-AC4 | No |
| `src/ui/theme/SeasonPreview.tsx` (new) | Pure: two scoped panels (`data-theme` + `data-season`) with sample chrome. | AC2 | No |
| `src/ui/theme/theme-api.ts` (new) | `createThemeApi(fetcher)` → `get()`, `put(season)`; never throws (copy of `device-types-api.ts:8-43` `call`/`errorCode`). | AC1, AC3 | No |
| `src/ui/theme/theme-state.ts` (new) | Pure helpers: `canManageTheme`, `seasonName`, `seasonOptions`, `ThemeForm`, `initialForm`, `selectDraft`, `isDirty`, `startSave`, `settleSave`, `runSave`. | Pure logic first; testable in node | No |
| `src/ui/copy/theme.ts` (new) | `themeCopy` (Approach 3). | D36, AC4 | No |
| `src/styles/tokens.css` | Append after the dark block (line 177) one block `:where([data-theme="light"]) { … }` re-declaring, with the light value, every token the `[data-theme="dark"]` block (134-177) sets. Update the header comment (lines 1-6) with one sentence on the light scope. | Light preview panel inside a dark app; None panel under an active season (Approach 1) | No |
| `src/app/globals.css` | After lines 14-16 add `[data-theme="light"] { color-scheme: light; }`. | Native rendering of the light panel inside a dark app | No |
| `src/lib/color/tokens.test.ts` | `parseBlocks` (lines 12-22, as refactored by SIM-137): classify by `data-theme="dark"` → dark, `data-theme="light"` → new `lightScope` bucket, else light; add the tests below. | Keeps the light-scope block in lock-step with the dark block; existing light/dark tests unchanged | No |
| `src/lib/nav.ts` | `THEME_PAGE_READY = true` (SIM-138 constant); update its comment ("Theme page: SIM-139"). | SHL-05 fourth sub-entry | No |
| `src/lib/nav.test.ts` | SIM-138's "configurations children in spec order; Theme hidden until SIM-139" → "configurations children in spec order": ids `[deviceTypes, mapItems, characters, theme]`, theme href `THEME_PATH`, icon `contrast`; `configurationItemsFor("admin")` has 4 items. | Flag flipped | No |
| `src/ui/AppShellView.test.tsx` | SIM-138's "expanded group is open on a child page with the child current": the sub-item list now ends with `/configurations/theme`. Add "admin on /configurations/theme: the Theme sub-item is the current one in the expanded group". | Flag flipped | No |
| `src/ui/configurations/ConfigurationsView.test.tsx` | SIM-138's "admin sees one card link per sub-page in model order": hrefs gain `/configurations/theme` (with `configurationsCopy.descriptions.theme`). | Flag flipped | No |
| `src/ui/page-container.test.ts` | Add `"ui/theme/ThemeSettingsView.tsx"` to `CONTENT` (lines 18-37). | Page container guard | No |
| `src/ui/screen-tokens.test.ts` | Add `ui/theme/ThemeSettingsView.tsx` and `ui/theme/SeasonPreview.tsx` to `MIGRATED` (8-131) and to the kit-Button-only list (183-200). | D52 guard covers the new screen | No |
| `src/ui/theme/theme-api.test.ts` (new) | Tests below. | R5 | No |
| `src/ui/theme/theme-state.test.ts` (new) | Tests below. | R5 | No |
| `src/ui/theme/ThemeSettingsView.test.tsx` (new) | Static markup tests below. | AC1, AC2, AC4 | No |
| `src/ui/theme/SeasonPreview.test.tsx` (new) | Static markup tests below. | AC2 | No |
| `src/ui/theme/theme-flow.test.tsx` (new) | Load / preview / save flow with a mocked fetcher. | AC1-AC4 ("UI test") | No |

No file matches a High path in `.claude/loop.config.md` (`tokens.css`, `globals.css` are not listed). `ThemeSettingsPage`
reuses `src/ui/characters/useLoaded.ts` unchanged (ui → ui; its result type is structurally the same).

## Data model / migration
None (SIM-136 owns `org_settings`).

## API contract
None changed. Consumed (SIM-136): `GET /api/org/settings` → `200 { season: string | null }` (any member);
`PUT /api/org/settings` JSON `{ season: string | null }` → `200 { season }` (Admin via `withAuth`); 400
`invalid_request`, 422 `invalid_season`, 401/403 only from the wrapper, 503 `unavailable`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `theme-api.test.ts › get reads season: {season:"christmas"} → christmas; {season:null} → null; unknown key → null; GET to /api/org/settings` | AC1, unlisted = off |
| `… › get: body without season / not an object → internal` | Malformed body |
| `… › put sends PUT /api/org/settings with content-type application/json and body {"season":"christmas"}; null sends {"season":null}` | AC3 |
| `… › put 2xx returns the server's season; a 2xx with an unreadable body returns the sent season` | AC3 (the write happened) |
| `… › non-2xx maps {error:{code}} (403 forbidden, 422 invalid_season); missing code → internal` | AC3 failure |
| `… › a thrown ApiAccessError signed_out → unauthenticated; other throw → unavailable` | Error mapping |
| `theme-state.test.ts › canManageTheme: admin true; manager, user, null, undefined false` | AC1 gate |
| `… › seasonOptions: first {value:"", label:themeCopy.none}, then one per SEASONS entry in order with its registry name` | AC4 |
| `… › seasonName: key → registry name; null → None` | Current line |
| `… › initialForm(saved) → draft = saved, status idle, not dirty` | Load |
| `… › selectDraft: "" → null; "christmas" → christmas; unknown value → null; clears a saved/error status` | Preview input, empty field |
| `… › startSave: null when clean or saving; else status saving` | Double submit |
| `… › settleSave ok → saved = draft = value, status saved; failure → saved unchanged, draft kept, status error with code` | AC3 |
| `theme-flow.test.tsx › load: fake GET {season:"christmas"} → useLoaded-equivalent call api.get → initialForm → ThemeSettingsView markup has <option value="christmas" selected and "Current: Christmas"` | AC1 (load) |
| `… › preview: selectDraft("christmas") on a null-saved form → both preview panels carry data-season="christmas"; Save enabled` | AC2 |
| `… › save success: runSave with fake PUT 200 {season:"christmas"} → publish called once with ("org-1","christmas"), form status saved, markup shows themeCopy.savedOn in role="status", Save disabled` | AC3 |
| `… › save off: draft null → PUT body {"season":null}, publish("org-1", null), markup shows themeCopy.savedOff` | AC3 off |
| `… › save failure: 403 / 422 / thrown fetch → publish not called, saved unchanged, draft kept, markup shows role="alert" with apiErrorMessage(code) and the old "Current:" line` | AC3 failure |
| `… › no orgId: success saves the form but does not publish` | Defensive (Session.orgId optional) |
| `ThemeSettingsView.test.tsx › forbidden: title, role="alert" themeCopy.noAccess, no <select, no <button` | AC1 |
| `… › loading: aria-busy="true", no <select` | Load state |
| `… › load error: role="alert" with apiErrorMessage, Retry button` | Load failure |
| `… › ready with christmas saved: <select id=…> with option christmas selected, label for= select, "Current: Christmas", hint text` | AC1 |
| `… › ready with null saved: option "" selected, "Current: None"` | AC1, null |
| `… › every SEASONS entry is an option labelled with its registry name, after None` | AC4, adding a season needs no page change |
| `… › Save disabled when clean; enabled when dirty; saving: label themeCopy.saving, aria-busy, select disabled` | AC3 |
| `… › preview follows the draft (saved null, draft christmas): two panels data-theme light/dark with data-season="christmas"` | AC2 |
| `… › None draft: panels have no data-season attribute, caption themeCopy.previewNone` | AC2 |
| `SeasonPreview.test.tsx › each panel is role="group" with aria-label Light/Dark preview and a visible Light/Dark heading` | a11y |
| `… › samples sit in an inert container (inert=""), buttons have tabindex="-1"; the caption says colours only` | a11y, no decorations |
| `… › samples use the 7 season tokens: bg-workspace-action, bg-pixel-primary, text-workspace-primary, outline-focus, and the swatch row lists all 7 bg-* classes` | AC2 (shows what a season changes) |
| `tokens.test.ts › light scope: one :where([data-theme="light"]) block; it sets exactly the tokens the dark block sets, each with the light value` | Light panel correctness, no drift |
| `tokens.test.ts › globals.css: [data-theme="light"] sets only color-scheme: light` | Native colour scheme |
| `nav.test.ts › configurations children in spec order` (updated, 4 ids) | SHL-05 |
| `AppShellView.test.tsx › admin on /configurations/theme: the Theme sub-item is the current one in the expanded group` | SHL-05 active state |
| `ConfigurationsView.test.tsx › admin sees one card link per sub-page in model order` (updated, 4 hrefs) | SHL-05 cards |

## Approach
1. **Light panel inside a dark app (left open by SIM-137).** Problem: the only light definition of the colour tokens
   is `@theme static` / `:root` (tokens.css:11-89, 93-132). A wrapper `data-theme="light"` inside `<html
   data-theme="dark">` would inherit dark surface/text/border/tints, and a "None" panel without `data-season` would
   inherit the app's active season tokens from `<html>`.
   **Chosen fix (smallest correct):** one block in `tokens.css` after the dark block:
   `:where([data-theme="light"]) { <every token the [data-theme="dark"] block sets, with its light value> }` (about 40
   lines, all copied from the light set, including the tints, shadows and `--px-*` that the dark block also overrides,
   so `color-mix(... var(--color-surface))` tints are recomputed on the wrapper).
   Why `:where(...)`: specificity 0, so on the same element any season rule (`[data-season="x"]`, 0,1,0) wins
   regardless of import order. On `<html data-theme="light">` it repeats the same values (no visual change). It never
   meets `[data-theme="dark"]` on one element.
   Why this and not the alternatives:
   - Inline styles built from a TS copy of the light values: same duplication, but a second source in TS that the
     token test does not read.
   - An iframe preview: much heavier, needs the CSS bundle inside it.
   - Showing only the panel that matches the app's mode: breaks AC2 ("a light and dark preview").
   The drift risk of copying is removed by the new token test: the light-scope names must equal the dark block names,
   and each value must equal the light value. Also add `[data-theme="light"] { color-scheme: light; }` to globals.css
   (14-16 sets dark only). The existing `globals.css` test "`:root` and dark blocks only set color-scheme"
   (tokens.test.ts:336-341) is unchanged. `dark:` utilities are unused in `src` (grep), so the `[data-theme=dark] *`
   custom variant does not leak into the light panel.
   `parseBlocks` today sends any selector containing `data-theme` to the dark bucket (tokens.test.ts:16). Change it to
   three buckets (dark / lightScope / light) so the existing "exactly once (light)" and dark AA tests keep their meaning.
   SIM-137's season files (`[data-season="x"]`, `[data-season="x"][data-theme="dark"]`) classify as before.
2. **Preview cascade check** (with SIM-137's `[data-season="christmas"]` light block and
   `[data-season="christmas"][data-theme="dark"]` dark block, both unlayered after tokens.css):
   - Light panel, season: the season light block (0,1,0) beats the `:where` scope (0,0,0) for the 7 tokens; other
     tokens come from the scope.
   - Dark panel, season: the season dark block (0,2,0) beats base dark (0,1,0) and the season light block.
   - None panels: no `data-season`, so the scope or the base dark block re-declares the 7 tokens. The app's active
     season on `<html>` does not leak in.
   The preview is driven by `draft`, never by `<html>`, so the live app changes only after Save.
3. **Copy `src/ui/copy/theme.ts`** (`themeCopy`, English, no diacritics):
   - Page text: `title: "Theme"`, `lead: "Choose a seasonal colour theme for your whole organization."`,
     `noAccess: "Only admins can change the theme."`, `seasonLabel: "Season"`, `none: "None"`,
     `current: (name) => \`Current: ${name}\``.
   - `hint: "Applies to every member of this organization, in light and dark mode. Members cannot turn it off. It stays
     on until an admin sets it to None. Other members see a change the next time simap loads or when they return to
     the tab."`
   - Preview: `previewTitle: "Preview"`, `previewCaption: "Colours only. Seasons do not add decorations."`,
     `previewNone: "No season: the normal colours."`, `light: "Light"`, `dark: "Dark"`,
     `lightPreview: "Light preview"`, `darkPreview: "Dark preview"`,
     `sample: { button: "Button", pixel: "Pixel button", link: "Link", focus: "Focus ring" }`.
   - Save and states: `save: "Save"`, `saving: "Saving…"`, `savedOn: "Theme saved. It is on for all members."`,
     `savedOff: "Theme turned off."`, `loading: "Loading…"`, `retry: "Try again"`.
   Season display names come from `SEASONS[i].name` (registry), not copy. Error text from `apiErrorMessage` (`invalid_season`
   copy added by SIM-136).
4. **State `theme-state.ts`** (imports `@/lib/season`, `@/lib/tier`, `../copy/theme`, type from `./theme-api`):
   - `canManageTheme(tier)`: copy of `canManageDeviceTypes` (`device-types-state.ts:8-10`).
   - `seasonOptions()`: `[{ value: "", label: none }, ...SEASONS.map((s) => ({ value: s.key, label: s.name }))]`.
   - `seasonName(s)`: the registry name, or `none` for null.
   - `type ThemeForm = { saved: Season | null; draft: Season | null; status: "idle" | "saving" | "saved" | "error";
     errorCode: string | null }`.
   - `initialForm(saved)` and `selectDraft(form, value)`: `parseSeason(value)`, `""` → null; sets status to idle and
     clears the error.
   - `isDirty(form)`: `draft !== saved`.
   - `startSave(form)`: returns `null` if not dirty or already saving, else the form with status saving.
   - `settleSave(form, result)`: see the tests table.
   - `async runSave({ form, put, publish, orgId })`: `startSave` is the caller's job. It calls `put(form.draft)`, then
     `settleSave`. On `ok` and when `orgId` is set, it calls `publish(orgId, result.value)` before returning. Failure
     never publishes (AC3 "keeps the previous value": the controller and cache are untouched).
5. **API `theme-api.ts`:** `type ThemeResult<T> = { ok: true; value: T } | { ok: false; code: string }`; the `call()` /
   `errorCode()` helpers copied from `device-types-api.ts:10-43`.
   - `get()`: GET `/api/org/settings`. The body goes through SIM-137's `readSeasonSetting`; `undefined` →
     `fail("internal")`.
   - `put(season)`: PUT with `{ season }` as JSON (the `withBody` shape, :47-51). A 2xx body goes through
     `readSeasonSetting`; `undefined` → `{ ok: true, value: season }`, because the server accepted the write.
   The PUT is idempotent, so `apiFetch`'s one re-send on 401/403 is safe (R7). The page writes nothing before the
   wrapper's auth.
6. **Container `ThemeSettingsPage.tsx`:**
   - `ThemeSettingsPage`: `useSession()`. If `!canManageTheme(session?.tier)` it returns
     `<ThemeSettingsView access="forbidden" />`, with no fetch (AC1, R6 note: tier is a UX gate only). Otherwise it
     renders `<ThemeLoaded orgId={session.orgId} />`.
   - `ThemeLoaded`: `apiFetch = useApiFetch()`, `api = useMemo(() => createThemeApi(apiFetch), [apiFetch])`,
     `loaded = useLoaded(api.get)` (`characters/useLoaded.ts`: stale/unmount guard). Loading and error render the view
     with `onRetry={loaded.reload}`. Ready renders `<ThemeForm key={String(loaded.data)} initial={loaded.data} … />`,
     so a retry or reload re-seeds the form without an effect.
   - `ThemeForm`: `useState(initialForm(initial))`, a `busy` ref against double clicks and a `mounted` ref.
     `onSave`: `next = startSave(form)`, return if null, set state, then `runSave({ form: next, put: api.put,
     publish: publishSeason, orgId })`. `setForm` runs only while mounted. `publish` runs even after unmount (the server
     already holds the new value, so applying it is correct).
7. **View `ThemeSettingsView.tsx`** (pure, props: `access`, `state: { status: "loading" } | { status: "error";
   errorCode } | { status: "ready"; form }`, `onRetry`, `onSelect(value)`, `onSave()`):
   - Wrapper: `page-content flex flex-col gap-6`, then `<h1 className="text-display text-text-primary">` and the lead.
   - Forbidden: the Card + `role="alert"` block of `DeviceTypesView.tsx:27-37`.
   - Ready: one `Card` (`max-w-3xl`, `p-6`, `flex flex-col gap-6`) holding:
     - a visible `<label htmlFor>` "Season" and the bordered native select (`CheckinWelcome.tsx:64-81` classes, `useId`
       for the id, `disabled` while saving);
     - the `Current: <name>` line (from `form.saved`) and the hint;
     - the Preview section (`<h2 className="text-subtitle">` and `<SeasonPreview season={form.draft} />`);
     - a footer row: on the left `<p role="status">` (savedOn/savedOff when status is saved, else empty) or `<p
       role="alert" className="text-label font-semibold text-danger">` with `apiErrorMessage(code)`; on the right a
       kit `Button` (filled, `disabled={!dirty || saving}`, `aria-busy={saving}`, label save/saving).
   - Loading: Card with `aria-busy="true"` and the loading text.
   - Error: alert plus a `tonal` Retry Button.
8. **`SeasonPreview.tsx`** (pure, prop `season: Season | null`):
   - Layout: `grid gap-4 sm:grid-cols-2`, and a caption: previewCaption, plus previewNone when null.
   - Each panel: `<div role="group" aria-label={lightPreview|darkPreview} data-theme="light"|"dark"
     data-season={season ?? undefined} className="rounded-xl border border-border bg-surface p-4 text-text-primary
     flex flex-col gap-3">`, holding a visible `<p className="text-label font-semibold">` Light/Dark label and a samples
     `<div inert>` with:
     - a filled kit `Button` and a `variant="pixel"` Button, both `tabIndex={-1}`;
     - a link-style `<span className="text-label text-workspace-primary underline">`;
     - a focus sample `<span className="rounded-lg border border-border px-3 py-2 text-label outline-2 outline-offset-2
       outline-focus">`;
     - an `aria-hidden` swatch row of 7 `size-6 rounded-md` spans with literal classes `bg-workspace-primary
       bg-workspace-hover bg-workspace-action bg-workspace-action-hover bg-pixel-primary bg-pixel-hover bg-focus` (a
       const array of full class strings so Tailwind generates them).
   - Text, surface and border stay base (spec 1042-1043).
9. **Nav flag and SIM-138 tests:** flip `THEME_PAGE_READY` and update the three tests listed. Theme then appears as the
   4th sub-entry, flyout link and card.
10. **Guards:** add the new files to `page-container.test.ts` `CONTENT` and to `screen-tokens.test.ts` `MIGRATED` and
    the kit-Button list. Do not use the `focus-visible:` utilities (`OTHER` regex), raw type sizes or palette classes.
11. Run `pnpm format`, then `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test` and `pnpm build`.
    Then a manual pass in `pnpm dev` as Admin: set Christmas then None in light and dark, check a second tab, and in
    dark mode check that the light panel shows a white surface. Record the steps in impl-log.

Rules:
- **R1:** `page.tsx` imports `@/ui` only. The `src/ui/theme/*` files import `@/lib/*` and `../*` ui modules, never
  `@/server`. `pnpm check:layers` confirms.
- **R6:** the GET and PUT go to the token's org (server side, SIM-136). `Session.tier` only hides the page.
- **R7:** the page shows the wrapper's 401/403 as copy and does no write of its own before them.
- **R3:** no env, no secrets.
- **D36:** all text is in `themeCopy`, and season names come from the registry.
- **D52:** kit `Button` and `Card` and tokens only.
- **R4/R5:** the file list above, and every new helper has tests.
- **Stack:** unchanged (no jsdom, no new dependency).

## Specialist input used
- frontend-developer, page structure (thin route, Page/View/api/state split, `ui/index.ts` export, `page-content`
  classes, MIGRATED): **adopted**. The title comes from `themeCopy.title` rather than a new `shellCopy.pages.theme`, to
  keep `shell.ts` (a SIM-138 hotspot) untouched.
- frontend-developer, admin gate (copy of `canManageDeviceTypes`, forbidden view, no data hook): **adopted**.
- frontend-developer, `useApiFetch` + never-throwing api factory + `apiErrorMessage`: **adopted**. Reuse
  `characters/useLoaded.ts` instead of writing a new hook (it fits single values).
- frontend-developer, native labelled select (CheckinWelcome pattern), None = `""` → null, registry names:
  **adopted**. The label is visible (not `sr-only`), because the page has no other heading for the field.
- frontend-developer, scoped preview via `data-theme` + `data-season` on wrappers driven by the draft: **adopted**.
  Light-panel fix: **adopted** as the `[data-theme="light"]` re-declaration (option 1 of the consult), made
  `:where(...)` so it never outranks a season rule and is order-independent, and guarded by an equal-sets token test.
  The "explicit values from the registry palette" option was rejected (the palette lives in CSS, not TS).
- frontend-developer, save states (`saved`/`draft`/`status`, disabled when clean or saving, alert on failure,
  `saved` and the applied season untouched on failure): **adopted**. Apply-now uses SIM-137's
  `publishSeason(orgId, season)` (no `useSeasonActions` hook exists; SIM-137 chose a plain function and an event).
- frontend-developer, tests in layers without jsdom: **adopted**, plus a `theme-flow.test.tsx` that chains the
  mocked-fetch API, the state transitions and the static markup, so the ticket's "UI test for load, preview and save"
  has one file to point at.
- ux-architect, layout (one card, lead, hint with the three facts, preview from the draft, footer status, "Current:"
  line, load skeleton and retry, select disabled until loaded): **adopted**. The hint also says when other members see
  the change (spec 1058-1061, answers the consult's open question).
- ux-architect, preview contents (real kit buttons, link sample, forced focus ring, pixel accent, base text and
  surface, Light/Dark text labels, `role="group"` + `aria-label`, samples non-interactive, colours-only caption, None
  caption): **adopted**. The samples are `inert` with `tabIndex={-1}` on the buttons, and a swatch row shows the hover
  tokens that static buttons cannot show.
- ux-architect, success text clears when the draft changes: **adopted** (`selectDraft` resets the status).
- ux-architect, "who changed it and when": **rejected** (out of ticket scope; SIM-136's GET returns `season` only).

## Assumptions
- **Names relied on from the merged predecessors:**
  - SIM-136 (`work/tickets/SIM-136/plan.md`): `src/lib/season.ts` exports `SEASONS = [{ key: "christmas", name:
    "Christmas" }] as const`, `type Season` (the key union) and `parseSeason(v: unknown): Season | null`.
    `GET`/`PUT /api/org/settings` return `{ season }` (contract above). `invalid_season` is in `API_ERROR_CODES` with
    copy in `src/ui/copy/api.ts`.
  - SIM-137 (`work/tickets/SIM-137/plan.md`): `readSeasonSetting(body: unknown): Season | null | undefined` in
    `src/lib/season.ts`, and `publishSeason(orgId, season)` + `SEASON_PUBLISH_EVENT` in
    `src/ui/shell/publishSeason.ts`. `publishSeason` sets `data-season` on `<html>`, writes the per-org cache and
    `.last`, and dispatches the event, which makes `createSeasonSync` abort an in-flight re-check. Other tabs follow
    through the storage event. `Session.orgId?: string` and `Session.season?: Season | null` are in
    `src/lib/session.ts`.
  - SIM-137 season CSS is keyed on `[data-season="<key>"]` and `[data-season="<key>"][data-theme="dark"]`, with no
    `html`/`:root` prefix, imported unlayered after `tokens.css`. SIM-137 refactors `tokens.test.ts` (`checkPairs`,
    season parsing); this ticket edits `parseBlocks` on top of that.
  - SIM-138 (`work/tickets/SIM-138/plan.md`): `THEME_PATH = "/configurations/theme"` and `THEME_PAGE_READY` in
    `src/lib/nav.ts` (flipped here), `configurationItemsFor`, the `theme` nav label and the `contrast` icon,
    `configurationsCopy.descriptions.theme`, and the `/configurations` cards page. The test names quoted above are
    SIM-138's. If the merged names differ, follow the merged code and record it in impl-log.
- After a save, `Session.season` still holds the value from the last `/api/me` read. The controller's
  `useLayoutEffect([orgId, season])` does not re-run, so it does not revert the published value. The next `/api/me`
  read (refresh, reload) returns the new value. If the implementer finds the controller re-applies `session.season` on
  re-render, that is a SIM-137 defect to note in impl-log, not to fix here.
- `Session.orgId` is set in both gates (SIM-137). If it is missing, the save still succeeds and the page shows success,
  but the app applies the new season only on the next `/api/me` read (tested; defensive).
- **No jsdom:** Vitest runs in `node` (`vitest.config.ts:16`) and adding jsdom/testing-library would be a stack change.
  The "UI test for load, preview and save" is `theme-flow.test.tsx`: a mocked fetcher, the pure state and static
  markup. The hook wiring in `ThemeSettingsPage.tsx` is thin and checked by code review and the local run.
- Two Admins saving at once: last write wins (no version column; D146, no realtime). Accepted.
- **Size:** about 330 lines of product code (about 40 of them the copied light-scope token block) and about 350 lines
  of tests. One cycle, no split.
- **Hotspots:** `src/lib/nav.ts`, `nav.test.ts`, `AppShellView.test.tsx`, `ConfigurationsView.test.tsx`, `ui/index.ts`
  and `page-container.test.ts` (SIM-138), and `tokens.test.ts` and `globals.css` (SIM-137). All of these merge before
  this ticket is built, so expect a rebase only if built early. No other `IN_PROGRESS`/`REVIEW`/`DONE` ticket on the
  board edits these files.

## Blocking questions
None.

## Split proposal
None.
