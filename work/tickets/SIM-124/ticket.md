# SIM-124: Room deletion: lock the pending requests it drops (race with reject/cancel)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | XS |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-123 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/259 |

## Goal
A member whose request is rejected or cancelled while an Admin force-deletes the room gets no second, contradictory
"rejected, because the room was deleted" notification.

## Scope reference
- NTF-01 *Seat changed by someone else* and D125 (a forced room delete rejects pending requests and notifies the
  requesters, ROO-01).
- Follow-up from the SIM-123 security review (attempt 1 and 2) and review: `deleteRoom` has the same race SIM-123 fixed
  in `deleteSeat`.

## Scope
- In `deleteRoom` (`src/server/rooms/rooms.ts`, the `dropped` read, about lines 268-275), lock the pending requests it
  is about to drop: add `for update of q` (the query joins `seats`, so name the request table as the lock target).
- A DB race test in the style of SIM-123's `seats.db.test.ts:303-336`, for both cases:
  1. A holder transaction locks a pending request in the room and sets it to `cancelled` (then `rejected`).
  2. `deleteRoom(force)` waits on that lock.
  3. The holder commits.
  4. Assert no `room_deleted` request notification for that requester.

## Out of scope
- `disableRoom`: it already rejects pending requests through an `update ... where status = 'pending' ... returning`,
  which re-checks the row under the lock, so it has no such race.
- The `pending` count in the `room.delete` audit meta (from the impact read), the lock-order comment wording, and
  reverse-order tests (SIM-123 follow-ups).

## Acceptance criteria
- [ ] When a reject or cancel commits while `deleteRoom` waits on its lock, that request gets no `room_deleted`
  notification. The other pending requests in the room are still rejected and their requesters are notified.
- [ ] The DB race test fails without the lock and passes with it (both the `cancelled` and the `rejected` case).
- [ ] No lock cycle: the lock order stays room → seats → requests. Room delete behaviour and the existing tests are
  unchanged otherwise.

## Technical notes
- Files: `src/server/rooms/rooms.ts`, `src/server/rooms/rooms.db.test.ts` (or the existing room delete DB test file).
  No High path, no migration.
- Risks / open questions: none. It is the same pattern and lock-order argument as SIM-123 attempt 2 (security review
  in `work/tickets/SIM-123/security-review.md`).

## Test plan
- DB: the race test above; existing forced-delete tests stay green.
- Manual: none needed beyond SIM-123's bell check.

## Notes / answers from Ming

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 4, about 177k tokens in total (planner×1 sonnet 35k, implementer×1 32k, reviewer×1 54k, security-ai-generated-code-auditor×1 56k). Fast lane, no consults.
- Done: added `for update of q` to the `deleteRoom` dropped-request read, plus a DB race test (`cancelled` and `rejected`). The test fails without the lock, which the implementer and reviewer each confirmed. Review and security review both PASS on attempt 1. PR https://github.com/mmlabs-online/simap/pull/259.
- In progress / next: Ming merges.
- Gotchas: none. Follow-up: a deterministic request lock order in `deleteRoom` and `deactivateMember` (security 💭 1, pre-existing).
