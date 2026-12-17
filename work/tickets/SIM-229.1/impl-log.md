## Attempt 1 — 2026-12-17

Part A only (plan commits 1-3). Part B is SIM-229.3. Q5 default: lobby rows in find a colleague are pickable.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/move.ts` | `Motion.memberId` (from `who.seed`); `splitIntents` routes by member id |
| `src/lib/sprites/remote.ts` | `positionsByMember`; `reconcile` / `presenceRemote` keyed by member id (roster input) |
| `src/ui/roomlayout/remoteMove.ts` | builds the member roster from present seats; `known` holds member ids |
| `src/ui/roomlayout/useWalks.ts`, `RoomMap.tsx` | comment / doc only (keys are member ids) |
| `src/lib/presence/seat-presence.ts` | `seatKeyed`, the member-to-seat boundary |
| `src/lib/realtime/emotes.ts`, `src/lib/chat/bubbles.ts` | `emoteMembers`, `bubbleMembers`; the seat variants are built on them (result unchanged) |
| `src/lib/realtime/own-entry.ts` | `ownMemberIdOf`; `ownPosition` / `ownRemoteFor` by member id |
| `src/lib/presence/whos-here.ts` | seatless rows: `seatCode` null, `lobby` true |
| `src/lib/find-colleague.ts` | `FoundLobby`, lobby rows, `FindTarget` seat/lobby union, `focusPlan` / `readyToFocus` |
| `src/ui/checkin/CheckinPage.tsx` | wiring: `ownMemberId`, all members to the Online tab (map still draws `seated` only), lobby target, `lobbies` prop |
| `src/ui/checkin/useFindColleague.ts`, `FindColleague.tsx`, `WhosHere.tsx` | lobby rows in find a colleague and the Online tab |
| `src/ui/copy/presence.ts`, `src/ui/copy/find-colleague.ts` | D36 copy |
| Tests | `move.test.ts`, `remote.test.ts`, `own-entry.test.ts`, `emotes.test.ts`, `bubbles.test.ts`, `seat-presence.test.ts`, `whos-here.test.ts`, `find-colleague.test.ts`, `remoteMove.test.ts`, `RoomMap.test.tsx` (key `m-s`), `WhosHere.test.tsx`, `FindColleague.test.tsx` |

### Tests added / changed
- A2-A12 as planned (positionsByMember, reconcile/presenceRemote by member, splitIntents + atSeat memberId, ownPosition/ownMemberIdOf, emoteMembers, bubbleMembers, seatKeyed, remoteMove keyed by member).
- A13-A16 (whos-here lobby row, WhosHere lobby label, find-colleague lobby rows and targets, FindList lobby row).
- Existing tests changed by keys/arguments only. One case removed: remote.test "changed avatar seed is dropped" (a seed change is now a different member key, so it cannot occur); the test was renamed to "a member not in the roster is dropped".
- `placement.golden.test.ts` and its snapshot are not in the diff.

### Checks (actual output summary)
- typecheck: clean (no errors)
- check:layers: 2537 files, no violations
- format:check: exit 0
- test: Test Files 1001 passed | 1 skipped; Tests 10574 passed | 7 skipped
- build: not run (not in the requested checks)

### Out-of-plan files
None. `src/server` and `src/app/api` unchanged.

### Screenshots
Not possible without new demo infrastructure: no page under `src/app/dev/**` renders the Online tab (`WhosHere`) or find a colleague (`FindColleague`), and the check-in page needs sign-in and a database. Building a demo page is outside this plan (R4), so no screenshots are committed.

### Follow-ups (noticed, not done)
- A dev demo page for the Online tab and find a colleague (lobby row) would allow UI screenshots.
- Chat/emote/own-entry follow a member across rooms end to end is SIM-229.3.

### Scope self-check
- Could the diff be smaller? No; the re-key is mechanical.
- Diff size: see `git diff --shortstat 3f5c94df HEAD`.
