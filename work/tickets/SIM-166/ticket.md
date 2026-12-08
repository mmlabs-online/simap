# SIM-166: Music lounge: Admin toggle in the room edit dialog

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api, ui, security |
| Gate | none |
| Depends on | SIM-160 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/375 |

## Goal
Let an Admin mark or unmark a room as a music lounge in the room edit dialog, audited; unmarking empties the queue and marking stops the jukebox. Split from SIM-160 (slice 2).

## Scope reference
`docs/spec-v1.md` PRE-15 *Setting*; ROO-01; D173, D174; OQ-164; SIM-160 plan.md `## Split proposal` and Assumption 1; consult files in `work/tickets/SIM-160/`.

## Scope
- `src/lib/validate/room.ts`: `musicLounge` boolean on PATCH only.
- `src/lib/rooms/types.ts`, `src/server/rooms/rooms.ts`: `RoomDto.musicLounge`, `ROOM_SELECT`, explicit `music_lounge = $n` only when changed; an unchanged-flag-only patch writes nothing; audit `room.music_lounge` `{from, to}` on change; after commit mark → `stopJukebox`, unmark → clear the lounge queue, one `music` signal.
- `src/app/api/rooms/[id]/route.ts`: per SIM-160 Assumption 1 (Ming to confirm the Manager 403 → 422 change).
- `src/ui/rooms/room-form.ts`, `RoomFormDialog.tsx` (checkbox in edit mode), `src/ui/copy/rooms.ts`.

## Acceptance criteria
- [ ] An Admin marks and unmarks a room as a lounge in the room edit dialog; a Manager is refused (code per Ming's answer); the change is audited.
- [ ] Unmarking empties the queue; marking stops the jukebox; each sends one `music` signal; an unchanged flag writes nothing.

## Test plan
- Route tests (Manager refusal), `rooms.db.test.ts` (audit only on change), `room-form.test.ts`.

## Notes / answers from Ming
Plan approved (2026-12-08, batch 2026-12-08-4). Merge approved (2026-12-08, batch 2026-12-08-4). Plan assumptions marked [confirm] take their defaults.
Split from SIM-160 by the planner (2026-12-08); scope already approved as SIM-160 AC1 and the unmark half of AC5.

## Handoff

### 2026-12-09 — claude — DONE (PR #375, batch 2026-12-08-4)
- Agent calls: 7, ~322k subagent tokens (planner×1 sonnet 68k, implementer×2 default 74k+31k, reviewer×2 default 61k+39k, security-ai-generated-code-auditor×2 36k+19k).
- Done: plan (approved with defaults), Admin lounge toggle + R7 403→422 + setLoungeMark; attempt 1 REWORK (flaky audit-order test, missing dialog test), attempt 2 PASS; security: no blockers; PR #375.
- In progress / next: CI, then merge under the batch rule (Medium, merge approved).
- Gotchas: several unrelated flaky tests (stream 60-min, dev-process, manage getMember, import-confirm lock_timeout).
