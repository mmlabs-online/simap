## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (route types generated, tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 2029 files, no violations".
- `pnpm test` — exit 0, "Test Files 792 passed | 1 skipped (793); Tests 8073 passed | 7 skipped (8080)". Matches impl-log.
- `pnpm build` — exit 0, "Compiled successfully".
- `pnpm test:db` — CI-only; this ticket has no server, query or migration change.

### Acceptance criteria
- [x] The dialog opens from all four entry points and sends Thanks with a reason — evidence: Thank buttons render on Members rows (`MembersView.test.tsx` › "a non-manager gets the actions column with only Thank on active other members", "with both, Thank comes before the manager buttons"), the Online card (`WhosHere.test.tsx` › "a Thank button sits beside the row button, never inside it"), seat detail (`SeatDetailPanel.test.tsx` › "shows Thank beside the occupant of another member's seat") and chat (`RoomChat.test.tsx` › "shows Thank in the header of another author's first message only"); hide rules in `can-thank.test.ts` (6 cases) and the hidden cases in each file. Each surface passes the member id the POST expects: `WhosHere.tsx:105` (`row.memberId`), `RoomChat.tsx:142` (`author.memberId`), `SeatDetailPanel.tsx:91` (`seat.occupant.id`), `MembersView.tsx:261` (`m.id`). The dialog is mounted at page level, outside the seat dialog's subtree (`CheckinPage.tsx:802`, `SeatsPage.tsx:227`, `MembersPage.tsx:109`). Send: `kudos-api.test.ts` › "send posts exactly {memberId, reason, requestId}; 201 and 200 are ok". The request id follows `nextRequestId`/`submitOutcome` (same id kept after an unknown outcome, D168). No unit test clicks a Thank button and checks `open` receives `{id, displayName}` (plan's AC1 row says each would), see Nits. Manual `pnpm dev` pass not run (no Identity session here), see Follow-ups.
- [x] Remaining budget shows and updates after a send; `kudos_budget`, `self_kudos`, `kudos_pair_limit` show clear messages — evidence: `ThanksDialog.test.tsx` › "summary: left, points and reset, linked to submit", "budget 0 disables submit and says so", "sent state: status line, updated summary, no textarea, no Cancel, Close"; `thanks-form.test.ts` › "budgetLoaded, submit, sendOk replaces the budget and sets sent", "a refusal updates the remaining and keeps the reason text"; `kudos-errors.test.ts` › one case per code incl. pair limit with and without `cap`; `kudos-api.test.ts` › "copies cap and remaining from kudos refusals".
- [x] Kudos appear in both members' history with the reason — evidence: recipient `HistoryList.test.tsx` › "HistoryList kudos row › shows Kudos, the reason and From Lan"; sender `SentKudosList.test.tsx` › "heading, rows with To, reason and the UTC+7 date, no amount", "a null name reads as a former member"; slot `PointsTabView.test.tsx` › "renders the sent slot after the History card"; wiring `PointsTab.tsx` `sent={<SentKudosCard />}`.
- [x] Keyboard-operable, labelled, usable at 390 px — evidence: `ThanksButton.test.tsx` (aria-label "Thank Lan", `type="button"`, 44 px `size-control` icon box, inline `before:h-control` target); `ThanksDialog.test.tsx` › "textarea is labelled with a hint; the counter is aria-hidden", "error is an alert", sent line `role="status"`; native buttons only, no nested buttons (WhosHere test). Dialog is `EntityFormDialog` (native modal, focus return). 390 px and the nested Esc case (Thanks over seat detail) verified from markup only; the manual walk is still open, see Follow-ups.

### Scope
All changed source files are in the plan's file list; `ticket.md` and the work files are workflow edits. No High path touched; no server, route or migration change. Deviation recorded in impl-log (kudosNote wording "seat details" to avoid an HTML-escaped apostrophe) is a copy-only change within the plan's Q6 default.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui/kudos/**` imports only `@/lib/**` and ui files, `can-thank.ts` is pure lib, check:layers green. R3: the reason goes only into the POST body (`kudos-api.ts`), no logging. R7: no new route; the UI does not retry a send itself. D36: copy in `src/ui/copy/kudos.ts`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- The plan's AC1 row says each entry-point test "also asserts `onOpen` receives `{id, displayName}`"; none does (all four use `open: () => {}`). The ids were checked by reading the code (lines above). A `WhosHere`-style direct-call test like `JukeboxOverlay.test.tsx:28-34` would pin it for at least the Online card.
- `useThanks.tsx`: `viewerId` is not reset when `gate.on` turns off or `api` changes (org switch while the page stays mounted), so for a moment the old org's id hides/shows Thank wrongly until `viewer()` answers; the server still refuses `self_kudos`. Resetting `setViewerId(null)` in the effect cleanup would close it.
- After a `kudos_budget` refusal the dialog shows "You have no thanks left this week." twice (the alert and the summary's no-budget clause, `ThanksDialog.tsx` summary text). Harmless.
- If the budget GET fails with a non-`points_off` code, the dialog shows the error with submit disabled and no retry; Cancel and reopen works.
- The inline chat button's touch target is 44 px tall by 32 px wide, the same as Unsend (`MessageActions.tsx:35-36` explains why); the plan's "44 px" wording means the height.

### Follow-ups (out of scope)
- Manual `pnpm dev` walk (plan AC1/AC4): send once from Members, Online, seat detail on the check-in map and Rooms → seat list, and chat; at 390 px check Tab reach, Enter opens, Esc closes only the Thanks dialog when opened from the seat detail, and focus returns to the Thank button. Carry this in the PR body; needs a signed-in Identity session with two members and points on.
