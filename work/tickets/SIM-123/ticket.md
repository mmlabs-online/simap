# SIM-123: Seat deletion: tell requesters when their pending request is dropped

| Field | Value |
|---|---|
| State | DONE |
| Priority | P3 |
| Size | S |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-093 |
| Needs Ming | M-137 |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/253 |

## Goal
A member whose pending seat request disappears because an Admin deleted that seat finds out, instead of the request
silently vanishing.

## Scope reference
- SEA-01 (seat deletion guard: refused when the seat has an occupant or a device) and LAY-02 (removing a desk deletes
  the seat with the SEA-01 guard).
- NTF-01 *Seat request decided* and D125 (a forced room delete rejects pending requests and notifies the requesters).
- Gap found in the SIM-093 review: `deleteSeat` (`src/server/seats/seats.ts`) deletes the seat's pending requests
  (cascade) with no notification. NTF-01 does not name this case, so Ming decides the behaviour (M-137).

## Scope
Depends on M-137:
- **Option A (notify):** before the delete, reject each pending request for the seat and send the requester
  "request rejected" with reason `seat_deleted`. This uses the D125 forced-delete path (`requestDecided`) in the same
  transaction. The seat is deleted as today.
- **Option B (refuse):** add "has a pending request" to the SEA-01 guard (409 `seat_not_empty`, or a new code). This
  matches the LAY-07 generator rule ("surplus seats are deleted only if they hold no device and no pending request").
  Nothing is notified, because nothing is dropped.

## Out of scope
- Room delete and disable (already notify, D125), and seat import (SIM-094 only creates seats).

## Acceptance criteria
- [ ] (A) Deleting a seat with pending requests rejects them and notifies each requester once, in the delete
  transaction. The actor gets no notification. The audit shows the rejected requests.
- [ ] (B) Deleting a seat with a pending request is refused with 409 and a clear message (API, seat list and layout
  editor). A seat with none deletes as before.
- [ ] Seats with no pending requests delete exactly as before.
- [ ] Spec SEA-01 (and NTF-01 for A) updated to match.

## Technical notes
- Files: `src/server/seats/seats.ts` (+ db test). Option A: `src/lib/notifications/build.ts` reason. Option B:
  layout save path and UI copy for the refusal.
- Risks / open questions: M-137 (A or B). Under B, check that a layout save that removes a desk with a pending
  request gets a readable error.

## Test plan
- Unit / DB: delete with and without pending requests; for A, rows in `notifications` for each requester and none for
  the actor.
- Manual: request a seat as a User, delete it as an Admin, then check the User's bell (A) or the refusal (B).

## Notes / answers from Ming
- 2026-12-03 (PR #253): Ming wants the 🟡 race fixed in this PR (`for update` on the pending-request select in `deleteSeat`, plus a DB race test), and keeps `droppedRequests` as it is now (pending requests only).
- 2026-12-03 (M-137): Ming chose **A**: reject the pending requests of a deleted seat and notify each requester ("request rejected", reason seat deleted, like D125). Option B is dropped.

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 4, about 199k tokens (planner×1 sonnet 51k, implementer×1 47k, reviewer×1 52k, security-ai-generated-code-auditor×1 48k; fast lane, no consults).
- Done: option A (M-137). `deleteSeat` rejects pending requests and notifies requesters (reason `seat_deleted`) with one audit per request, in the delete transaction. Spec SEA-01 and NTF-01 updated. Review and security both PASS on attempt 1. PR https://github.com/mmlabs-online/simap/pull/253.
- In progress / next: Ming decides whether to fix the 🟡 race in this PR (`for update` on the pending select) or in a follow-up with `deleteRoom`, and confirms the `droppedRequests` meaning.
- Gotchas: the implementer briefly set o+x on /tmp/claude-0 so postgres could reach a cluster in the scratchpad (restored to 700, verified). Put throwaway clusters under /var/tmp next time.

### 2026-12-03 — claude — DONE (attempt 2)
- Agent calls: 3 more, about 129k tokens (implementer×1 29k, reviewer×1 about 50k, security-ai-generated-code-auditor×1 50k).
- Done: per Ming, fixed the 🟡 race in this PR. `for update` was added to the pending-request select in `deleteSeat`, with a DB race test for `cancelled` and `rejected`. The reviewer confirmed the test fails without the fix. `droppedRequests` was kept as pending-only. Review and security both PASS. PR https://github.com/mmlabs-online/simap/pull/253 updated.
- In progress / next: Ming merges.
- Gotchas: throwaway PG clusters now go in `mktemp -d /var/tmp/sim123-XXXX` (owned by postgres); no permission changes needed.
