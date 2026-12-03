# Review: SIM-115

## Attempt 1
Verdict: PASS

Date: 2026-12-03. Diff: `git diff origin/main...HEAD` on `claude/amazing-faraday-pm9e1x`, implementer commit e17d492. Other batch tickets' `work/` changes are ignored.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0, "check-layers: 1278 files, no violations"
- `pnpm test`: exit 0, "Test Files 497 passed | 1 skipped (498); Tests 4902 passed | 7 skipped (4909)". This matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: CI-only. Not run, and not affected because there is no server or DB change.

### Acceptance criteria
- [x] AC1: the check-in panel shows the same detail as the room panel (SEA-05, DEV-12). Evidence: `CheckinPage.tsx` still passes `panelView(...)` to the shared, unchanged `SeatDetailPanel`. Only the `actions` slot changed (`CheckinPage.tsx:421-434`). The shared body is already covered by `SeatDetailPanel.test.tsx` › "shows all SEA-05 fields and keeps Vietnamese diacritics" (:67) and › "renders the actions slot" (:116). The plan's new pin test was not written (see Nits).
- [x] AC2: Request on an empty seat for every tier, Cancel when the user has a pending request, inline errors. Evidence: `checkin-seat-actions.test.ts` › checkinSeatButtons (all tiers, occupied, own, cannot-seat, disabled room, lookup loading/error), › pendingRequestFor, › settleRequest (201, 200 duplicate as info, non-pending DTO, seat_taken / seat_cannot_seat / room_disabled inline + refresh, no_linked_member and auth codes do not refresh, not_found closes), › settleCancel. `CheckinSeatActions.test.tsx` › "pending: cancel replaces request", › "notices render in alert and status". A1 (Manager/Admin also get Request/Cancel) is followed as Ming approved.
- [x] AC3: Users get no `/rooms` link, and Manager/Admin get "Manage seat" linking to `/rooms/<room>?seat=<seat>`. Evidence: `CheckinSeatActions.test.tsx` › "user: ... no link" (no `<a`, no `/rooms`), › "manager and admin: ... Manage seat link, no room-detail actions" (href `/rooms/B2?seat=B2-03`, none of the assign/replace/release/remove/tags/block/delete copy). `checkin-seat-actions.test.ts` › manageSeatHref covers encoding, Vietnamese diacritics and `.`/`..` → null. `openInRoom` no longer appears in `src/`.
- [x] AC4: the panel and map refresh without a reload. Evidence: the settle* tests assert `refresh: true` on success and on state-changing refusals. Code read: `useCheckinSeatRequest.ts:66-79` applies the pending id, then `await refresh()` (= `useRoomSeats().refresh` + `map.reload()`, `CheckinPage.tsx:258-265`), then re-reads pending. `useRoomSeats.refreshDetail` (:114) refetches without the loading flip, and `reloadSeats` keeps rows, so `panelView` stays `ready` and the notice/info are not cleared by the seatId effect.
- [x] AC5: keyboard and screen-reader labels. Evidence: tests assert `aria-label` "Request seat B2-03", "Cancel request for seat B2-03" and "Manage seat B2-03". Busy state uses `aria-disabled="true"` and not `disabled` (test). Code read: one `<Button>` element handles both Request and Cancel (`CheckinSeatActions.tsx:52`), so focus stays on it. The click is ignored while busy at the component (:60) and in the hook (`useCheckinSeatRequest.ts:84`). `focusSignal` moves focus to the heading only when focus fell to `body`.

Is the test coverage enough for R5? Yes. The repo has no jsdom/RTL. Its convention is to pull decision logic into pure modules (tested) and leave hooks thin and untested (`useSeatActions`, `useMyRequests`, `useRoomSeats` have no tests). This ticket follows that convention: all tier/state decisions and write outcomes are in `checkin-seat-actions.ts` with full table tests, and the markup is checked with `renderToStaticMarkup` like `SeatActions.test.tsx`. Click and focus behavior is not covered by automated tests. I checked it by reading the code (see AC5).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: all changes are in `src/ui/**`, and lib imports use `@/` (check:layers is green). R4: only the planned files changed. Rooms `seat-actions.ts` / `SeatActions.tsx` / `useSeatActions.ts` / `SeatDetailPanel.tsx`, `src/lib/**` and `src/server/**` are untouched. R6/R7: no server change. The client never retries a write, and auth codes do not refresh. D36: the new copy is in `src/ui/copy/checkin.ts`. No High path is touched.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- The plan's test `CheckinSeatActions.test.tsx › renders inside SeatDetailPanel with the SEA-05 body` was skipped with the reason "no RTL/jsdom". That reason does not apply here, because `SeatDetailPanel.test.tsx` already renders the panel with `renderToStaticMarkup`. The existing shared-panel tests cover AC1, so this does not block.
- Neither impl-log nor this review includes the manual run at desktop and 390 px as User/Manager/Admin (no browser/DB here). Ming or the orchestrator may want a quick local check before merge: request, duplicate from a second tab, cancel, the Manage seat link, and the `?room=&seat=` deep link.

### Follow-ups (out of scope)
- REG-02 L737 ("Only Users go through the approval flow") conflicts with A1 / D108 (5) / PRE-01. Reword the spec.
- A2 limit: a pending request older than the caller's 100 newest shows Request first. One click gets the 200 duplicate and switches the button to Cancel. If exact data is wanted, add `myPendingRequestId` to the seat detail (server change, security review).
