# Implementation log: SIM-115

## Attempt 1

### Files touched
- `src/ui/checkin/checkin-seat-actions.ts` (new): pure helpers (`pendingRequestFor`, `checkinSeatButtons`, `manageSeatHref`, `settleRequest`, `settleCancel`). Required because: tier/state decisions and write outcomes, tested without a DOM.
- `src/ui/checkin/useCheckinSeatRequest.ts` (new): pending lookup via `/api/requests/mine?limit=100`, busy guard, notice/info, focus signal. Required because: wires the writes on check-in (A2).
- `src/ui/checkin/CheckinSeatActions.tsx` (new): one primary Request/Cancel button (same element, aria-disabled when busy), "Manage seat" link for Manager/Admin. Required because: replaces the old link.
- `src/ui/checkin/CheckinPage.tsx`: `requestsApi`, `refresh` from `useRoomSeats`, hook, `<CheckinSeatActions>` in the `actions` slot, `focusSignal`; removed `detailHref`, `Link`, `roomDetailHref`, `checkinCopy` imports. Required because: mounts the actions.
- `src/ui/copy/checkin.ts`: removed `openInRoom`, added `seatActions` (D36).
- Tests (new): `checkin-seat-actions.test.ts`, `CheckinSeatActions.test.tsx`.

### Tests added
Helper tests: buttons by tier/state/pending lookup, pendingRequestFor, manageSeatHref, settleRequest, settleCancel. Component tests use `renderToStaticMarkup` (the repo has no RTL/jsdom): user without link, cancel when pending, Manager/Admin Manage link and no room-detail actions, notices, aria-disabled when busy.

### Checks
- format:check: all matched files use the correct format
- typecheck: ok; check:layers: ok
- pnpm test: Test Files 497 passed | 1 skipped; Tests 4902 passed | 7 skipped
- pnpm build: ok

### Out-of-plan files
None.

### Follow-ups
- REG-02 L737 spec wording ("Only Users go through the approval flow") should be reworded (A1).
- Plan's RTL cases (click ignored while busy, mounting inside `SeatDetailPanel`, focus retention) are not covered: no RTL/jsdom in the repo. The busy guard is in the hook (`busyRef`) and the component handler; AC1 rests on code read (the shared `SeatDetailPanel` is unchanged).
- Manual run at desktop and 390 px as User/Manager/Admin not done (no browser/DB here).

### Scope self-check
Only plan files touched; Rooms `seatButtons`/`SeatActions` and `src/server/**` untouched.
