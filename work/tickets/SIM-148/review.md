## Attempt 1 — 2026-12-09
Verdict: REWORK (superseded by Attempt 2)

### Checks (run by reviewer)
All run in `/home/user/simap-wt148` (branch `ticket/SIM-148`).
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1990 files)
- `pnpm typecheck && pnpm check:layers` — exit 0, "Types generated successfully"; "check-layers: 1886 files, no violations"
- `pnpm test` — exit 0, "Test Files 743 passed | 1 skipped (744)", "Tests 7617 passed | 7 skipped (7624)"
- `pnpm build` — exit 0, "Compiled successfully"; route list has `ƒ /configurations/points` and `ƒ /api/admin/points/settings`
These match the impl-log claims.

### Acceptance criteria
- [x] Only Admins see the Points sub-entry and page; other tiers get the existing not-allowed handling — evidence:
  `src/lib/nav.ts:65` (`minTier: "admin"`); `src/lib/nav.test.ts` "configurations and its children are admin only"
  and "configurationItemsFor" (manager/user get `[]`); `src/ui/points/PointsSettingsPage.tsx:23-38` is the same gate
  as `src/ui/theme/ThemeSettingsPage.tsx:24-38` (forbidden view, no data hook); `PointsSettingsPage.test.tsx:20`
  "manager and user see the no-access message and never call the API"; `PointsSettingsView.test.tsx:27` forbidden
  alert, no form. Server side the route is `withAuth(..., { tier: "admin" })` (`src/app/api/admin/points/settings/route.ts:19,37`).
- [x] Shows current values (defaults when no row) and saves them; out-of-range values show the 422 field error —
  evidence: GET reads `{settings}` from `readPointsSettingsAdmin` (`src/server/points/settings-write.ts:24-44`, no row
  = `POINTS_DEFAULTS`); `points-api.ts:25-36,69-84` parses all 14 keys and PUTs exactly the 14 keys of
  `POINTS_SETTINGS_COLUMNS` to `/api/admin/points/settings` (`points-api.test.ts:20,48`); 422 → `invalid_points`
  (`points-api.test.ts:60`) shown as form-level `role="alert"` (`PointsSettingsView.tsx:189`, test
  `PointsSettingsView.test.tsx:91`) with `apiErrorMessage("invalid_points")` (existing `src/ui/copy/api.ts:141`);
  per-field errors from `validateForm` (`points-state.ts:105-120`, tests `points-state.test.ts:117,128,140,150`;
  view `PointsSettingsView.test.tsx:74`). Client rules vs server `src/lib/validate/points.ts:64-83`: same constants,
  same ranges (points 1–1000 for 6 keys, weekly 0–50, pair 1–10, Manager budget 0–100000), same cross-field rule
  (`points-state.ts:114-117` vs `validate/points.ts:82-83`), only whole digits sent; the client is never stricter than
  the server. Defaults: `PointsSettingsView.test.tsx:67`, `points-state.test.ts:81`.
- [x] Cutoff picker in 15-minute steps, labelled UTC+7 — evidence: `points-state.ts:76-82` (0..1425 step
  `CUTOFF_STEP_MINUTES`); `points-state.test.ts:69` (96 sorted unique); `PointsSettingsView.test.tsx:58` (96 options,
  540 → "09:00" selected, label and hint contain "UTC+7"); `src/ui/copy/points.ts` `cutoff.label`/`cutoff.hint`.
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px — FAILED, see Issue 1. Keyboard: native
  checkbox/select/text inputs and a submit button inside a `<form>` (`PointsSettingsView.tsx:119-200`); 390 px:
  `grid-cols-1` / `flex-col` below `sm` (`:104,174,181`), screenshot `points-mobile.png` stacks in one column with no
  overflow. Labels: every control has `<label for>` and switches have `role="switch"` + hint
  (`PointsSettingsView.test.tsx:41`), but the three rule point inputs share one accessible name.

### Issues
#### Issue 1 — 🔴 blocker — accessibility (AC4, screen-reader labels)
- **Where**: `src/ui/points/PointsSettingsView.tsx:114` (`number(points, { label: pointsCopy.rules.pointsLabel })`),
  `src/ui/copy/points.ts:22` (`pointsLabel: "Points"`).
- **Expected**: each rule's points input has an accessible name that says which rule it belongs to, so a screen-reader
  user tabbing through hears e.g. "Early check-in points", "Device returned on time points", "Profile complete points".
- **Actual**: all three inputs are announced as "Points, edit text" (label "Points", no `aria-describedby` to the rule);
  the only shared context is the fieldset legend "Automatic points", which is the same for all three. A screen-reader
  user cannot tell which rule the value belongs to (the switch before it is a separate control).
- **Fix instruction**: keep the visible text "Points" but give each input the rule name in its accessible name. E.g.
  add to `src/ui/copy/points.ts` under `rules` a `pointsLabelFor: (rule: string) => \`${rule} points\`` and render the
  label as `<span className="sr-only">{copy.label} </span>Points` or pass the full text via a new `srLabel` prop that
  `NumberField` puts into the `<label>` as an `sr-only` span (all text from `pointsCopy`, D36). Add an assertion in
  `PointsSettingsView.test.tsx` (labels test) that the three rule inputs' labels contain
  `pointsCopy.rules.checkinEarly.label`, `.deviceReturnOnTime.label` and `.profileComplete.label` respectively, and
  that no two of the 10 non-switch controls have identical label text.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui/points/**` imports only `@/lib/*` and `ui` siblings; page imports `@/ui`
(`check:layers` clean). D36: all new text in `src/ui/copy/points.ts` plus the two nav/description lines
(`shell.ts`, `configurations.ts`). R4: every changed file (outside `work/`) is in the plan's file list; no High path,
API, DB or auth file touched. R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 The cross-field error always lands on "Manager limit per grant" (`points-state.ts:114-117`), also when the Admin
  lowered the Admin cap or the budget; the Manager-cap hint explains it, so acceptable.
- 💭 `PointsSettingsPage.tsx:76-80` computes `startSave(form)` and `settingsFromForm(form.draft)` separately; one call
  would do, behaviour is correct.

### Follow-ups (out of scope)
- If SIM-146 later names the failing field in the 422 body, map it to the field (already in impl-log).
- Ming verification after merge (from plan): on dev/staging with a real Admin token, turn points on, change a rule
  value and the cutoff, save, reload and see the saved values; as a Manager, check the entry and page are not offered.
- Manual keyboard/live-API checks were not run by the implementer (no Identity token/DB); the reviewer verified by code
  and static-render tests only.


## Attempt 2 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer, in `/home/user/simap-wt148`, HEAD 913f3a90)
- `pnpm format:check` — exit 0, all 1990 files formatted
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1886 files, no violations"
- `pnpm test` — exit 0, "Test Files 743 passed | 1 skipped (744)", "Tests 7618 passed | 7 skipped (7625)" (one more than attempt 1: the new test)
- `pnpm build` — exit 0, "Compiled successfully", `/api/admin/points/settings` in route list
Matches impl-log "Rework 1".

### Issue 1 (attempt 1 blocker) — resolved
- `src/ui/points/PointsSettingsView.tsx:119-125`: rule points label is now `<span className="sr-only">{rule name} </span>Points`; visible text stays "Points", accessible name is e.g. "Early check-in Points". Rule names come from existing `pointsCopy.rules.*.label` (D36), no new strings.
- `src/ui/points/PointsSettingsView.test.tsx:109-128`: asserts 10 labels, all distinct (`Set` size 10), and that each of the three rule points labels equals `<rule label> Points`.
- Nothing else changed beyond the label type widened to `ReactNode`; no new files, no layer or rule violations (R1 check clean, R4 in scope, R5 tested).

### Earlier findings
All acceptance criteria evidence from attempt 1 still holds (admin-only gating, defaults/save/422 handling, 15-minute UTC+7 cutoff, keyboard/390 px); AC4 screen-reader labelling is now met. No blockers remain.

### Nits / Follow-ups
Unchanged from attempt 1 (cross-field error placement and double validation nits; Ming verification after merge with a real Admin token; manual keyboard/live-API checks not run).
