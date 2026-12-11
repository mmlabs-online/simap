# SIM-196.1: Lounge refunds on drop paths and day end

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, architecture |
| Gate | none |
| Depends on | SIM-196 |
| Needs Ming | — |
| Attempts | 3 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/427 |

## Goal
Paid lounge queue items that leave without a member skip or an Admin remove are refunded per OQ-195 / OQ-196: in full
when they had not started, by half when cut short, nothing for a deactivated member.

## Scope reference
- `docs/spec-v1.md` PTS-12 *Refund to the skipped owner* (other exits), PRE-15 day end; §11 OQ-195, OQ-196.
- D182, D183. Split from SIM-196 (batch 2026-12-10-6, question 11, Ming 2026-12-10: "theo mặc định"); questions 22
  (room delete refunds like disable) and 23 (item playing at midnight: half) answered with their defaults.
- Full sketch: `work/tickets/SIM-196/plan.md` → *Proposed SIM-196.1*.

## Scope
- `src/lib/music/lounge.ts`:
  - add `settleSplit(s, now) → { next, played[], cut: LoungeItem | null, dropped[] }`, and keep `settle()` as a thin
    wrapper around it;
  - on an earlier work date, use the cutoff `endOfWorkDate(s.workDate)` (UTC+7 midnight): items with
    `start + duration ≤ cutoff` are played, the item playing at the cutoff is `cut`, the rest are `dropped`;
  - add `refundsOf(cut, dropped)`: `ceil(paid/2)` for the cut item, `paid` for the dropped ones, amounts of 0 left
    out.
- `normalizeLocked` (`src/server/music/lounge.ts:136-159`):
  - use `settleSplit`; on a date roll, refund the cut and dropped items;
  - split the trim predicate (:152) in two:
    - track gone and adder active → refund, using `dropRefund` (half for the playing head, else full);
    - adder inactive → no refund;
  - order: plan → memory and signal → `await writeMusicRefunds` in try/catch, logging
    `{ event: "lounge_refund_failed" }`.
- `syncLounges(db, scope, trackId)` (:485-505): the body becomes `normalizeLocked` (the hidden or deleted track is
  already committed, so the backstop trims and refunds it). Callers: `library.ts:358`, `:442`.
- `clearLoungeLocked(db, scope, room, now, lounge): Promise<void>`:
  - `settleSplit` first: a stale date uses the day-end rules; otherwise the head gets half and the rest full;
  - then delete, signal and refund;
  - `clearLounge`, `stopRoomMusic`, `dropJukebox` and `setLoungeMark` take `(db, scope, …)`;
  - `setLoungeMark(false)` (`playback.ts:250`) calls `clearLoungeLocked` instead of `lounge.delete`;
  - callers to update: `lounge.ts:171`, `playback.ts:123/185/198/250`, `rooms.ts:215/345` and `disable.ts:213`.
- Update the tests the signature changes break: `lounge.unit.test.ts:252-294`, `playback.unit.test.ts:106-128` and
  the `rooms.test.ts` mock (:15).

## Acceptance criteria
- [ ] Hiding or deleting a track (the uploader's own delete included) refunds every other member's pending paid item
      of it in full and the playing one by half.
- [ ] Disabling the room, clearing the lounge mark or deleting the room (Question 11) refunds pending paid items in full
      and the playing one by half.
- [ ] A deactivated member's dropped items get no refund, on every path.
- [ ] On the first lounge read or write of a new UTC+7 work date, the stale items are refunded once, before they are
      dropped:
      - items that ended before midnight count as played (no refund);
      - the item playing at midnight gets half (Question 12);
      - the rest get their full `paid`.

      A second read writes nothing.
- [ ] A refund write failure never blocks the read or the drop. It is logged as `{ event: "lounge_refund_failed" }`
      with no ids.
- [ ] Refunds are written while points are off too (Question 7). The upload price is never refunded. A restart refunds
      nothing (OQ-196).

## Test plan
- Unit: `settleSplit` midnight edges (an item ending exactly at the cutoff counts as played; an item starting exactly at
  it is dropped) and `refundsOf`.
- DB: each drop path (hide, delete, disable, unmark, room delete, deactivation, day end), refund-once on a repeat read,
  and a failing write that is logged and the queue still cleared.

## Technical notes
- Risks:
- `syncLounges` and `clearLoungeLocked` become async DB writers inside room tasks. All callers already run after their
  commit, and no room task holds a DB transaction while it awaits another task (architect R-d).
- Day-end refunds depend on the lounge being read before a restart (accepted, OQ-196).

## Notes / answers from Ming
- 2026-12-10: created from the approved SIM-196 split (batch 2026-12-10-6).

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 10, about 660k tokens in total, from the reported subagent usage. Broken down:
  - api-platform-engineer ×1, about 46k
  - software-architect ×1, about 82k
  - planner ×1, about 123k
  - implementer ×3 (opus, opus, sonnet), about 107k, 30k and 26k
  - reviewer ×3 (opus, opus, sonnet), about 93k, 33k and 24k
  - security auditor ×1, about 65k
- Done:
  - Refunds on every drop path and at day end.
  - The add-path midnight roll (F1).
  - One signal from setLoungeMark (F2).
  - Backstop clears (F3).
  - Write-first ordering, following the OQ-196 wording.
- Reworks: 1 added the missing delete-path test for another member's item; 2 fixed a test name.
- PR https://github.com/mmlabs-online/simap/pull/427 is waiting for Ming to review and merge.
- Next: Ming decides A1 (the uploader's own item is refunded) and A2 (align `removeFromLounge`).
- Gotchas:
  - `GET .../music` writes refunds by design.
  - A failed refund is lost; watch `lounge_refund_failed`.
