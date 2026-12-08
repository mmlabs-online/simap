# Review — BUG-021

## Attempt 1 — 2026-12-08
Verdict: PASS

Reviewed implementation commit 7605bfce (diff `origin/main...HEAD`, BUG-021 files only; SIM-150 ticket and board rows on the branch are not part of this review).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1687 files, no violations"
- `pnpm test` — exit 0, "Test Files 671 passed | 1 skipped (672); Tests 6953 passed | 7 skipped (6960)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only; no DB or server change in this ticket.
- Regression re-run by reviewer: `origin/main` source (git archive into a scratch dir) + the branch's `src/ui/roomlayout/RoomMap.test.tsx` → `npx vitest run src/ui/roomlayout/RoomMap.test.tsx`: exit 1, "Tests 3 failed | 17 passed (20)". Failing: "map actions render next to Capture in the export row", "without mapActions the row holds only Capture", "is a labelled button when exportName is set". On the branch all 20 pass.

### Acceptance criteria
- [x] Regression test fails on `main`, passes after — evidence: reviewer run above; `RoomMap.test.tsx` › "map actions render next to Capture in the export row" asserts Capture and the action button are siblings in the `sm:flex-row` row and that "Export PNG" is absent. impl-log records 3 failed / 17 passed before the fix.
- [x] "Back to my seat" next to "Capture" under the map while checked in and away; same handler; hidden wherever hidden before — evidence: `src/ui/checkin/CheckinPage.tsx:511-529` uses the unchanged condition `steer && showBackToSeat({ my, shownRoomId: roomId, checkoutShown: flow.button.action.kind === "checkout", away })`, same `backToSeat` handler (l.372), same `aria-label={movementCopy.backToSeatLabel}`; `RoomMap.tsx:620` renders `mapActions` right after Capture; tests "map actions are absent without exportName and while the atlas loads", `RoomMapSection.test.tsx` › "passes mapActions to RoomMap"; `CheckinButton.test.tsx` › "Check out slot never renders Back to my seat". The extra gating by the export row (`exportName` set and not fitting, `RoomMap.tsx:605`) is the documented plan assumption; `exportName={shownCode ?? undefined}` so the button needs a resolved room code, which the away state already implies.
- [x] Export button reads "Capture", still downloads `<room code>.png`, failure alert kept — evidence: `src/ui/copy/roomlayout.ts:15` `capture: "Capture"`; `RoomMap.tsx:609-621` onClick/`downloadRoomPng` and `exportFailed` alert unchanged; test "is a labelled button when exportName is set"; no remaining `exportPng` copy or "Export PNG" text in `src`/`docs` (grep).
- [x] "Check out" stays in its slot; 390 px row has no overlap/wrap problem — evidence: `CheckinButton.tsx` only loses the Back block, Check out button untouched; `CheckinView` untouched; row `flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center` stacks below sm, Back button `w-full sm:w-auto`. Visual check at 390 px is in Ming verification.
- [x] Spec PRE-09 and decisions updated — evidence: `docs/spec-v1.md:1576` and `:2480` amended to "beside the map's Capture button"; `work/decisions.md` D169 quotes Ming.
- [x] All checks pass — see Checks.

Ming verification after merge (carried to the PR, from plan.md):
- Local `pnpm dev` or staging, desktop and a 390 px window: check in, walk the character off its seat. "Back to my seat" and "Capture" sit side by side under the map (stacked and full width at 390 px, not covered by the floating Check out); "Back to my seat" walks the character back; "Capture" downloads `<room code>.png`; "Check out" is unchanged. After returning to the seat, "Back to my seat" disappears.

### Issues
None.

### Scope
Every changed BUG-021 file is in the plan's file list (`RoomMap.tsx`, `RoomMapSection.tsx`, `CheckinPage.tsx`, `CheckinButton.tsx`, `copy/roomlayout.ts`, the three test files, `docs/spec-v1.md`, `work/decisions.md`, plus the ticket's own work files). No High path touched.

### Rules (CLAUDE.md)
No violations found. R1: only ui → ui/lib imports added (`../Button`, `../copy/movement`); check:layers clean. D36: copy stays in `src/ui/copy/`. R4: within plan. R5: checks green, new slot has tests.

### Blockers from review agents
None (no review-trigger paths changed).

### Nits (do not block)
- `impl-log.md` "Regression test" lists the failing tests as "map actions render…; map actions absent test; labelled Capture button"; the reviewer run shows the second failing test is "without mapActions the row holds only Capture" (the "absent" test passes on `main`, as expected). Wording slip only; the count (3 failed | 17 passed) matches.
- `RoomMap.test.tsx` › "is a labelled button when exportName is set" fails on `main` only because `roomlayoutCopy.capture` is `undefined` there; a literal `>Capture<` would be a clearer assertion. The new regression test already asserts the literal.
- Capture is `variant="tonal" size="sm"` and Back to my seat is `variant="pixel"` at default size, so the two buttons in the row differ in height; plan accepted this (Ming asked only for placement and label). Worth a glance during Ming's visual check.

### Follow-ups (out of scope)
- None.
