# SIM-166: Music lounge: Admin toggle in the room edit dialog

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | S |
| Areas | api, ui, security |
| Gate | none |
| Depends on | SIM-160 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | claude@2026-12-08T17:03:38Z |
| PR | — |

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
