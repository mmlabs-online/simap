# Impl log — SIM-116

## Attempt 1 — 2026-12-03

AC5 (PNG export) is not built: moved to SIM-116b. Built on top of SIM-115 (`CheckinSeatActions`, `useCheckinSeatRequest`, combined refresh) without touching it.

### Files touched
| File | Required because |
|---|---|
| `src/lib/request-card.ts` (new) | Pure card logic: rooms, default, pending lines, open rule, `chooseHref` |
| `src/lib/request-card.test.ts` (new) | Tests for the above |
| `src/ui/checkin/RequestSeatCard.tsx` (new) | The card (PRE-02, D109) |
| `src/ui/checkin/RequestSeatCard.test.tsx` (new) | Card markup tests |
| `src/ui/checkin/RequestSeatCardContainer.tsx` (new) | Loads name, look, my requests; holds the selected room |
| `src/ui/copy/checkin-popup.ts` | `requestCard` copy |
| `src/ui/checkin/CheckinPage.tsx` | `browsing` state, early return of the card before the welcome card, `noSeat` branch folded into loading |
| `src/ui/checkin/CheckinView.tsx`, `CheckinView.test.tsx` | `noSeat` state and its tests removed |
| `src/ui/copy/checkin.ts` | Dead `noSeatTitle`, `requestSeat` removed |
| `src/ui/search/search-state.ts`, `search-state.test.ts` | `checkinSeatHref` |
| `src/ui/search/SearchView.tsx`, `SearchView.test.tsx` | Seat result link for every tier |
| `src/ui/portal/SeatCard.tsx`, `SeatCard.test.tsx` | View on map for every tier |
| `src/ui/portal/MySeatView.tsx`, `MySeatView.test.tsx` | Empty state links to `/checkin` |
| `src/ui/copy/portal.ts` | `emptyAction` = "Request a seat" |

### Tests added / changed
- `request-card.test.ts` › requestCardRooms, requestCardDefault, pendingRequestLines, requestCardOpen, chooseHref
- `RequestSeatCard.test.tsx` › copy, labelled select and options, pending line, button, no-rooms state
- `search-state.test.ts › checkinSeatHref`; `SearchView`, `SeatCard`, `MySeatView` link tests updated; `CheckinView` noSeat cases removed

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 1296 files, no violations
- test: Tests 4949 passed | 7 skipped (4956)
- build: exit 0
- Manual local run (desktop/390 px, User/Manager/Admin): NOT done, no browser or local stack in this environment.

### Out-of-plan files
- `src/ui/portal/MySeatTab.test.tsx` — asserted the old empty-state link `href="/rooms"`; changed to `/checkin`.

### Follow-ups (noticed, not done)
- `seatResultHref` is still used by `DashboardView.tsx` and `devices/device-labels.tsx` (Manager/Admin go to `/rooms/<code>`); move them to `checkinSeatHref` if Ming wants.
- `checkinSeatHref` now links a room code of `..` (it is query-encoded, so safe); the old "no link for `..`" rule applied only to the `/rooms/<code>` path.
- Pending lines read the first page of my requests and name rooms from the open-room list only.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see git diff --shortstat of the commit.

## Attempt 2 — 2026-12-03
Fixes review Attempt 1, Issue 1 (rooms error left a member with no seat on an endless skeleton).

### Files touched
- `src/lib/request-card.ts` — new pure `checkinViewChoice`: seats error first, then rooms error when no room is shown (members with a seat keep the map), else room or loading. Required because the fix needs a testable view choice.
- `src/lib/request-card.test.ts` — 4 tests: no seat + rooms error gives roomsError (noSeat and loading), has seat + rooms error + room gives room, seats error wins, loading cases. The roomsError tests fail without the fix (old code gave loading).
- `src/ui/checkin/CheckinPage.tsx` — state derivation uses `checkinViewChoice`; the roomsError branch shows the error with `rooms.reload` as retry.

### Checks
- `pnpm format:check` exit 0; `pnpm typecheck` exit 0; `pnpm check:layers` exit 0 (1296 files, no violations); `pnpm build` exit 0.
- `pnpm test` — "Test Files 502 passed | 1 skipped (503); Tests 4953 passed | 7 skipped (4960)". One earlier run exited 1 with no failure shown in the tail; the re-run was green.

### Out-of-plan files
None. Follow-ups: none new.

### Scope self-check
Only Issue 1 addressed; nits untouched.
