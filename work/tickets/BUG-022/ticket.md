# BUG-022: Character position resets to the seat on reload and when the tab is hidden

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | M |
| Areas | ui, architecture |
| Gate | none |
| Found in | unknown (main, 2026-12-08; reported by Ming) |
| Introduced in | GAME-030 (6f182efd, #338: server position store, 60 s stream grace) and GAME-032 (ae05cbf6, #340: reset on open) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/358 |

## Report
Ming, 2026-12-08: "character location bị reset khi không focus vào tab và reload". The character jumps back to its seat when the browser tab is not in focus and when the page is reloaded.

## Environment
- Check-in view, checked in, character moved off its seat (PRE-09 free movement). Any browser.

## Steps to reproduce
1. Check in and open the room on the check-in view. Walk the character to another tile.
2. **Reload:** reload the page. The character is back at its seat.
3. **Hidden tab:** walk off again, switch to another browser tab for more than 60 s, then come back. The character is back at its seat, and other viewers saw it return.

## Expected (Ming 2026-12-08, new rule)
- Reloading the page or hiding the tab never resets the position.
- The position lives until one of these: check-out, check-in, seat move, the end of the check-in (PRE-05 day end, D82 seat loss or deactivation; an earlier work date counts as cleared), a layout change that makes it invalid, or a server restart (positions stay in server memory only).
- After a reload, the member's tab draws the character at its server position and steers from there.

## Actual
- Every open of the room by a member who steers queues a `reset` write: `src/ui/checkin/usePositions.ts:120-132` (`open`: "resets the position first (the spec's reload rule)"), and `:143-150` (`steer`).
- The room stream closes while the tab is hidden (`src/lib/realtime/client.ts:47-48`). The server store then treats the position as dead 60 s after the last stream closed: `src/server/realtime/positions.ts:47-52` (`alive`: `now() - max(closedAt, updatedAt) < graceMs`), with `graceMs` 60 000 (`src/lib/realtime/position-rate.ts:6`).

## Root cause
**Confirmed** by reading the code. Both behaviours are exactly what spec PRE-09 asked for:
- `docs/spec-v1.md:1612-1616`: cleared "when they reload the page or open the room in a new page load, and after the member has had no open signal stream for that room for 60 s (OQ-120)".
- OQ-120 (`docs/spec-v1.md:2471-2474`) and OQ-126 ("a reload in any tab resets the position to the seat", `:2494-2496`), answered with their defaults in D152.

Ming now wants a different rule, so this is a behaviour change. **Spec conflict:** PRE-09, OQ-120 and OQ-126 must be amended. A new decision row records Ming's answer.

## Scope
- Remove the reset-on-open (and reset-on-steer) from the client position sync. On open, a steering tab reads the server position and adopts its own entry as the starting point (GAME-035 adopt path). Multi-tab "last write wins" (OQ-126) stays.
- Remove the stream-based expiry (the 60 s `graceMs` after the last stream closes) from the server position store. Keep every other clear rule: check-out, check-in, seat move, end of check-in, earlier work date, invalid after a layout save, server restart.
- Amend spec PRE-09 (`docs/spec-v1.md:1612-1616`), OQ-120 and OQ-126, and add a decision row (Ming 2026-12-08: "Keep until check-out").

## Out of scope
- Storing positions in the database. They stay in memory only, so a server restart still puts every character back at its seat.
- Other walk, sit-spot or rate-limit behaviour.

## Acceptance criteria
- [ ] Regression tests reproduce the bug: they fail on `main` before the fix and pass after.
  - Client: a `usePositions` / position-sync unit test showing that opening the room as a steering member queues no `reset` write and adopts the server's own entry.
  - Server: a position store unit test showing a position is still alive more than 60 s after the member's last stream closed.
- [ ] After a reload, the character appears at its last server position (not the seat) for the member and for other viewers, and the member can walk on from there.
- [ ] A tab hidden for more than 60 s and then shown keeps the position for the member and for other viewers.
- [ ] The position is still cleared on check-out (the walk-out starts from it), check-in, seat move, end of check-in or an earlier work date, a layout save that makes it invalid, and server restart (existing tests stay green).
- [ ] Spec PRE-09 / OQ-120 / OQ-126 and `work/decisions.md` are updated.
- [ ] All checks pass.

## Technical notes
- Files:
  - client: `src/ui/checkin/usePositions.ts` and its tests;
  - server store: `src/server/realtime/positions.ts` (`alive`, `streams` dependency) and tests;
  - limits: `src/lib/realtime/position-rate.ts` (`graceMs` may become unused);
  - possibly `src/server/realtime/hub.ts` (`callerStreams` `closedAt`), `src/server/positions/positions.ts`;
  - docs: `docs/spec-v1.md`, `work/decisions.md`.
- Memory: without the stream expiry, an entry lives until one of the other clear rules. The periodic `sweepAll` still drops entries of an earlier work date, so memory stays bounded by checked-in members.
- Not a High path (`src/server/realtime/**` and `src/ui/**` are not listed).
- Test level: Vitest unit tests (pure sync state machine and position store).

## Notes / answers from Ming
- 2026-12-08 Ming: "character location bị reset khi không focus vào tab và reload".
- 2026-12-08 Ming (rule question): **"Keep until check-out"**. Reload and hidden tabs never reset. The position lives until check-out, check-in, seat move, day end, an invalidating layout change or a server restart. Fix now (option C).

## Handoff
### 2026-12-08 — claude — DONE
- Agent calls: 8, about 541k tokens in total:
  - frontend-developer×1: 39k
  - software-architect×1: 58k
  - planner×1 (default model): 100k
  - implementer×2 (default model): 87k + 24k
  - reviewer×2 (default model): 77k + 64k
  - security-ai-generated-code-auditor×1: 46k
- Done: fixed directly through `/bug` option C under Ming's rule "Keep until check-out" (D170). Attempt 1 was REWORK because the adoption was lost when the layout loaded last. Attempt 2 is PASS, and security is PASS. Checks and test:db are green after merging main (SIM-090). PR #358.
- In progress / next: Ming merges, then does the two-browser manual check.
- Gotchas: a should-fix from the review remains (my-seats read error then Retry: the own tab draws the character at the seat until the next move); it is a follow-up in the PR. The throwaway local Postgres 16 is at `/var/tmp/simap-pg`, port 55432.
