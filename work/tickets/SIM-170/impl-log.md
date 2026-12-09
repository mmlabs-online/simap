
## Attempt 1 — slice A (shell, client and member side)

### Files touched
- `src/lib/nav.ts`: `missions` NavId, `needsPoints`, `MISSIONS_PATH`, `navItemsFor(tier, { pointsOn })`. Required because: nav entry only while points are on.
- `src/lib/nav.test.ts`, `src/lib/icons.test.ts`, `src/ui/copy/copy.test.ts`, `src/ui/AppShellView.test.tsx`: new cases / `pointsOn: true` so the Missions entry is covered.
- `src/lib/icons.ts`: `flag`, `open_in_new`, `schedule`.
- `src/ui/copy/shell.ts` (`nav.missions`), `src/ui/AppShellView.tsx` (`pointsOn` prop), `src/ui/AppShell.tsx` (reads `usePointsGate().on`).
- `src/ui/copy/missions.ts`, `src/ui/index.ts`, `src/app/(app)/missions/page.tsx`.
- `src/ui/missions/`: `missions-api.ts` (all ten methods), `missions-errors.ts` (claim and withdraw maps only), `missions-state.ts` (tabs, claimControl, formats, `linkHost`), `useMissionPages.ts`, `MissionsPage.tsx`, `MissionsView.tsx`, `MissionCard.tsx`, `OpenMissionsTab.tsx`, `MyClaimsView.tsx`, plus tests `missions-api`, `missions-errors`, `missions-state`, `MissionsView`, `MissionCard`, `MyClaimsView`.

### SIM-169 security follow-up (mission links)
- The link renders only as `<a href target="_blank" rel="noopener noreferrer">`, with the visible text "Open link", the host ("on forms.example.com") inside the anchor, and an sr-only "(opens in a new tab)" so the accessible name says so.
- `linkHost()` accepts only an `https:` URL; any other value renders no anchor and no text, so the link is never used outside an href. Tested (incl. `javascript:`).

### Tests added
nav (3), AppShellView (1), missions-api, missions-errors, missions-state, MissionsView, MissionCard, MyClaimsView. Not in slice A (later slices): mission-form, ManageView, MissionFormDialog, MissionClaimsPanel, DecideResult, form/close/decide error maps, decideSummary, selection helpers.

### Check results
- `pnpm format` run; `pnpm format:check`: exit 0.
- `pnpm typecheck`: exit 0. `pnpm check:layers`: "1956 files, no violations".
- `pnpm test`: Test Files 766 passed | 1 skipped; Tests 7796 passed | 7 skipped.
- `pnpm build`: exit 0 (no `/missions` page line grepped by name, build succeeded with route types generated).
- Screenshots: the plan lists none for slice A; none taken.

### Differences from the plan / merged SIM-169 code
- The merged contract matches the plan (list `waiting`, `{ claim }` for claim and withdraw, `field` on `invalid_mission`). No contract difference found.
- `MissionsTab` Manage is hidden by `MANAGE_TAB_READY = false` in `missions-state.ts` (slice B flips it); `missionsTabsFor` takes it as an optional third argument for tests.
- `useMissionPages` is generic on the page type (`P extends PointsPage<{ id }>`) so item types infer; the no-literals test rejects `Promise<...>` text in components, so `OpenMissionsTab` derives its list type from the hook.

### Out-of-plan files
- `src/ui/missions/MissionListFrame.tsx`: shared loading / error / empty / Load more frame used by Open and My claims (avoids duplicating it).
- `src/ui/missions/fixtures.ts`: test fixtures shared by the missions tests.

### Follow-ups
- Slice B flips `MANAGE_TAB_READY`; the Manage tab count in `MissionsView` is already wired and tested.
- `pnpm dev` manual walk-through (Approach 12) not run in slice A.

### Scope self-check
Only plan slice A files plus the two small out-of-plan helpers above. Not committed.

## Rework 1
Fixed review Issue 1 (refusal text lost on reload) and three nits.
- `missions-errors.ts`: `refusalPlacement()` sends a reload text to a tab-level notice only, an inline text to its card.
- New `MissionNotice.tsx`: visible `role="alert"` line above the list, `tabIndex=-1`, takes focus when it appears or changes; cleared on the next action. Used in `OpenMissionsTab.tsx` and in `MyClaimsView.tsx` (`notice` prop, same pattern for withdraw).
- Nits: one `role="status"` on the Open tab (the action message is passed as the frame's `liveText`); `aria-controls` on Show more (`MissionCard.tsx`). Not done: skipping the open fetch while the gate is unknown/off (would change the hook contract; left as follow-up).
- Tests: `missions-errors.test.ts` (refusalPlacement), new `MissionNotice.test.tsx` (alert markup, My claims notice with an empty list).
- Checks: format:check, typecheck, check:layers, test, build all exit 0. Not committed.

## Attempt 1 — slice B (manage, create, edit and close)

### Files touched
- `src/ui/missions/missions-state.ts`: `MANAGE_TAB_READY = true`. Required because: the Manage tab shows for Manager+ (not Users).
- `src/ui/missions/MissionsPage.tsx`: renders `ManageTab` on the manage tab. Required because: the tab needs a panel.
- `src/ui/copy/missions.ts`: `manage`, `form`, `closeDialog` copy and two error texts (D36).
- `src/ui/missions/missions-errors.ts`: `formErrorAction` (field errors, cap text from the 422 `cap`, reload on `mission_closed`/`not_found`), `closeErrorAction`. Reload texts go through the slice A `refusalPlacement` notice pattern (`MissionNotice` above the Manage list).
- New: `mission-form.ts` (draft, `validateMissionDraft` reusing SIM-169 `validateMissionCreate`, `toEditBody`, `descriptionLength`), `ManageView.tsx` (pure `ManageView` plus connected `ManageTab`), `MissionFormDialog.tsx` (view plus connected, loads the per-grant cap via `limits()`), `CloseMissionDialog.tsx` (confirm).
- Tests: `mission-form.test.ts`, `ManageView.test.tsx`, `MissionFormDialog.test.tsx` (also covers the close dialog view), `missions-errors.test.ts` (form and close maps), `missions-state.test.ts` (Manage tab default).

### Notes
- An edit that leaves the reward or an already-past due date unchanged is not held to the cap or to "today" (`validateMissionDraft(..., original)`); the due date input `min` follows the same rule. Unchanged edit sends no request and closes.
- The link input is `type="text"` (not `url`) so our own https message shows instead of the browser bubble.
- Not in slice B: the "Review N claims" expander and bulk decide (slice C). The "N waiting" text shows on Manage cards.

### Check results
- `pnpm format` run; `format:check` exit 0; `typecheck` exit 0; `check:layers` "1965 files, no violations"; `build` exit 0.
- `pnpm test`: Test Files 770 passed | 1 skipped; Tests 7831 passed | 7 skipped (+31 vs slice A rework).

### Out-of-plan files / follow-ups
- None out of plan. No hook-level tests for the dialogs' submit flows (pure parts and markup are tested). Manual `pnpm dev` walk-through still pending.

### Scope self-check
Only slice B files. Not committed.

## Rework — slice B
Fixed review Issue 1 (blocker) and the four nits.
- Focus on field error: `firstErrorField` + `FIELD_ORDER` (pure, `mission-form.ts`, tested). `MissionFormDialogView` keeps a ref per field and focuses the first errored field when a new `focus` request arrives (client check and server 422 field both go through `fail()`).
- Nit a: `validateMissionDraft` runs the shared validator first (bad reward/max stood in by valid values), then reward, cap, max format; empty draft now reports title. Test row updated.
- Nit b: limits failure shows an alert with "Try again" (re-runs the request) instead of a stuck disabled submit.
- Nit c: `formErrorAction` maps `not_allowed` to `missionsCopy.errors.notAllowed` (test updated).
- Nit d: after a successful Close, `ManageTab` focuses the Manage h2 (`tabIndex=-1`, `headingRef`).
- Out-of-plan files: `src/ui/EntityFormDialog.tsx` (`DialogTextarea` props type to `ComponentPropsWithRef<"textarea">` so `ref` is accepted; type-only).
- Checks: format:check exit 0; typecheck exit 0; check:layers "1965 files, no violations"; test "Test Files 770 passed | 1 skipped (771), Tests 7832 passed | 7 skipped (7839)"; build exit 0 (run before the final one-case errors edit; typecheck/test re-run after). One earlier full test run showed a flaky `verify.test.ts` failure that passed on rerun.
- Follow-up: the focus move and retry are not covered by hook-level tests (markup tests cannot see focus).

## Attempt 1 — slice C (bulk decide)

### Files touched
- `src/ui/copy/missions.ts`: `manage.review/reviewLabel/hideClaims`, `claims`, `decide`, `result` copy (D36).
- `src/ui/missions/missions-state.ts`: `selectAllIds` (cap `DECIDE_MAX_IDS`), `pruneSelection`, `totalPoints`, `decideSummary` (names from the pre-send snapshot, replay counts as done, `over_budget` shows points left, unknown code and unknown id fall back, tone alert when nothing done).
- `src/ui/missions/missions-errors.ts`: `settleDecide` (report / points-off / error with `field: "note"` for `invalid_reason`; `written` true on no status or >= 500 so the lists refresh, R7 re-send note).
- New: `MissionClaimsPanel.tsx` (pure `MissionClaimsPanelView` + connected panel: detail load, selection, decide dialog, result, reload, prune, refresh of manage and open lists), `DecideDialog.tsx` (pure; note with counter, total points, Manager budget line from `limits()`, over-budget warning), `DecideResult.tsx` (pure; heading `tabIndex=-1`, `role=status`/`alert`, skipped table with member and reason).
- `src/ui/missions/ManageView.tsx`: per-card "Review N claims" expander (`aria-expanded`, `aria-controls`; stays for a closed mission and while open), `onClaimsChanged` prop wired in `ManageTab` to `refresh()` + `onChanged()`.
- Tests: `missions-state.test.ts` (selectAllIds, pruneSelection, totalPoints, decideSummary), `missions-errors.test.ts` (settleDecide), new `DecideResult.test.tsx`, `MissionClaimsPanel.test.tsx` (panel view and DecideDialog markup), `ManageView.test.tsx` (expander). `missions-api.test.ts` already had the decide case (slice A).

### Notes
- Focus: after a report, `DecideResult`'s h4 takes focus (same heading-ref pattern as `BulkResult` and slice B's Manage heading). Skipped claims stay selected; decided ones leave the selection; the detail reloads after every response; an error with `written` reloads too.
- Plan inconsistency: the test row says "0 selected: buttons disabled and the bar hidden". Built as hidden (no buttons), with an always-present empty `role="status"` so the "N selected" change is announced.
- "Select all" is capped at 100; unchecked boxes disable at 100 selected so the body never exceeds the API limit.
- `points_off` calls `markOff()` after the dialog state is cleared.
- The budget line shows only for a Manager (`monthlyBudget` not null); a failed `limits()` leaves the check to the server.

### Screenshots / manual walk-through
Not taken. The plan lists no screenshots (only the manual walk-through, Approach 12), and the routes need a signed-in Identity session plus a DB with points on and a Manager and Users; a signed-in session cannot be faked here without guessing at Identity. The manual walk-through (including 390 px) is still pending for Ming.

### Check results
- `pnpm format` run; `format:check` exit 0; `typecheck` exit 0; `check:layers` "1970 files, no violations"; `build` exit 0.
- `pnpm test`: Tests 7860 passed | 7 skipped (7867) (+28 vs slice B rework).

### Out-of-plan files / follow-ups
- None out of plan. No hook-level tests for the panel's submit flow or the focus move (pure parts and markup are tested).

### Scope self-check
Only slice C files. Not committed.
