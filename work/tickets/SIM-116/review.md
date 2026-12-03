# Review — SIM-116

## Attempt 1 — 2026-12-03
Verdict: REWORK

Reviewed commit 8099e397 on `claude/amazing-faraday-pm9e1x`, diff `origin/main...HEAD` (work/ files of other batch tickets ignored).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "check-layers: 1296 files, no violations"
- `pnpm test` — exit 0, "Test Files 502 passed | 1 skipped (503); Tests 4949 passed | 7 skipped (4956)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only, not run (no schema or server change in this diff).

### Acceptance criteria
- [x] AC1 Request-a-seat card (tag, character, "Welcome, <name>", labelled dropdown of open rooms, default `?room=` when open else first by code, pending requests, "Choose a seat") — evidence: `src/lib/request-card.test.ts` (requestCardRooms, requestCardDefault, pendingRequestLines incl. "Phòng Họp Lớn"), `src/ui/checkin/RequestSeatCard.test.tsx` (tag, character slot, greeting, intro, `<label for>` bound to `<select id>`, one option per room by name, pending line, enabled button); wired at `src/ui/checkin/CheckinPage.tsx:290-310`. Local browser run not done (impl-log says no browser here).
- [x] AC2 "Choose a seat" opens browse view, `?seat=` kept only for the linked room — evidence: `request-card.test.ts › chooseHref`, `› requestCardOpen` (closes once browsing with a shown room, reopens if the room is gone); no Check in because `buttonAction` returns hidden for `seatCount === 0` (`src/lib/checkin-popup.ts:137`, SIM-114). SIM-115 seat panel (`CheckinSeatActions`, `CheckinPage.tsx:~448`) is untouched and renders whenever `shown.kind === "room"`, so "Request this seat" works in browse mode.
- [x] AC3 No open room: "There are no rooms yet.", no select/button — evidence: `RequestSeatCard.test.tsx › no rooms`.
- [x] AC4 My Portal "View on map", empty state and search seat results link to `/checkin?room=&seat=` for every tier — evidence: `search-state.test.ts › checkinSeatHref`, `SeatCard.test.tsx`, `SearchView.test.tsx` (no `/rooms`), `MySeatView.test.tsx`, `MySeatTab.test.tsx`; `SeatCard.tsx` / `SearchView.tsx` / `MySeatView.tsx` no longer read the tier.
- AC5 (PNG export) — struck in ticket.md, moved to SIM-116b; not reviewed.

### Issues
#### Issue 1 — 🔴 blocker — correctness (error state regression)
- **Where**: `src/ui/checkin/CheckinPage.tsx:333-342` (state derivation) together with `src/lib/request-card.ts` `requestCardOpen` (returns false when `rooms !== "ready"`).
- **Expected**: The plan (Assumptions) says "A rooms error keeps today's error behaviour." Today, when `GET /api/rooms` fails for a member with no seat and no `?room=`, `shownRoom` gives `noSeat` and the member sees the no-seat card with a link, i.e. a usable page.
- **Actual**: With `rooms.status === "error"`, `requestCardOpen` is false, `shown.kind` is `"noSeat"` (or `"loading"` with `?room=`), and the new `else if (shown.kind !== "room") state = { kind: "loading" }` branch renders the pulsing skeleton forever: no message, no retry, no way out except a full reload. `useRooms` does not retry by itself (`src/ui/rooms/useRooms.ts:22-35`).
- **Fix instruction**: In `CheckinPage.tsx`, after the `mySeats.status === "error"` branch and before the `shown.kind === "loading"` branch, add `else if (rooms.status === "error" && shown.kind !== "room") { state = { kind: "error", code: rooms.errorCode ?? "internal", onRetry: () => void rooms.reload() }; }` (keep members with a seat on their map when only the rooms list failed). Add a test that fails without the fix: e.g. move the view-state choice for the non-room cases into a small pure function in `src/lib/request-card.ts` (or `src/lib/checkin-room.ts`) and unit-test "no seat + rooms error → error state with retry", "has seat + rooms error + shown room → room", "rooms loading → loading". Record it in impl-log.

### Rules (CLAUDE.md)
- R1: new lib file imports only lib; ui files use `@/lib/...`; `check:layers` clean.
- R4: the one out-of-plan file, `src/ui/portal/MySeatTab.test.tsx` (one assertion `href="/rooms"` → `href="/checkin"`), is a direct consequence of the planned `MySeatView.tsx` empty-state change and is recorded under `Out-of-plan files` in impl-log. Accepted, not a violation.
- R5: checks green; new logic has tests (see Issue 1 for the missing error-path test).
- D36: new copy in `src/ui/copy/checkin-popup.ts`; dead `noSeatTitle`/`requestSeat` removed from `src/ui/copy/checkin.ts`.
- No other violations found.

### Blockers from review agents
None.

### Nits (do not block)
- `MySeatView.test.tsx` and `SearchView.test.tsx` render only the User (or default) session; the plan said "per tier". Harmless now that the components no longer read the tier, but a Manager/Admin render in one test would pin it.
- `RequestSeatCardContainer` builds `pendingRequestLines` from open rooms only, so a pending request in a disabled room shows the room code instead of its name (noted in impl-log follow-ups).
- Manual desktop/390 px run with User/Manager/Admin was not done; worth doing locally before merge.

### Follow-ups (out of scope)
- Move `DashboardView.tsx` and `devices/device-labels.tsx` from `seatResultHref` to `checkinSeatHref` if Ming wants every seat link on the check-in map (impl-log).
- SIM-116b: PNG layout export from the check-in map.

## Attempt 2 — 2026-12-03
Verdict: PASS

Reviewed commit b40d3714 (rework of Attempt 1, Issue 1) on `claude/amazing-faraday-pm9e1x`, diff `origin/main...HEAD`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0, "Types generated successfully"
- `pnpm check:layers` — exit 0, "check-layers: 1296 files, no violations"
- `pnpm test` — run 5 times, all exit 0: "Test Files 502 passed | 1 skipped (503); Tests 4953 passed | 7 skipped (4960)" each time (matches impl-log). No flaky test reproduced; the implementer's one exit-1 run could not be reproduced and no failing test name is known.
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only, not run (no schema or server change).

### Attempt 1, Issue 1 (rooms error → endless skeleton) — fixed
- `src/lib/request-card.ts:67-79` `checkinViewChoice`: seats error first; rooms error with no room shown gives `roomsError`; otherwise `room` or `loading`.
- `src/ui/checkin/CheckinPage.tsx:338-362`: `roomsError` renders `{ kind: "error", code: rooms.errorCode ?? "internal", onRetry: rooms.reload }`, as instructed. A member with a seat whose room is shown keeps the map. A member with `?room=` and a failed rooms list (`shownRoom` gives `loading`) now also gets the error with retry instead of a skeleton.
- New tests in `src/lib/request-card.test.ts › checkinViewChoice` (4 tests). Verified they guard the fix: in a scratch worktree with the `roomsError` line removed (old logic), `vitest run src/lib/request-card.test.ts` gave exit 1, "Tests 1 failed | 18 passed", failing test "shows an error with retry for a member with no seat when the rooms list failed".
- The wiring in CheckinPage is not covered by a component test (only the pure choice is). It is a direct mapping and was checked by reading; acceptable for this phase.

### Regression check
- SIM-115 seat actions: `CheckinPage.tsx:451-474` unchanged since Attempt 1 (`SeatDetailPanel` with `CheckinSeatActions` when `shown.kind === "room"`). Since 8099e397 only `request-card.ts`, `request-card.test.ts` and `CheckinPage.tsx` (state block and import) changed in `src/`.
- The order of the request card and the welcome card before the view state is unchanged.

### Acceptance criteria
- [x] AC1–AC4 — evidence as in Attempt 1 (unchanged code and tests, still green).
- AC5 — moved to SIM-116b; not reviewed.

### Issues
None.

### Rules (CLAUDE.md)
- R1: `checkinViewChoice` is pure lib code; `check:layers` clean. R4: rework touches only the files named in the Attempt 1 fix instruction. R5: checks green, new logic tested. No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- Attempt 1 nits still stand (per-tier renders in `MySeatView.test.tsx`/`SearchView.test.tsx`, pending request in a disabled room shows its code, manual desktop/390 px run with User/Manager/Admin before merge).

### Follow-ups (out of scope)
- Possible intermittent `pnpm test` exit 1 reported by the implementer: not reproduced in 5 reviewer runs, no test named. If it recurs, capture the full log (`grep -n "FAIL\|Unhandled\|Error"`) to name the test.
- Attempt 1 follow-ups (DashboardView/device-labels links, SIM-116b) unchanged.
