Verdict: PASS
## Attempt 1 — slice A — 2026-12-09

Scope of this review: slice A only (plan "Split proposal" → Slice A: Approach 1–5, 7, the member part of 8, and 11;
Open and My claims tabs, Manage hidden by `MANAGE_TAB_READY = false`). Slice B (manage, create, edit, close: AC 2
except the waiting line) and slice C (bulk decide: AC 3, decide codes of AC 4) are not built and are not judged here.
Reviewed at HEAD 7cc10ca3 on `ticket/SIM-170`, diff `origin/main...HEAD`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "check-layers: 1956 files, no violations".
- `pnpm test` — exit 0, "Test Files 766 passed | 1 skipped (767)", "Tests 7796 passed | 7 skipped (7803)". Matches impl-log.
- `pnpm build` — exit 0; route list includes `ƒ /missions` and the eight `/api/missions*` routes.
- `pnpm test:db` — not applicable (no server or SQL change).

### Acceptance criteria (slice A part)
- [ ] AC 1 — member opens the link, Done, sees Pending; withdraw. Evidence: `MissionCard.test.tsx` › "link: anchor with target=_blank, rel, host…", › "not claimed: Done button and the hint…", › "pending: Pending chip with icon and a Withdraw button", › "decided claim: status only, no Done again"; `missions-state.test.ts` › claimControl cases incl. the UTC+7 today edge; `missions-api.test.ts` › "close: POST without body; claim: POST, 201 { claim }; withdraw: DELETE /claims/mine"; `MyClaimsView.test.tsx` › "withdrawn claim shows Withdrawn, no Withdraw button". Happy path met. Manual `pnpm dev` walk-through (Approach 12) not run (impl-log follow-up). Refusal path partly fails, see Issue 1.
- [ ] AC 4 (member codes and nav) — nav: `nav.test.ts` › "missions nav entry (PTS-06)" (3 cases), `AppShellView.test.tsx` › "pointsOn: a /missions link…"; `AppShell.tsx:32` reads `usePointsGate().on`, which is false for `unknown` (`points-gate-state.ts:11`), so the entry is hidden while unknown or off. Met. Refusal codes: mapped and tested in `missions-errors.test.ts`, but the mapped text is not shown for `mission_closed` on a closed mission and `not_found` in the Open tab — FAILED, see Issue 1.
- [x] AC 5 (these views) — headings h1 (`MissionsView.tsx`) / sr-only h2 per panel / h3 per card; status chips are icon + text (`statusLabel`, `Pill`), reasons and "Your mission" are text; tabs use `TabBar`; Show more has `aria-expanded`; link accessible name includes "(opens in a new tab)"; 390 px: cards one column, `flex-wrap` rows, `min-w-0`, `break-words` / `break-all` on title and host. Evidence: `MissionsView.test.tsx`, `MissionCard.test.tsx`, code read. No visual run (no screenshots in the plan for slice A).
- [x] AC 2 (waiting line on Open only) — `MissionsView.test.tsx` › "manager with waiting 3: the line and the Manage tab count…", › "waiting 0 or null -> no line"; `missions-api.test.ts` reads `waiting` number and null.
- [x] SIM-169 security follow-up (links) — `MissionCard.tsx:88-104`: the link renders only as `<a href target="_blank" rel="noopener noreferrer">`, visible "Open link" + "on <host>", sr-only new-tab note; `linkHost()` (`missions-state.ts:122-130`) accepts only `https:` with a hostname, otherwise no anchor and no text. Tested: `MissionCard.test.tsx` › "a link that is not https is never rendered, not even as text", `missions-state.test.ts` › "linkHost…".
- Contract: `missions-api.ts` readers match the merged SIM-169 code (`src/lib/points/missions.ts`; `listMissions` returns `{ items, nextCursor, waiting }`, claim and withdraw return `{ claim: MyClaim }` from `readClaim`, `src/server/points/missions.ts:400-421`).

### Issues
#### Issue 1 — 🔴 blocker — correctness / AC 4 (refusal message lost)
- **Where**: `src/ui/missions/OpenMissionsTab.tsx:52-56` (with `:87-97`).
- **Expected**: a refused Done or Withdraw always shows its mapped text (plan Approach 8: "On reload actions it refreshes and shows the text"; AC 4 "Every refusal code shows a clear message").
- **Actual**: for a `reload` action the text is stored in `errors[item.id]` and the list is refreshed. The open list contains only `status = 'open'` missions (`src/server/points/missions-sql.ts:115`), so after a `mission_closed` caused by a closed mission, or a `not_found`, the card is no longer in `list.items`, the `MissionCard` unmounts and the text ("This mission is closed, full or past its due date. The list was refreshed." / "This mission is no longer available.") is never shown. `live` was cleared to "" at `:42`, so screen readers get nothing either, and focus falls to the body because the clicked button is removed.
- **Fix instruction**: in `act`, for `action.kind === "reload"` also put `action.text` in a tab-level message that survives the refresh: a visible `role="alert"` line rendered above the list in `OpenMissionsTab` (cleared on the next action), not only the per-card `errors` map. Keep the per-card text for cards that stay (full, past due, `already_claimed`). Add a test that proves it, e.g. extract the outcome logic to a pure helper in `missions-state.ts` / `missions-errors.ts` (given the action and whether the id is still in the refreshed items → where the text goes) or a markup test of the tab-level line. Copy stays in `copy/missions.ts`.

### Rules (CLAUDE.md)
- R1: no violations (`pnpm check:layers` green; page imports `@/ui` only; `src/ui/missions/**` imports `@/lib/*` and `src/ui/**`).
- D36: all new user-facing text in `src/ui/copy/missions.ts` and `shell.ts` (`nav.missions`); `pointsCopy.tab.notEvaluated` and `apiErrorMessage` reused.
- R3, R6, R7: not touched (UI only; no server change).
- R4: two out-of-plan files (`MissionListFrame.tsx`, `fixtures.ts`) are justified in impl-log; accepted. No High path changed.
- R5: checks green; new logic has tests, except the gap in Issue 1.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `OpenMissionsTab.tsx:65` adds a second `role="status"` region next to `MissionListFrame`'s "Showing n missions" status; one polite region per surface would be cleaner.
- `MissionCard.tsx:76-83`: the Show more button could carry `aria-controls` pointing at the description paragraph.
- `MissionsLoaded` (`MissionsPage.tsx:36`) calls `GET /api/missions` while the gate is still `unknown` or `off`; harmless (a `points_off` answer only calls `markOff`), but it is one extra call when points are off.

### Follow-ups (out of scope)
- If slice A ships as its own PR before slice B, a Manager sees "N claims are waiting for your decision" with no Manage tab to act on it; either keep slices in one merge (as the plan says) or hide the line while `MANAGE_TAB_READY` is false.
- Run the `pnpm dev` walk-through (Approach 12) and a 390 px look once slices B and C land.

Verdict: PASS
## Attempt 2 — slice A — 2026-12-09

Scope: slice A only, as in attempt 1. Slices B and C are not built and are not judged. Reviewed at HEAD 71978c74,
rework diff `4f0cd40b..HEAD` (src: `MissionCard.tsx`, `MissionNotice.tsx` (new), `MissionNotice.test.tsx` (new),
`MyClaimsView.tsx`, `OpenMissionsTab.tsx`, `missions-errors.ts`, `missions-errors.test.ts`).

### Checks (run by reviewer)
- `pnpm format:check`, `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "check-layers: 1958 files, no violations".
- `pnpm test` — exit 0, "Test Files 767 passed | 1 skipped (768)", "Tests 7800 passed | 7 skipped (7807)" (+4 tests vs attempt 1).
- `pnpm build` — exit 0, "Compiled successfully"; `ƒ /missions` and the eight `/api/missions*` routes listed.
- `pnpm test:db` — not applicable (no server or SQL change).

### Attempt 1 Issue 1 (refusal message lost) — fixed
- `missions-errors.ts:49-60` `refusalPlacement()`: a `reload` text goes to the tab-level notice, an `inline` text to its
  card. Tested: `missions-errors.test.ts` › "a reload text goes to the tab-level notice only…" (`mission_closed`,
  `not_found`, `claim_not_pending`), › "an inline text stays on its card".
- `MissionNotice.tsx`: visible `<p role="alert" tabIndex={-1}>`, focused in an effect when the text appears or changes,
  nothing when null. Tested: `MissionNotice.test.tsx` › "renders a focusable role=alert line, nothing when null".
- Open tab: `OpenMissionsTab.tsx` keeps `notice` in tab state, rendered above `MissionListFrame`, so it survives the
  refresh even when the card leaves `list.items`; `setNotice(null)` at the start of each action (cleared on next action).
- My claims: same pattern (`MyClaimsTab` state + `setNotice(null)` per withdraw; `MyClaimsView` renders the notice above
  the frame). Tested: `MissionNotice.test.tsx` › "My claims shows the notice above the list even when the list is empty".
- Copy unchanged and still from `copy/missions.ts` / `apiErrorMessage` (D36).

### Nits from attempt 1
- One polite region on the Open tab: the separate sr-only `role="status"` is gone; the success text (`live`) is now
  the frame's `liveText`, falling back to "Showing n missions". Done.
- `aria-controls` on Show more pointing at the description (`useId`). Done.
- Extra `GET /api/missions` while the gate is unknown/off: not done, recorded in impl-log as a follow-up. Accepted.

### Acceptance criteria (slice A part)
- [x] AC 1 — happy path as in attempt 1; refusal path now shows its text (above).
- [x] AC 4 (member codes and nav) — nav as in attempt 1; every member refusal code now shows its mapped text, inline or
  in the notice.
- [x] AC 5 (these views) — as in attempt 1, plus the alert line and `aria-controls`.
- [x] AC 2 (waiting line on Open only) — unchanged.
- [x] SIM-169 links follow-up — unchanged.

### Scope and rules
- R4: the one new file `MissionNotice.tsx` (+ its test) is named in impl-log Rework 1 and is the fix the review asked
  for; no other new files, no High path. R1: green. R3/R6/R7: not touched. R5: checks green, new logic tested.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- Clearing the notice on the next action and keeping it after the refresh are hook-state behaviour shown only by code
  read (no hook test); the pure placement and the markup are tested.
- A reload refusal on a card that stays in the list (full, past due, `already_claimed`) now shows only in the top
  notice, not on the card; acceptable since the notice takes focus, but the card no longer says which mission.

### Follow-ups (out of scope)
- From attempt 1: hide the waiting line while `MANAGE_TAB_READY` is false if slice A ships alone; `pnpm dev`
  walk-through and 390 px look after slices B and C; skip the open-list fetch while the gate is unknown/off.

## Attempt 1 — slice B — 2026-12-10
Verdict: REWORK

Scope: slice B only (plan "Split proposal" → Slice B: Approach 6 and 9, Manage tab; AC 2 and the form and close codes
of AC 4; AC 5 for these views). Slice C (bulk decide, the "Review N claims" expander, AC 3) is not built and is not
judged. Reviewed at HEAD fb7f472f on `ticket/SIM-170`, diff `5d3c63a2..HEAD` (13 src files, 2 work files).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0. `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1965 files, no violations".
- `pnpm test` — exit 0, "Test Files 770 passed | 1 skipped (771)", "Tests 7831 passed | 7 skipped (7838)". Matches impl-log.
- `pnpm build` — exit 0; `/missions` and the `/api/missions*` routes listed.
- `pnpm test:db` — not applicable (no server or SQL change).

### Acceptance criteria (slice B part)
- [x] AC 2 — create, edit, close, waiting count. `mission-form.test.ts` (draft → body via SIM-169 `validateMissionCreate`, NFC title, reward/cap, link https, maxClaimants bounds, UTC+7 due date, description counter, `toEditBody` partial diff and `{}` = no request, unchanged over-cap reward and past due date accepted on edit); `MissionFormDialog.test.tsx` › "create: every field labelled…", › "edit: title, initial values and the reward hint…"; `ManageView.test.tsx` › "open mission: Edit and Close…", › "closed mission: chip Closed, neither Edit nor Close", › "pendingCount 3 renders '3 waiting'…", › "another creator's mission (Admin view)…". Edit/Close only when `status === "open" && canManage` (`ManageView.tsx:118`; `canManage` is SIM-169's creator-or-Admin flag). The "unchanged reward / past due date" choice matches the server: `editMission` checks the cap only when `rewardPoints` is sent (`src/server/points/missions.ts:315`), and `toEditBody` omits unchanged keys. Cap source matches: `limits().perGrantCap` = admin/manager grant cap = `missionRewardCap`. Manual Manager walk-through not run (impl-log follow-up).
- [x] AC 4 (form and close codes) — `missions-errors.test.ts` › formErrorAction (each `MissionField`, no field → general, `invalid_points`, `grant_limit` with `cap` 50 → "Up to 50 points per mission" and without cap → fallback, `mission_closed`/`not_found` → reload, `no_linked_member`/`not_allowed`/`invalid_request` inline, `points_off`), › closeErrorAction. Reload texts close the dialog and go to the slice A `MissionNotice` above the Manage list (`ManageView.tsx:179-188`, `:47`); `ManageView.test.tsx` › "a reload notice renders as an alert even with an empty list".
- [x] Manage tab only for Manager+ — `missionsTabsFor` (`missions-state.ts:22`) and `resolveMissionsTab` (a User's `?tab=manage` → Open); `missions-state.test.ts` (user no, manager/admin yes). Super-admin: no New mission button, note instead (test).
- [ ] AC 5 (these views) — labels (wrapping `<label>`), `aria-invalid` + `aria-describedby`, native `<dialog>`, h2/h3, Open/Closed chips with icon + text, Edit/Close accessible names include the title, `flex-wrap`/`min-w-0`/`break-words` for 390 px: met. Error feedback after submit: FAILED, see Issue 1.

### Issues
#### Issue 1 — 🔴 blocker — a11y / AC 5 (field error is silent)
- **Where**: `src/ui/missions/MissionFormDialog.tsx:218-221` and `:239`; `FieldError` at `:43-49`.
- **Expected**: after a refused submit (client check or a server 422 with a field), a keyboard or screen-reader user learns which field is wrong, as the other points dialogs do (their errors go to the `role="alert"` line).
- **Actual**: the error is a plain `<p>` under the field, with no live region, and focus stays on the submit button. Nothing is announced. In the `scrollable` dialog at 390 px the invalid field (e.g. reward, or title) can be scrolled out of view, so sighted users may not see it either. Fields have no `required`, so the browser does not help.
- **Fix instruction**: when a field error is set (both the `validateMissionDraft` branch and the `formErrorAction` field branch), move focus to that field's input: keep a ref per field (`DialogField`/`DialogTextarea` accept `ref`) and focus it after the state update (e.g. a `useEffect` on `errors`, or `requestAnimationFrame`). The existing `aria-invalid` + `aria-describedby` then reads the error. Add a test of the pure part (e.g. a small `firstErrorField(errors)` helper in form order, or assert the focus target choice); a markup test cannot see focus.

### Rules (CLAUDE.md)
- R1: UI imports only `@/lib/**` and `../` ui modules; `check:layers` clean. D36: all new strings in `src/ui/copy/missions.ts`. R3, R7: no change. R4: only slice B plan files. R5: new logic has tests. No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- Validation order: reward is checked before the shared validator, so an empty form reports the reward (4th field) first and only one error shows at a time. This follows plan Approach 6 step 1 but not the plan's test row "empty draft → title error"; the impl-log does not mention it. Consider checking in form order (title, description, link, reward, max, due) — it pairs well with Issue 1's focus move.
- If `limits()` fails (not `points_off`), the dialog stays with submit disabled and only Cancel works (`MissionFormDialog.tsx:206`). A Retry, or allowing submit without the client cap check (the server still checks), would avoid the dead end.
- `formErrorAction` maps `not_allowed` to the generic "This action is not allowed." while `closeErrorAction` uses `missionsCopy.errors.notAllowed`; use the mission copy for both.
- After a successful Close the focused Close button disappears (the mission is now closed), so focus falls back to the page body; the polite "Mission closed." is announced. Consider focusing the card heading or the Manage heading.

### Follow-ups (out of scope)
- Hook-level tests for the dialog submit flows (impl-log follow-up).
- Manual Manager walk-through at 390 px in `pnpm dev` (plan Approach 12), before the final PR.

## Attempt 2 — slice B — 2026-12-10
Verdict: PASS

Scope: slice B rework only, diff `48da8e07..HEAD` (HEAD c41669e2; 8 src files, 2 work files). Slice C (bulk decide,
AC 3) is not built and is not judged.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0. `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1965 files, no violations".
- `pnpm test` — exit 0, "Test Files 770 passed | 1 skipped (771)", "Tests 7832 passed | 7 skipped (7839)". Matches impl-log.
- `pnpm build` — exit 0, run at HEAD after the last edit; `/api/missions*` routes listed.
- `pnpm test:db` — not applicable (no server or SQL change).

### Acceptance criteria (slice B part)
- [x] AC 2 — unchanged from Attempt 1; `mission-form.test.ts` still green after the validator reorder (cap, edit-unchanged-reward and past-due cases at `:41`, `:75`).
- [x] AC 4 (form and close codes) — `formErrorAction` `not_allowed` now uses `missionsCopy.errors.notAllowed` (`missions-errors.ts:100`; test `missions-errors.test.ts` › formErrorAction).
- [x] Manage tab only for Manager+ — unchanged.
- [x] AC 5 (these views) — Issue 1 fixed: both refusal paths go through `fail()` (`MissionFormDialog.tsx:252-256`; client check `:263-265`, server 422 field `:283`), which sets `focus = {field: firstErrorField(errs), seq+1}`; the view focuses `refs[field]` in an effect keyed on `seq` (`:76-80`), so the existing `aria-invalid` + `aria-describedby` are read. Every field has a ref (`DialogField` already took `ComponentPropsWithRef<"input">`; `DialogTextarea` widened). Inputs are not disabled while submitting, and `setSubmitting(false)` batches with `fail`, so focus() is not blocked. Pure helper tested: `mission-form.test.ts` › firstErrorField (empty → null, form order picks reward over dueDate, title over link/dueDate).

### Issues
None.

### Nits from Attempt 1 — verified
- a. Form order: shared validator first with stand-ins (reward 1, max null); empty draft → title (test updated, plus `reward: ""` → reward and bad link before reward). Out-of-range reward (0, 1001) still falls through to the cap check / reward fallback as before.
- b. Limits failure (not points off): `role="alert"` line with "Try again" (`Button` defaults to `type="button"`, so no submit); retry re-runs the effect via `limitsTry`. Copy in `copy/missions.ts`.
- c. Fixed (see AC 4).
- d. After a successful Close, `ManageTab` bumps `headingFocus` and focuses the Manage h2 (`tabIndex=-1`, `ManageView.tsx:52`, `:168-173`, `:251-254`); only on Close, not create/edit (whose trigger buttons still exist).

### Rules (CLAUDE.md)
- R1 clean (`check:layers`). D36: new strings in `src/ui/copy/missions.ts`. R4: one out-of-plan file, `src/ui/EntityFormDialog.tsx`, justified in impl-log ("Rework — slice B"): type-only widening of `DialogTextarea` props to `ComponentPropsWithRef<"textarea">`; other callers (ReportDialog, ReverseRowPanel, GrantPointsDialog, kit.test) unaffected; not a High path. R5: new pure logic tested. No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- With a valid title but both a non-numeric reward and a shared-validator error later in the form (e.g. reward "abc" + bad due date), the due date is reported first, because a bad reward is stood in by 1. Only one error shows at a time, so this is cosmetic.
- The focus effect in `MissionFormDialogView` depends only on `focus?.seq` (deliberate; no ESLint in this repo).

### Follow-ups (out of scope)
- Hook-level tests for the focus move, limits retry and Close heading focus (impl-log follow-up).
- Manual Manager walk-through at 390 px in `pnpm dev` (plan Approach 12), before the final PR.

## Attempt 1 — slice C — 2026-12-10
Verdict: PASS

Scope: slice C (bulk decide), diff `e31f237a..HEAD` (HEAD effc9a68; 12 src files, 2 work files), plus the whole
ticket's acceptance criteria against `origin/main...HEAD`. Line 1 of this file is the overall ticket verdict
(slices A, B and C all PASS).

### Checks (run by reviewer, at effc9a68)
- `pnpm format:check` — exit 0. `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1970 files, no violations".
- `pnpm test` — exit 0, "Test Files 772 passed | 1 skipped (773)", "Tests 7860 passed | 7 skipped (7867)". Matches impl-log.
- `pnpm build` — exit 0; `/missions` and `/api/missions*` routes listed.
- `pnpm test:db` — not applicable (no server or SQL change in the ticket).

### Acceptance criteria (whole ticket)
- [x] AC 1 — slice A, PASS in Attempt 2 — slice A; unchanged by slice C.
- [x] AC 2 — slice B, PASS in Attempt 2 — slice B; Manage cards now also carry the "Review N claims" expander (`ManageView.tsx:154`), test `ManageView.test.tsx` › expander cases.
- [x] AC 3 — bulk approve/reject on the selection, skipped claims with reasons:
  - Body `{ decision, claimIds: [...selected], note }` (`MissionClaimsPanel.tsx` submit), matches `DecideBody` / `validateDecideBody` (note blank → null, else `pointsReason`, same rule as the server); `missions-api.test.ts` › "decide: body …; report read; a skipped code missing -> internal".
  - Selection: native checkboxes, Select all = first 100 (`selectAllIds`), unchecked boxes disabled at 100 (`:95`) so the body never exceeds `DECIDE_MAX_IDS`; after a report decided ids leave, skipped ones stay (`:247`), and every reload prunes ids no longer pending (`pruneSelection`). Tests `missions-state.test.ts` › selectAllIds / pruneSelection; `MissionClaimsPanel.test.tsx` › cap note, disabled at 100, 0 selected → no bar + empty `role=status`, 2 selected.
  - Result: `decideSummary` uses the pre-send name snapshot, counts replays as done, `over_budget` shows `remaining`, unknown code/id fall back, alert when nothing done (`missions-state.test.ts` › decideSummary, 5 cases). `DecideResult` heading `tabIndex=-1` focused after a report (`:251`), `role` status/alert, skipped table with caption and Member/Reason columns (`DecideResult.test.tsx`, 4 cases).
  - Reloads: detail reloads after every report and after a `written` error; `onChanged` refreshes the Manage list and the page's open list (`waiting`) (`ManageView.tsx:251`). The detail reload keeps rows (no loading state), so the result panel stays.
- [x] AC 4 — decide codes: every refusal `decideClaims` / the route can return is mapped by `settleDecide` (`missions-errors.ts:137`): `invalid_reason` → at the note; `not_allowed`, `not_found` → inline, nothing written; `invalid_request` and the wrapper codes → `apiErrorMessage`; `points_off` → `markOff()` after the dialog closes; no status / 5xx → written, lists refresh (R7 re-send note). Every `MissionSkipCode` (`not_found`, `not_pending`, `own_claim`, `member_not_assignable`, `over_budget`) has its reason copy. Tests `missions-errors.test.ts` › settleDecide (5 cases). Nav hidden while points off: slice A.
- [x] AC 5 (slice C views) — native checkboxes labelled "Select <name>"; action bar is a labelled `role=group`, `flex-wrap`, sticky; skipped table in `overflow-x-auto`; names `break-words`/`min-w-0`; expander has `aria-expanded`/`aria-controls`; over-budget and note errors are text, not colour only; dialog is `EntityFormDialog` (native dialog), note error linked by `aria-describedby`. 390 px is verified from markup only: the manual walk-through (plan Approach 12) is still not done, see Follow-ups.

### Issues
#### Issue 1 — 🟡 should-fix — result lost for a mission past the first Manage page
- **Where**: `src/ui/missions/ManageView.tsx:251-254` with `useMissionPages.ts` `refresh()` (replaces items with page 1).
- **Expected**: after a decision on a mission loaded via "Load more" (Manage list > 20 missions, newest first, closed ones included), the panel and the result with skipped reasons stay on screen and focus stays on the result heading.
- **Actual**: `onClaimsChanged` calls `refresh()`, which keeps only the first 20 items; the card unmounts with its `MissionClaimsPanel`, so the result (and focus) is lost. The decision itself is applied. This follows the plan's refresh design (Approach 7), so it does not block.
- **Fix instruction** (follow-up or a small rework if Ming wants it): have `refresh()` keep loaded items beyond the first page (merge page 1 into the current items by id), or on a decide refresh only `waiting` and patch the one item's `pendingCount`.

### Rules (CLAUDE.md)
- R1 clean (`check:layers`): ui imports only `@/lib/*` and `src/ui/**`. D36: all new strings in `src/ui/copy/missions.ts`. R4: only planned files (no out-of-plan file in slice C; no High path in the ticket). R5: new pure logic (`selectAllIds`, `pruneSelection`, `totalPoints`, `decideSummary`, `settleDecide`) tested; panel/dialog/result markup tested. No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- If the detail load fails while claims are selected, the action bar still shows "N selected" with Approve/Reject beside the error.
- Detail-load `points_off` calls `markOff()` before `setLoaded` (`MissionClaimsPanel.tsx:180`); harmless, but the plan says after.
- The note hint is not linked by `aria-describedby` (only the error is).
- Plan test row says "0 selected → buttons disabled and bar hidden"; built as hidden with an empty `role=status` (impl-log note). Fine.

### Follow-ups (out of scope)
- Issue 1 if not fixed now.
- Hook-level tests for the submit flow, selection after a report and the result-heading focus (impl-log follow-up).
- Manual Member and Manager walk-through in `pnpm dev`, including 390 px and a real over-budget skip (plan Approach 12): carry it in the PR body; needs a signed-in Identity session.
