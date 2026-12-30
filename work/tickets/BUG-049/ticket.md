# BUG-049: A projector screen can hide a person sitting on its own row (idle animation off)

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S4 |
| Priority | P3 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | BUG-046 review, attempt 4 (2026-12-29) |
| Introduced in | BUG-046 (`main` before it draws this correctly) |
| Depends on | BUG-046 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/643 |

## Report
Found by the BUG-046 reviewer in generated rooms: 1 of 76,000 random rooms and 4 of 2,083,756 exhaustive two-seat rooms.
Ming accepted it for BUG-046 (D266).

## Environment
- Room map with idle animation off. No production report.

## Steps to reproduce
Room 6 × 5, both seats occupied with Monitor + PC, no `idle`: `desk.single` (3,2) rot 0, `desk.single` (1,2) rot 90,
`screen.projector` (2,3) rot 180.

## Expected
- The person on the screen's own row is drawn in front of the screen (PRE-09 *Drawing*), as with idle animation on.

## Actual
- The screen is painted over that person; only the hands and feet show (202 px hidden).

## Root cause
**Confirmed** in the BUG-046 review: in `placeSitters` (`src/lib/sprites/seated-cover.ts`) the sideways neighbour's desk
pushes its key, and with it the screen, past the key of the person on the screen's row.

## Scope
- Order sitters back row first, and never give a sitter a lower key than an overlapping moved thing on its row or behind it.

## Out of scope
- Any other draw order change; an editor warning for a projector on a chair's tile.

## Acceptance criteria
- [x] A regression test reproduces the bug: it fails before the fix and passes after (name the test).
- [x] In the layout above, the person on the screen's row is in front of it, and the person behind is still covered.
- [x] The existing `placement*` tests pass unchanged.
- [x] A comparison with the code before the fix shows no other visible change in generated rooms.

## Technical notes
- The exact prototyped fix and test are in `work/tickets/BUG-046/review.md`, attempt 4, Issue 1.

## Notes / answers from Ming
Ming 2026-12-29: "Mở PR BUG-046", accepting this case as its own bug.
- Plan approved (2026-12-29, batch 2026-12-29-4). Merge approved (2026-12-29, batch 2026-12-29-4). Ming: "Duyệt hết, cho merge".

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 3, tokens as reported: planner×1 sonnet 100k, implementer×1 92k, reviewer×1 sonnet (see the batch file)
- Done: sitters placed back row first and never under a moved thing on their row or behind; review PASS on attempt 1.
- In progress / next: merge under the batch rule once CI is green; last ticket of the batch.
- Gotchas: two related drawing changes are described in the PR.
