# SIM-195: Lounge charge on add and upload

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security, architecture |
| Gate | none |
| Depends on | SIM-194 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/420 |

## Goal
While points are on, adding a library track to the lounge queue costs the queue price and a lounge MP3 upload costs
the upload price plus the queue price, charged once, never for a refused add.

## Scope reference
- `docs/spec-v1.md` PTS-12 *Charge on add*, *Points off*, *R6 and R7*; PRE-15 *Add* and *Member upload*.
- D182 (decisions 2, 6, 7), D183 (OQ-194 option (a), OQ-200), D168 (request id).

## Scope
- Lounge add: under the per-room task, run every PRE-15 refusal (`already_queued`, `queue_limit`, `queue_full`, …)
  **before** the commit; then, in the transaction, lock the member row `for no key update`, read the prices, check
  the balance (422 `not_enough_points`), insert the `music_queue` row (ref = request id); commit; then append to
  the in-memory queue with no await in between (OQ-194 option (a)).
- Each queue item stores `paid` (queue price paid, 0 when free) and its item id (OQ-200).
- Lounge upload: cheap balance preflight before the body or Drive; authoritative `music_upload` + `music_queue` rows
  inside the library insert transaction (rollback removes the Drive file); request id looked up before the Drive
  write so a re-send creates no second track. If the append fails after commit (room no longer a lounge), refund the
  queue price as `music_refund` (actor `system`).
- Optional `expectedPrice` → 409 `price_changed` (OQ-200).
- Points off: free, no rows, as today.

## Out of scope
- Skip and refunds for items that leave the queue (SIM-196); prices page (SIM-197); panel UI (SIM-198).

## Acceptance criteria
- [ ] Points on: an add writes one `music_queue` row of −queue price and queues the item; a refused add writes nothing.
- [ ] Points on: an upload writes −upload price and −queue price with the track; a short balance is 422
      `not_enough_points` before any Drive write.
- [ ] A re-send with the same request id charges once and returns the first result; two parallel adds by one member
      cannot overspend.
- [ ] A price of 0 writes no row; points off writes no row and behaves exactly as today.
- [ ] A stale `expectedPrice` answers 409 `price_changed` with nothing written; auth codes come only from the wrapper (R7).

## Technical notes
- Files (architect consult): `src/server/music/lounge.ts` (`checkInLocked` lock upgrade, add path ~265–331,
  `reserveLoungeUpload` ~366), `src/server/music/library.ts` (`storeTrack` charge hook under the `simap.music`
  advisory lock), `src/lib/music/lounge.ts` (`LoungeItem.paid`), `src/server/points/*` (reuse the unlock pattern in
  `unlock.ts`), validators, error codes.
- Risk: the member lock now also serialises with presence writes (accepted in the consult). Verify no path takes the
  member row before the `simap.music` advisory lock.

## Test plan
- Unit: add planning before commit, price 0, points off, `paid` on the item.
- DB: charge rows, refusal writes nothing, re-send idempotency, parallel overspend, upload rollback removes Drive file.

## Notes / answers from Ming
- 2026-12-10: D182 (answers 1–8) and D183 ("theo mặc định hết": OQ-194 option (a), OQ-195 to OQ-204 defaults).

- 2026-12-10: Plan approved (2026-12-10, batch 2026-12-10-6). Ming: "duyệt hết, theo mặc định; cho merge SIM-195, SIM-196, SIM-197, SIM-198" — every blocking question takes its default.
- Merge approved (2026-12-10, batch 2026-12-10-6).

## Handoff

### 2026-12-10 — claude — DONE
- Agent calls: 6 (api-platform-engineer ~49k, software-architect ~77k, planner ~156k, implementer ~139k, reviewer ~101k, security-ai-generated-code-auditor ~87k; in/out split not reported)
- Done: charge on add and upload, deterministic upload id, refund when the append fails; review PASS attempt 1, no 🔴; PR #420.
- In progress / next: CI, then merge under the batch rule (Medium, merge approved).
- Gotchas: 🟡 upload reusing an add's requestId → 500 (follow-up); do not release to cookie-on orgs before SIM-198.
