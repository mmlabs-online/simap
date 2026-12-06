# Review — SIM-134.1

## Attempt 1 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0, "check-layers: 1522 files, no violations".
- `pnpm test`: exit 0, "Test Files 598 passed | 1 skipped (599); Tests 6024 passed | 7 skipped (6031)". Matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db`: CI-only; no server code changed.

### Acceptance criteria
- [x] Every tier sees checkboxes and the bulk bar; the bar shows only when at least one device is selected and shows the count. Evidence: there is no tier gate in `src/ui/portal/useMyBulkDevices.tsx` (selection depends only on `status === "ready" && items.length > 0`; `bar` only when `count > 0`); `MyBulkBar.test.tsx` › "renders nothing at 0", "shows '3 selected' …"; `MyDevicesTable.test.tsx` › "with a selection: a checkbox column comes first …". All green.
- [x] Each of the three actions calls the SIM-134 API with the selected ids and shows done / skipped with reasons. Evidence: `bulk-api.test.ts` › "mineReturn / mineTransfer / minePlace POST JSON to /api/devices/mine/bulk/{return,transfer,placement}" (a null seat sends no `role`) and "isBulkReport accepts return / transfer / place …"; `my-bulk.test.ts` › "a report becomes a summary with holder reasons and tone"; `bulk-result.test.ts` › "bulkSummary uses a passed reasons map …". From reading the hook: it passes the frozen ids (`[...snapshot.keys()]`, taken in `begin()`) to all three calls.
- [x] Pending-handoff devices: the plan decides "visibly marked and still selectable" (A1). Evidence: `MyDevicesTable.tsx` adds the `pendingText` chip in the name cell, and the checkbox is disabled only by `sel.disabled`. Tests: `MyDevicesTable.test.tsx` › "a pending-handoff row shows its pending chip … checkbox is enabled"; `MyBulkDialogs.test.tsx` shows the skip hint on return and transfer and not on place; `my-bulk.test.ts` checks the `handoff_pending` reason.
- [x] Works by keyboard and at 390 px. Evidence from reading the code: native checkboxes via the exported `RowCheckbox` / `SelectAll` (they have aria labels); the sticky `left-0` checkbox column; native `Button`s in a `flex-wrap` bar inside `sticky bottom-0`; `EntityFormDialog` with `dismissible={!submitting}`; native radios in a labelled radiogroup (`MyBulkDialogs.test.tsx` › "inventory radio plus one radio per own seat in one labelled radiogroup …"). A real-device keyboard and 390 px pass is a Ming check (below).
- [x] Unit tests for the bar, the dialogs and the result summary: `MyBulkBar.test.tsx`, `MyBulkDialogs.test.tsx`, `my-bulk.test.ts` (afterBulk / summary), `bulk-result.test.ts`. All green.

Ming verification after merge (from plan.md, carried to the PR):
- As a User holding several devices (one with a pending transfer), select 3 and run each action. Check the result card (done count; the skipped device listed with "Has a pending transfer, return or extension." for return/transfer), that the list refreshes and that the selection clears. Check the recipient's bell (one `device_transfer_waiting` per device) and an Admin's bell for the returns.
- At 390 px: the checkbox column stays visible during sideways scroll, the bar stays reachable at the bottom, and dialogs fit and scroll.
- Keyboard only: Tab to a row checkbox and toggle it with Space; Tab to the bar buttons; dialogs trap focus and Esc closes them (not while submitting); focus lands on the result heading after a run.

### Shared SIM-128.1 files (additive check)
- `src/ui/devices/bulk-api.ts`: `isBulkReport` now accepts all six `BulkAction`s (it still rejects unknown actions; tested). Three new `mine*` methods were added. The existing methods are unchanged. Planned (Files table row 1).
- `src/ui/devices/bulk-result.ts`: `skipReason` / `bulkSummary` take an optional `reasons` parameter that defaults to the old map, so Admin callers behave as before. `REQUEST_REFUSALS` gains `invalid_recipient`, `seat_not_yours`, `room_disabled` and `not_found`. Checked `src/server/devices/bulk.ts`: those whole-request 422s come only from the holder functions (lines 158, 199-201), and the Admin bulk assign / take-back / delete never return them. Admin behaviour is unchanged. Planned.
- `src/ui/devices/DeviceTable.tsx`: only adds `export` to `SelectAll` / `RowCheckbox` (plus an oxfmt reflow). Planned.
- `src/ui/copy/devices.ts`: `BULK_DONE.return/transfer` wording changed. These keys are only reached by holder reports, which the Admin page never receives. Planned (A9).
- The existing SIM-128.1 tests are unchanged and green.

### Scope
- Every code file changed is in the plan's file table. `work/backlog.md`, `work/tickets/SIM-134/ticket.md` and `work/tickets/SIM-134.1/*` are loop bookkeeping. No High path touched. Out-of-plan files: none.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: every new file is under `src/ui/**`, and `check:layers` is clean. R2/R3/R6/R7: no server, schema or config change. D36: all new copy is in `src/ui/copy/portal.ts`. R4/R5: within the plan, with tests added.

### Blockers from review agents
None.

### Nits (do not block)
- The pending chip now shows both next to the name and in the owner column (`OwnerLabel`), which is a little redundant. The plan accepts this.
- No test asserts the new `BULK_DONE` "sent for return" / "sent for transfer" wording in a summary heading.
- `refreshAll` in `MyDevicesTab.tsx` is recreated on every render. This is harmless because it is only called inside `run`.

### Follow-ups (out of scope)
- DOM-level tests for the hook-driven dialogs (`BulkReturnDialog` etc.), if a testing library is ever adopted (as impl-log notes).
