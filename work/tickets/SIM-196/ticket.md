# SIM-196: Lounge member skip and refunds

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, security, architecture |
| Gate | none |
| Depends on | SIM-195 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-10 |
| Claimed by | claude@2026-12-10T15:16Z |
| PR | https://github.com/mmlabs-online/simap/pull/423 |

## Goal
A member checked in to the lounge can skip the playing item (free on their own, the skip price on another's), the
skipped owner gets 50% back anonymously, and paid items that leave the queue without playing are refunded.

## Scope reference
- `docs/spec-v1.md` PTS-12 *Skip*, *Refund to the skipped owner*; PRE-15 *Member skip*, *Remove*, day end.
- D182 (decisions 1, 3, 4, 5), D183 (OQ-195 to OQ-198, OQ-202, OQ-203).

## Scope
- New route `POST /api/rooms/:id/music/queue/:itemId/skip` (members with an active check-in in the lounge). In the
  room task: if `itemId` is not the playing head → 200, nothing skipped or charged. Own item → skip, no rows.
  Another's item → one transaction: lock skipper `for no key update`, check balance (422 `not_enough_points`), insert
  `music_skip` (−skip price, ref = item id), insert the owner's `music_refund` (ceil(paid / 2), actor `system`, ref =
  item id, no row when 0); commit; then advance the queue.
- Points off: own item skip only; another's item 422 `not_allowed` (OQ-203).
- Refunds without a skip (OQ-195): a paid item that leaves before it starts (Admin remove, track hidden or deleted,
  room disabled or unmarked) → full `paid` back; cut short while playing → ceil(paid / 2); deactivated member → none;
  upload price never. Day end (OQ-196): refunds written by the first lounge read or write of the new work date,
  before the stale items are dropped; items that ended before midnight count as played. Restart: no refund.
- The (owner, `music_refund`, item id) key makes every refund at most once.

## Out of scope
- Persisting the queue (not taken, D183); notifications to the owner (OQ-201); panel UI (SIM-198).

## Acceptance criteria
- [ ] Skipping another's playing item charges the skip price once and refunds the owner ceil(paid / 2) with actor `system`.
- [ ] Skipping one's own item is free and writes no row; a stale or parallel second skip is 200 with nothing charged.
- [ ] Admin remove, track hide/delete and room disable/unmark refund pending paid items in full and a playing one by
      half; a deactivated member's items get nothing.
- [ ] Day-end refunds are written once on the first lounge access of the new work date.
- [ ] No API response or history row names the skipper to the owner; R6 (other org → 404) and R7 hold.

## Technical notes
- Files: new skip route under `src/app/api/rooms/[id]/music/queue/[itemId]/skip/`, `src/server/music/lounge.ts`
  (drop paths: `removeFromLounge`, `normalizeLocked` trim, `syncLounges`, `clearLounge(Locked)`, `setLoungeMark`),
  `src/lib/music/lounge.ts` (`settle` split into ended/dropped), `src/server/points/history.ts` (refund label, no actor name).
- Risk: `syncLounges` and `clearLoungeLocked` become async DB writers; a failed refund write is logged (no member id +
  track pair in logs) and lost.

## Test plan
- Unit: skip planning, refund rounding, settle split, points-off rules.
- DB: skip charge + refund in one transaction, parallel skips, refund-once key, each drop path.

## Notes / answers from Ming
- 2026-12-10: D182 (answers 1–8) and D183 ("theo mặc định hết": OQ-194 option (a), OQ-195 to OQ-204 defaults).

- 2026-12-10: Plan approved (2026-12-10, batch 2026-12-10-6). Ming: "duyệt hết, theo mặc định; cho merge SIM-195, SIM-196, SIM-197, SIM-198" — every blocking question takes its default.
- Merge approved (2026-12-10, batch 2026-12-10-6).

## Handoff

### 2026-12-10 — claude (batch 2026-12-10-6, BUILD)
- Implement attempt 1, then review PASS. Security review: no 🔴/🟡, only 💭 notes.
- Rebased on main after #420 and #422.
- Checks: format, typecheck, layers, test (8390 passed), test:db (1098 passed), build.
- PR https://github.com/mmlabs-online/simap/pull/423 (tier medium, Merge approved). It will be auto-merged if CI is green.
- Agents used: consult ×3, planner, implementer, reviewer, security auditor.
- Next: SIM-196.1 (the other drop paths and day end).
