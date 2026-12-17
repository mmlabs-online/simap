## Attempt 1 — 2026-12-17

Plan approved with defaults (Q1 no secondary button; Q2 lobbies stay in the rooms count with a "Lobby" card and no ring; Q3 a seatless member already checked in today skips the request card). Five ordered commits on `claude/zen-newton-sm297o`.

### Files touched
| File | Required because |
|---|---|
| `src/lib/dashboard/types.ts`, `src/server/dashboard/dashboard.ts` | `inLobbies` in totals; `in_lobbies` subquery with `$2` work date (DSH-01, OQ-288) |
| `src/server/dashboard/dashboard.db.test.ts` | DB1-DB3, `inLobbies: 0` in the three totals |
| `src/ui/dashboard/DashboardView.tsx` (+ test), `dashboard-api.test.ts`, `src/ui/copy/dashboard.ts` | "In lobbies now" tile, DV1-DV2, fixtures |
| `src/ui/rooms/RoomCard.tsx`, `RoomsView.test.tsx`, `src/ui/copy/rooms.ts` | Lobby pill, no ring (RV1, RV2); Lobby field and hint copy |
| `src/lib/rooms/visibility.ts` (+ test) | `defaultLobby` (DL1-DL2) |
| `src/lib/checkin-room.ts` (+ test) | `defaultLobbyCode`, CR1-CR3 |
| `src/lib/shown-room.ts` (+ test) | default lobby in `resolveFirstRoomId`, SR1 |
| `src/lib/checkin-popup.ts` (+ test) | `welcomeRooms`, `buttonAction` rework with `move`, `moveRoomOutcome` (WR, BA, MO) |
| `src/lib/request-card.ts` (+ test) | lobby default, `requestCardOpen` presence/today (RC1-RC6) |
| `src/ui/checkin/CheckinPage.tsx` | `first` waits for rooms for a seatless member, `defaultLobbyCode`, `lobbies` to the flow, `requestCardOpen` inputs, `lobbyCheckIn` |
| `src/ui/checkin/useCheckinFlow.ts` | lobbies and named seat rooms into `buttonAction`, move branch, welcome rows, `lobbyCheckIn` |
| `src/ui/checkin/presence-api.ts` (+ test) | `moveRoom` (PA1) |
| `src/ui/checkin/CheckinWelcome.tsx` (+ test) | `rooms` prop, lobby option and line (CW1-CW3) |
| `src/ui/checkin/RequestSeatCard.tsx` (+ test), `RequestSeatCardContainer.tsx` | lobby option, "Check in to lobby", busy and alert (RS1-RS4) |
| `src/ui/checkin/CheckinButton.tsx` (+ test) | "Move here" and its aria-label (CB1-CB2) |
| `src/ui/RoomSwitcher.tsx` (+ test) | "(Lobby)" label (SW1-SW2) |
| `src/ui/copy/checkin-popup.ts`, `src/ui/copy/shell.ts` | D36 copy |
| `src/ui/rooms/room-form.ts` (+ test), `RoomFormDialog.tsx` (+ test), `RoomsPage.tsx` | Lobby switch for Admins (RF1-RF3, RD1-RD3) |
| `src/lib/layout-editor/palette.ts`, `reachability.ts` (+ tests) | `editorPaletteGroups`, `lobbyNoDoor` (PG, LN) |
| `src/ui/roomlayout/LayoutEditor.tsx`, `LayoutEditorPage.tsx`, `EditorWarnings.tsx` (+ test), `src/ui/copy/roomlayout.ts` | lobby prop, palette, no-door warning (EW1-EW2) |
| `src/app/dev/lobby-entry/{page.tsx,page.test.tsx,LobbyEntryDemo.tsx,lobby-entry-fixture.ts}` | dev demo for screenshots (DP1-DP3) |
| `work/tickets/SIM-229.2/screenshots/*.png` (13 files) | CLAUDE.md UI PR rule, 390 px and desktop at 2x |

### Tests added / changed
- visibility.test DL1-DL2; checkin-room.test CR1-CR3; shown-room.test SR1; checkin-popup.test WR1-WR3, BA1-BA10, MO1-MO4 (existing buttonAction cases replaced); request-card.test RC1-RC6
- reachability.test LN1-LN4; palette.test PG1-PG2; EditorWarnings.test EW1-EW2
- dashboard.db.test DB1-DB3; DashboardView.test DV1-DV2; RoomsView.test RV1-RV2
- presence-api.test PA1; CheckinWelcome.test CW1-CW3; RequestSeatCard.test RS1-RS4; CheckinButton.test CB1-CB2; RoomSwitcher.test SW1-SW2
- room-form.test RF1-RF3; RoomFormDialog.test RD1-RD3; lobby-entry/page.test DP1-DP3

### Checks (actual output summary, run after the last commit)
- typecheck: clean; check:layers: "2554 files, no violations"
- format:check: exit 0
- test: "Test Files 1007 passed | 1 skipped; Tests 10689 passed | 7 skipped"
- build: succeeded (Next build, route table printed)
- test:db (local Postgres, temporary superuser role, since dropped and cluster stopped): dashboard.db.test 12/12 passed. Full run: 1563 passed, 2 failed: `chat-images.db.test.ts` (org sweep, 20 expired image messages) and `chat.db.test.ts` (retention, at most 500 expired rows). Both are chat retention tests in files this ticket does not touch.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- A shared `next dev` (pid 27235, started before this run) was already bound to the repo, so the screenshots came from a temporary worktree copy on port 3457 (stopped, worktree removed).
- The two chat retention DB failures above look independent of this ticket (check on main/CI).
- Not added (plan R4): "Moved to <room>" live region, a "lobby" keyword in the switcher filter.

### Scope self-check
- Could the diff be smaller? No; every change maps to a plan row.
- Diff size: src +1115 / -89 across 53 files (plus screenshots).
