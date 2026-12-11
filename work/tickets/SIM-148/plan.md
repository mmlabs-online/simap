Status: READY

# Plan — SIM-148: Configurations → Points settings page

(Fast lane: size S, no consult. Batch 2026-12-09-1. This plan builds on the SIM-145 and SIM-146 plans and is implemented
only after SIM-146 is merged; see Assumptions.)

## Scope summary
- Ticket scope reference: "`docs/spec-v1.md` §6 PTS-02, SHL-05 (fifth sub-entry); D162, D163, D167; OQ-136, OQ-137,
  OQ-146."
- PTS-02 (`docs/spec-v1.md` lines 2049-2052): "Configurations → **Points** (SHL-05) is an Admin page: an on/off switch
  (default **off**; no row = off), each auto rule (PTS-04) with its own on/off and points, the early check-in cutoff
  time (UTC+7, default 09:00), kudos points (default 5), kudos weekly budget (default 3), kudos pair limit (OQ-137), and
  the Manager limits (OQ-136). Points values are whole numbers 1–1000; out-of-range values are refused (422)."
- PTS-02 (lines 2053-2056): "Turning points **off** stops every earning and spending path (409 `points_off`), hides
  every points control for every tier and keeps all data" / "only an Admin changes them (SYS-01)."
- SHL-05 (lines 1163-1165): "Points settings (PTS-02) are the fifth sub-entry, **Points**, after Theme." The nav already
  has a sixth entry, Music (`src/lib/nav.ts:56`), so Points is added last (see Assumptions).
- OQ-136 (line 2711): Manager cap 50, monthly budget 300, Admin cap 500, "all three values Admin-configurable". OQ-137
  (line 2715): "two members exchange at most 2 kudos per UTC+7 calendar month, both directions counted together ...
  Admin-configurable (1–10)". OQ-146: "cutoff 09:00 UTC+7 (Admin sets it in 15-min steps)".
- D162 (Admin turns points on or off, Configurations → Points, default off), D163 (Manager limits set by the org Admin),
  D167 (OQ defaults).
- Ticket scope: "Form: master switch, each auto rule on/off and points, cutoff time in 15-minute steps (UTC+7), kudos
  points, weekly budget and pair limit, Manager per-grant cap and monthly budget, Admin per-grant cap. Copy in
  `src/ui/copy/points.ts`." Out of scope: "Kudos and missions behaviour (later phases); fields are stored now."
- CLAUDE.md: R1 (ui imports lib only; the page imports `@/ui`; calls go through `apiFetch` to route handlers), D36 (UI copy
  in `src/ui/copy/<feature>.ts`), R4 (stay in the plan).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only Admins see the Points sub-entry and page; other tiers get the existing not-allowed handling. | `src/lib/nav.test.ts › configurations and its children are admin only` (now includes `points`: absent for manager and user); `PointsSettingsPage.test.tsx › below Admin shows the no-access message and no form` (rendered with a manager and a user session, the API mock is never called, as `ThemeSettingsPage` does); local run as Manager: `/configurations/points` shows "Only admins can change Points settings." and the Configurations nav has no entries. A server 403 on load maps through `apiErrorMessage("forbidden")` (`PointsSettingsView.test.tsx › error state`). |
| 2 | The page shows current values (defaults when no row) and saves them; out-of-range values show the 422 field error. | `points-state.test.ts › formFromSettings(POINTS_DEFAULTS)` shows the defaults (the API returns defaults when no row, SIM-146); `points-api.test.ts › get / put` (GET parses `{settings}`, PUT sends all 14 keys); `points-state.test.ts › validateForm` per field: 0, 1001, 1.5, "", "abc" on every points field, weekly budget 51, pair limit 0 and 11, Manager budget 100001, each gives that field's error and blocks the save; `PointsSettingsView.test.tsx › field errors` (error text under the field, `aria-invalid`, `aria-describedby`); `points-state.test.ts › settleSave 422 invalid_points` gives a form-level error (the 422 body names no field, see Approach 4). Manual: set a rule to 1001, the field error shows and no request is sent; set Manager cap above Admin cap, the cross-field error shows. |
| 3 | The cutoff picker offers 15-minute steps and labels the time as UTC+7. | `points-state.test.ts › cutoffOptions` (96 options, 0 to 1425 step 15, first "00:00", 540 is "09:00", last "23:45"); `PointsSettingsView.test.tsx › cutoff` (a `<select>` with the label and hint containing "UTC+7"; the selected option for 540 is "09:00"). Manual: open the picker and see 15-minute steps. |
| 4 | Keyboard-operable, screen-reader labelled, works at 390 px. | `PointsSettingsView.test.tsx › labels` (every input and select has a `<label for>`, every switch has `role="switch"` with a label and `aria-describedby` hint, every group is a `<fieldset><legend>`, errors are linked with `aria-describedby`, the form-level error is `role="alert"`, the save status is `role="status"`). Manual: Tab through all controls and toggle a switch with Space, save with Enter on the button; at 390 px there is no horizontal scroll and the controls stack in one column. |

## Ming verification after merge
- Open Configurations → Points on a dev or staging instance with a real Admin token: turn points on, change a rule
  value and the cutoff, save, reload and see the saved values; sign in as a Manager and check the entry and page are not
  offered. (The reviewer covers the same on a local run; this checks real Identity tokens and the real DB.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/(app)/configurations/points/page.tsx` (new) | `import { PointsSettingsPage } from "@/ui"; export default function Page() { return <PointsSettingsPage />; }` (same shape as `configurations/theme/page.tsx`). | Page route (ticket Files) | No |
| `src/ui/points/PointsSettingsPage.tsx` (new, `"use client"`) | Tier gate (`canManagePoints(session?.tier)`), loads via `useLoaded(api.get)`, holds the form draft, runs the save (busy ref, mounted ref), pattern of `src/ui/theme/ThemeSettingsPage.tsx:24-112`. | AC1, AC2 | No |
| `src/ui/points/PointsSettingsView.tsx` (new) | Pure view: `page-content` wrapper, title and lead, loading and error and forbidden states, form with fieldsets (Points switch, Auto rules, Early check-in cutoff, Kudos, Limits), per-field errors, form-level status and Save. Pattern of `src/ui/theme/ThemeSettingsView.tsx`. | AC1-AC4 | No |
| `src/ui/points/points-state.ts` (new) | Pure: `canManagePoints`, `PointsForm`, `formFromSettings`, `settingsFromForm`, `validateForm`, `setField`, `isDirty`, `startSave`, `settleSave`, `cutoffOptions`, `minutesToTime`, `timeToMinutes`. | AC2, AC3 (unit-tested logic first, rule 6) | No |
| `src/ui/points/points-api.ts` (new) | `createPointsApi(fetcher)`: `get()` and `put(settings)` on `/api/admin/points/settings`; result type `{ok:true,value}\|{ok:false,code}`; never throws; pattern of `src/ui/theme/theme-api.ts`. | AC2 | No |
| `src/ui/points/points-state.test.ts`, `points-api.test.ts`, `PointsSettingsView.test.tsx`, `PointsSettingsPage.test.tsx` (new) | Tests (listed below). | R5 | No |
| `src/ui/copy/points.ts` (new) | `pointsCopy`: title, lead, noAccess, section titles, labels and hints for every field, per-field error messages, cutoff label and hint with "UTC+7", kudos "stored now, used later" note, save, saving, saved, loading, retry (ticket: copy in `src/ui/copy/points.ts`, D36). | D36 | No |
| `src/ui/index.ts` | Add `export { PointsSettingsPage } from "./points/PointsSettingsPage";` next to line 40. | Pages import `@/ui` | No |
| `src/lib/nav.ts` | `NavId` and `ConfigChildId` get `"points"`; `POINTS_PATH = "/configurations/points"`; append `{ id: "points", href: POINTS_PATH, icon: "star", minTier: "admin", placement: "rail" }` after Music (line 56). | AC1 nav entry | No |
| `src/lib/icons.ts` | Add `"star"` to `ICON_NAMES`, alphabetical between `"space_dashboard"` and `"swap_horiz"` (line 52-53). Only if the implementer prefers another listed icon, none fits. | Icon type | No |
| `src/ui/copy/shell.ts` | `nav.points: "Points"` (line 71; `satisfies Record<NavId, string>` forces it). | typecheck | No |
| `src/ui/copy/configurations.ts` | `descriptions.points`: "Turn points on or off and set the point values and limits." (`satisfies Record<ConfigChildId, string>` forces it). | typecheck, card on the mobile Configurations page | No |
| `src/lib/nav.test.ts` | Add `"points"` to the id lists at lines 51-61, 67-73, 80-86 (href `/configurations/points`), 130-138 (isGroupActive path) and 152-158. | AC1 | No |
| `src/ui/AppShellView.test.tsx` (line ~458), `src/ui/NavGroup.test.tsx` (line ~41), `src/ui/configurations/ConfigurationsView.test.tsx` (lines 18-21) | Add `"/configurations/points"` to the expected sub-link lists and `"points"` to the id loop. | AC1 | No |
| `src/ui/page-container.test.ts` | Add `"ui/points/PointsSettingsView.tsx"` to `CONTENT` (line 38-39); the view uses `page-content`. | Existing guard test | No |

No file matches a High path (`db/migrations/**`, `**/*.sql` and the rest in `loop.config.md`); no API, DB or auth file
changes. `src/app/api/**` is not touched (SIM-146 owns the API).

## Data model / migration
None. (SIM-145 owns the tables, SIM-146 the API.)

## API contract
None changes. This ticket only calls SIM-146's routes through `apiFetch` (plan of SIM-146, "API contract"):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/admin/points/settings` | — | 200 `{ settings: PointsSettings, updatedAt: string\|null, updatedBy: {displayName: string\|null}\|null }` (no row: `enabled:false` + `POINTS_DEFAULTS`) | 200; 401/403 from the wrapper | admin |
| PUT | `/api/admin/points/settings` | `PointsSettings`, all 14 keys of `POINTS_SETTINGS_COLUMNS`, strict | 200 same shape as GET | 400 `invalid_request` (bad JSON, unknown or missing key, wrong type); 422 `invalid_points` (range, 15-minute step, cross-field); 401/403 from the wrapper | admin |

The 422 body is `{ error: { code: "invalid_points" } }` and does not name the failing field (SIM-146 plan: validator
result `field: "points"` maps to one code). Hence the client-side per-field validation in Approach 4.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/points/points-state.test.ts › minutesToTime / timeToMinutes: 0 → "00:00", 540 → "09:00", 1425 → "23:45"; round trip for every option; invalid input (-15, 1440, 545, "9:00", "24:00") → null` | AC3 minutes ↔ time |
| `points-state.test.ts › cutoffOptions: 96 options, values 0..1425 step CUTOFF_STEP_MINUTES (15), labels "HH:MM", unique, sorted; every value passes the SIM-145 cutoff check (`% 15 === 0`)` | AC3 |
| `points-state.test.ts › formFromSettings(POINTS_DEFAULTS): enabled false, three rules on with 5 points, cutoff 540, kudos 5 / 3 / 2, caps 50 / 300 / 500, number fields as strings` | AC2 defaults |
| `points-state.test.ts › settingsFromForm: round trips formFromSettings for POINTS_DEFAULTS and for a custom row (every key, numbers not strings, booleans kept); trims spaces; returns exactly the keys of POINTS_SETTINGS_COLUMNS (no extra key, none missing)` | AC2 form value mapping |
| `points-state.test.ts › validateForm: points fields (3 rules, kudos points, Manager cap, Admin cap) 0, 1001, 1.5, "", " ", "abc", "1e3", "-5" → field error; 1 and 1000 accepted; weekly budget 51 → error, 0 and 50 accepted; pair limit 0 and 11 → error, 1 and 10 accepted; Manager budget 100001 → error, 0 accepted; limits come from the SIM-145 constants (`POINTS_VALUE_MIN/MAX`, `KUDOS_WEEKLY_BUDGET_MAX`, `KUDOS_PAIR_LIMIT_MIN/MAX`, `MANAGER_MONTHLY_BUDGET_MAX`)` | AC2 range errors |
| `points-state.test.ts › validateForm cross-field (SIM-146 Blocking Q4 default): Manager cap 60 with Manager budget 50 → error on Manager cap; Manager cap 600 with Admin cap 500 → error on Manager cap; equal values accepted; Manager budget 0 accepted with any cap ≤ Admin cap` | AC2, mirrors the server rule |
| `points-state.test.ts › a rule turned off keeps its points value validated (the server validates all 14 keys), but the disabled-switch state does not skip validation` | AC2 |
| `points-state.test.ts › startSave: null when not dirty, when invalid or when saving; otherwise status "saving"; settleSave ok → saved and draft replaced by the server values; settleSave 422 invalid_points → status "error" with a form-level code and the draft kept; settleSave 403 → error code kept` | AC1, AC2 |
| `points-state.test.ts › setField clears a previous success or error (as theme-state selectDraft)` | UX |
| `src/ui/points/points-api.test.ts › get: parses settings with all 14 keys; a body with a missing or wrong-typed key → code "internal"; non-2xx → error code from the body; ApiAccessError "signed_out" → "unauthenticated"` | AC2 |
| `points-api.test.ts › put: method PUT to /api/admin/points/settings, content-type JSON, body has exactly the 14 keys; 422 → {ok:false, code:"invalid_points"}; a 2xx with an unreadable body returns the sent settings (as theme-api put)` | AC2 |
| `src/ui/points/PointsSettingsView.test.tsx › ready form: every control has an accessible name; switches use role="switch"; the cutoff is a select whose label and hint contain "UTC+7"; kudos fields carry the "stored now, kudos start later" note` | AC3, AC4 |
| `PointsSettingsView.test.tsx › field errors: error text rendered under the field with aria-invalid="true" and aria-describedby pointing at it; form-level error has role="alert"; Save disabled while clean or saving` | AC2, AC4 |
| `PointsSettingsView.test.tsx › loading, error (apiErrorMessage text and a Try again button), forbidden (noAccess text, no form)` | AC1 |
| `src/ui/points/PointsSettingsPage.test.tsx › manager and user sessions render the no-access view and never call the API; admin session calls get once` | AC1 |
| `src/lib/nav.test.ts`, `AppShellView.test.tsx`, `NavGroup.test.tsx`, `ConfigurationsView.test.tsx` (updated as listed in Files) | AC1 nav entry for Admin only, card on mobile page |
| `src/ui/page-container.test.ts` (updated) | `page-content` wrapper |

Manual checks (reviewer, local `pnpm dev` with SIM-146 merged and the dev Admin token): (1) desktop: open Configurations →
Points, see defaults on a fresh org, toggle the switch and a rule, change the cutoff, Save, reload and values persist;
(2) the same at 390 px (DevTools device width) with no horizontal scroll and 44 px-high controls (`min-h-control`);
(3) keyboard only: Tab order follows the visual order, Space toggles switches, the select opens with the keyboard,
Enter on Save; (4) a 1001 in a points field and an Admin cap below the Manager cap each show a field error; (5) as a
Manager the entry is not shown and the URL shows the no-access message.

## Approach
1. **State and mapping (pure, `points-state.ts`).** Imports only `@/lib/points/settings` (`PointsSettings`,
   `POINTS_SETTINGS_COLUMNS`, the bound constants) and `@/lib/tier`. The form keeps the draft as: booleans for
   `enabled` and the three `*On` keys, a string for each number input (so an empty or half-typed value is representable),
   and the cutoff as minutes (a number from the select). `formFromSettings(PointsSettings)` and `settingsFromForm(form)`
   map both ways; `settingsFromForm` returns `{ok:true, value: PointsSettings}` or `{ok:false, errors}` after
   `validateForm`. Field names follow the merged SIM-145 `PointsSettings` keys; do not rename them.
2. **Cutoff helpers.** `cutoffOptions()` builds 0..(24*60 − CUTOFF_STEP_MINUTES) step `CUTOFF_STEP_MINUTES` with labels
   "HH:MM"; `minutesToTime` / `timeToMinutes` convert. The select's visible label is "Early check-in cutoff (UTC+7)",
   with a hint "Members whose first check-in of the day is before this time (UTC+7) earn the early check-in points."
   (wording reviewed against PTS-04 in the spec by the implementer; do not claim more than PTS-04 says).
3. **API client (`points-api.ts`).** Same shape as `theme-api.ts`: `fetcher(path, init)`, `ApiAccessError` mapped to a
   code, `errorCode(res)` reads `error.code`, GET parses `settings` (every key of `POINTS_SETTINGS_COLUMNS` present with
   the right type, else `internal`), PUT sends the 14 keys. Bearer, 401/403 re-send and signed-out handling are
   `apiFetch`'s job (`useApiFetch`); no token handling in the page.
4. **Errors (AC2).** Client side: `validateForm` returns `Record<fieldKey, errorKind>` using the shared bounds constants,
   so the Admin sees which field is out of range before any request. This is required because the SIM-146 422 body
   carries only `invalid_points`, not a field. Server side: a 422 `invalid_points` (a rule the client missed, or a
   bound changed after load) shows a form-level `role="alert"` text from `apiErrorMessage("invalid_points")` (SIM-146 adds
   that copy in `src/ui/copy/api.ts`; if it is not in the merged code, add the one line there and record it in the
   impl-log). The draft is kept so the Admin can correct it. `validateForm` also applies the cross-field rule
   (Manager cap ≤ Admin cap; Manager cap ≤ Manager budget unless the budget is 0) so the client and server agree.
5. **View (`PointsSettingsView.tsx`).** One `Card` (`max-w-3xl`, `p-6`) like the Theme page. Fieldsets with legends:
   - **Points** — master switch ("Turn points on for this organization"; hint: off hides all points controls for every
     member and keeps all data; PTS-02).
   - **Automatic points** — three rows (early check-in, device returned on time, profile complete: names from PTS-04),
     each a switch and a points input (1–1000).
   - **Early check-in cutoff** — the select above.
   - **Kudos** — kudos points, weekly budget, pair limit; a visible note "Saved now. Kudos are not available yet." (kudos
     behaviour comes in a later phase). Pair limit hint: "Most kudos two members can exchange per calendar month (UTC+7),
     both directions together" (OQ-137).
   - **Manager and Admin limits** — Manager per-grant cap, Manager monthly budget (hint: "0 means Managers cannot grant"),
     Admin per-grant cap.
   Number inputs: `type="text" inputMode="numeric"` (pattern of `src/ui/seats/AddSeatsDialog.tsx:55`) so empty and bad
   input can show our own error text; `autoComplete="off"`; `min-h-control`. Grids collapse to one column below `sm`
   so 390 px needs no horizontal scroll. Switch markup copied from `EffectSwitch` in `ThemeSettingsView.tsx:154-181`
   (`type="checkbox" role="switch"`, label wrapper, `aria-describedby` hint). Footer: `role="status"` / `role="alert"`
   text and the Save button (`disabled` when clean, invalid or saving; `aria-busy`), as `ThemeSettingsView.tsx:132-149`.
   After a successful save the draft is replaced by the server's response and the status says "Points settings saved."
6. **Page (`PointsSettingsPage.tsx`).** As `ThemeSettingsPage`: below Admin the view with `access="forbidden"` and no
   data hook; Admin → `useApiFetch`, `createPointsApi` in `useMemo`, `useLoaded(api.get)`, form panel keyed so a reload
   resets the draft, busy and mounted refs against double clicks and unmounts. No `publishSeason`-style side effect
   is needed. (When points are off the Admin still sees this page; "hides every points control" applies to the
   member-facing controls of SIM-149 and later.)
7. **Nav and copy.** Add the Points child, the icon, the copy lines and the test updates in Files. `ConfigurationsView`
   needs no code change: it renders `shellCopy.nav[item.id]` and `configurationsCopy.descriptions[id]` for each child.
8. **Checks:** `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. No DB checks.

Rules:
- R1: `src/ui/points/**` imports `@/lib/*` and sibling `ui` files only; the page file imports `@/ui`; no `@/server/**`.
  The only network path is `apiFetch` → `/api/admin/points/settings`.
- R3: no config or env. R6/R7: nothing new server-side; the 401/403 handling is the existing `apiFetch` and the SIM-146
  auth wrapper; hiding the nav entry is UX only (SYS-01). R4: only the files listed. R5: tests above.
- D36: all UI text in `src/ui/copy/points.ts` (plus the two nav/description lines in the existing copy files).

## Specialist input used
None (fast lane, no consult).

## Assumptions
- **Builds on the SIM-145 and SIM-146 plans (batch 2026-12-09-1, both `Status: READY`, not merged). SIM-148 is
  implemented only after SIM-146 is merged to `main`** (ticket field "Depends on: SIM-146"; SIM-146 itself needs SIM-145
  merged first). It uses SIM-146's routes, bodies and 422 exactly as in the API contract above, and SIM-145's lib names
  exactly: `PointsSettings`, `POINTS_DEFAULTS`, `POINTS_SETTINGS_COLUMNS`, `POINTS_VALUE_MIN/MAX`,
  `KUDOS_PAIR_LIMIT_MIN/MAX`, `CUTOFF_STEP_MINUTES`, `KUDOS_WEEKLY_BUDGET_MAX`, `MANAGER_MONTHLY_BUDGET_MAX` from
  `src/lib/points/settings.ts`. If either ticket changes a name, a bound, the body shape or the 422 body during review,
  the implementer follows the merged code and records the difference in the impl-log; the plan's UI shape stays.
- **Dependencies on defaults assumed in the earlier plans (their "Blocking questions" go to Ming's batch round):**
  - SIM-146 Q4 (cross-field rule, default: Manager cap ≤ Admin cap and ≤ Manager budget unless the budget is 0): the
    client `validateForm` mirrors it. If Ming answers differently, only that one rule in `validateForm` (and its test)
    changes. If the server rule is dropped, the client rule must be dropped too, or the client would refuse values the
    server accepts.
  - SIM-145 Q1 (all three auto rules on, 5 points each, on first save) only changes the defaults the form shows, and
    those come from `POINTS_DEFAULTS` at run time, not from this plan. The tests compare with `POINTS_DEFAULTS`, not
    with literals, except the one "spec defaults" smoke case.
  - SIM-145 Q2 (kudos weekly budget 0–50, Manager monthly budget 0–100000): the client bounds come from the constants.
  - SIM-146 Q2 (reads answer 409 `points_off` while off) does not touch this page: the Admin settings GET always answers
    200 in the SIM-146 plan. If that changed, a 409 would need a distinct handling here; flag it then.
- Points is added **last** in the Configurations list (after Music, `src/lib/nav.ts:56`), although the spec says
  "fifth, after Theme"; the spec was written before Music was added. Order only affects `nav.test.ts` and three UI tests,
  all updated here. If Ming wants it before Music, move one array line and the test lists.
- The nav icon `star` is added to `ICON_NAMES`; any already-listed Material Symbol is also fine. The Google Fonts subset
  is built from that list, so nothing else is needed.
- Kudos fields are shown with a "saved now, kudos come later" note (spec out of scope: kudos behaviour is later).
- Number inputs are text with `inputMode="numeric"` (own error text and no browser spinner/native validation bubbles).
- The 422 field error in AC2 is realised client-side per field (the server 422 has no field) plus a form-level server
  message. If SIM-146 later adds a `field` to the 422 body, mapping it to the field is a small follow-up.
- Hotspots: `src/lib/nav.ts`, `src/lib/nav.test.ts`, `src/ui/copy/shell.ts`, `src/ui/copy/configurations.ts`,
  `src/ui/index.ts`, `src/ui/copy/api.ts` (only if SIM-146 did not add `invalid_points`), `src/lib/icons.ts` may also be
  touched by SIM-149 (Points tab) and later tickets in this batch; expect a rebase. No other open ticket is
  `IN_PROGRESS`, `REVIEW` or `DONE` on these files (board checked 2026-12-09, as in SIM-145/146).
- Size: about 250 lines of product code and 350 lines of tests; one implement/review cycle.

## Blocking questions
None. (The spec answers the page content, tier and cutoff; the open points are the earlier tickets' questions, handled
above under Assumptions with their defaults.)

## Split proposal
None.
