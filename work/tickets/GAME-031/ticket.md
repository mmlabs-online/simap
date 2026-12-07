# GAME-031: `positions` room signal

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P1 |
| Size | S |
| Areas | api, architecture, security |
| Gate | none |
| Depends on | GAME-030 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-07 |
| Claimed by | claude@2026-12-07T14:01:20Z |
| PR | — |

Track: GAME (runs on `main`, D144). Branch `ticket/GAME-031` from `origin/main`; PR into `main`.

## Goal
Viewers of a room learn within about a second that someone moved, without the stream carrying member data.

## Scope reference
Spec PRE-09 *Shared positions*; D93 (kept), D152. Decision D152.

## Scope
- Add `positions` to the room signal kinds (`src/lib/realtime/signal.ts`, validator).
- A local fan-out in the hub (`deliverLocal(org, room, kind)`) called by the position write, without going through Postgres NOTIFY; normal 250 ms coalescing.
- Expose the per-member open-stream count the store needs for the 60 s clear.

## Out of scope
- Client reaction (GAME-032).

## Acceptance criteria
- [ ] A position write sends one `positions` signal to every open stream of that org's room, coalesced per 250 ms.
- [ ] The signal carries no member data; streams of other rooms and orgs receive nothing.
- [ ] When a member's last room stream closes, the store is told and clears the position after 60 s.
- [ ] Existing `presence` and `chat` signals behave as before (hub tests pass).

## Technical notes
- Files: `src/server/realtime/hub.ts`, `stream.ts`, `index.ts`, `src/lib/realtime/signal.ts`, tests.
- Risks: hub per-caller limits; hidden tabs close the stream, so backgrounded tabs return to the seat after 60 s (accepted by D152).

## Test plan
- Unit: hub fan-out and coalescing with fake timers.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-3)
- Merge approved (2026-12-07, batch 2026-12-07-3)
- Batch questions 8–10: defaults (Ming, 2026-12-07: "duyệt hết; cho merge GAME-029…033; câu hỏi theo mặc định")

## Handoff
