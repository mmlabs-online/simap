# SIM-160: Music lounge: room setting and FIFO queue API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security, architecture |
| Gate | none |
| Depends on | SIM-157 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/371 |

## Goal
Turn a room into a music lounge where every member checked in there adds library tracks to a shared in-memory queue that plays strictly in order.

## Scope reference
`docs/spec-v1.md` PRE-15 (Setting, One source per room, Add, Order, Remove, Queue storage, Nobody listening); D173, D174; OQ-155 to OQ-160, OQ-162, OQ-163, OQ-165; R6, R7.

## Scope
- (Moved to SIM-166, planner split 2026-12-08:) Admin toggles the lounge mark in the room edit dialog (column from SIM-153), audited; unmarking empties the queue.
- Queue in server memory per (org, room) with the playback state: add (checked in here, any tier), FIFO advance computed lazily, Admin-only removal (playing item = skip).
- Limits: 10 pending per member, 50 total, no duplicate pending track, no hidden tracks.
- Jukebox silent in a lounge; clears on disable, delete, deactivation of the adder's items, UTC+7 day end and restart.
- Music read for a lounge includes the queue; `music` signal on every change.

## Out of scope
- The queue panel (SIM-161).

## Acceptance criteria
- [ ] (Moved to SIM-166) An Admin marks and unmarks a room as a lounge in the room edit dialog; a Manager gets 422 `not_allowed`; the change is audited.
- [ ] A member checked in to the lounge adds a library track; refusals: 409 `not_checked_in`, 422 `not_checked_in_here`, 409 `not_a_lounge`, 409 `queue_limit` (11th pending), 409 `queue_full`, 409 `already_queued`, 422 `track_hidden`.
- [ ] Tracks play strictly in arrival order; reading after the head track's duration shows the next one with no timer; an empty queue is silent.
- [ ] Only an Admin removes an item (removing the playing one skips); the adder or a Manager gets 422 `not_allowed`; removing a gone item returns 200.
- [ ] Disabling the room, unmarking it, a deactivated adder and the UTC+7 day end empty or trim the queue as PRE-15 says.

## Technical notes
- Files: `src/server/music/lounge.ts`, `src/app/api/rooms/[id]/music/queue/**`, room edit route and dialog.
- Risks / open questions: queue lost on restart (accepted, D174).

## Test plan
- Unit: validators and pure functions in `src/lib` touched by this ticket; route handler tests for every refusal code listed above.
- Manual: walk through the acceptance criteria in `pnpm dev` with an Admin and a User account.

## Notes / answers from Ming
Ming, 2026-12-08: music room is in scope (D173, D174) and runs ahead of the waiting points tickets.

## Handoff

### 2026-12-08 — claude — BACKLOG (plan READY, left batch 2026-12-08-3)
- Agent calls: 3 (api-platform-engineer×1, software-architect×1, planner×1; ~266k subagent tokens)
- Done: consults and plan.md (Status READY, slice 1; Admin toggle split to SIM-166). Left batch 2026-12-08-3 when Ming narrowed it to `--next 2`.
- In progress / next: Ming confirms plan Assumptions 1–4 ([confirm]) in the next batch round; then implement.
- Gotchas: `MusicStateDto.source` widens to "jukebox" | "lounge"; SIM-158 stays silent for "lounge".

### 2026-12-08 — claude — DONE (PR #371)
- Agent calls: 3 this run, ~314k subagent tokens (implementer×1 default 120k, reviewer×1 default 76k, security-ai-generated-code-auditor×1 52k); earlier batch run: 3 calls ~266k (consults + planner).
- Done: resumed the READY plan (slice 1); implemented the lounge queue API; review PASS attempt 1; security: no blockers; PR #371.
- In progress / next: Ming confirms assumptions A2, A4, A5 in the PR, then merges; SIM-166 (Admin toggle) depends on this.
- Gotchas: `stream.test.ts` 60-min timeout flake (pre-existing); `lounge.ts` imports `presence/sql` lazily to avoid an import cycle.
