# BUG-045: A member sitting on the top tile of a vertical sofa is hidden behind the sofa

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Found in | local (SIM-252 review, PR #548, not yet released) |
| Introduced in | SIM-252 (vertical `sofa.e` / `sofa.w`, PR #548) |
| Depends on | SIM-252 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-18 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/550 |

## Report
Found by the SIM-252 implementer and reviewer (2026-12-18): on the lobby demo, a member sitting on the top tile of a
vertical sofa is drawn behind the sofa, so only the head shows. The demo seats the second sitter on the bottom tile to
avoid it. Ming asked to record it ("Create depth bug", 2026-12-18).

## Environment
- `next dev`, `/dev/roommap-lobby` (SIM-252 U-shaped lounge); any browser. Same in every room map that renders
  sitters on a vertical sofa.

## Steps to reproduce
1. Place a sofa at rotation 90 (`sofa.e`, footprint 1 × 2) in a room.
2. Have a member sit on its top tile (the first of its two east-facing sit spots).

## Expected
- The sitter is drawn in front of the sofa on both sit tiles, like on the bottom tile and on a horizontal sofa.

## Actual
- On the top tile the sofa's art masks the sitter's body; only the head above the sofa shows.

## Root cause
**Confirmed by code reading** (and seen in the SIM-252 demo; not yet reproduced by a test):
- A furniture item's depth line is under its **bottom row**: `sortRow` returns `i.y + i.d - 1`
  (`src/lib/sprites/placement.ts:747-749`) and its ops become occluders with `baseY: (row + 1) * TILE`
  (`placement.ts:924-929`).
- A character is masked by every occluder whose line is below its feet: `masksFor` keeps `o.baseY > feetY`
  (`src/lib/sprites/depth.ts:61-62`).
- On a 1 × 2 vertical sofa the top sit tile's feet line is one tile above the sofa's line, so the whole sofa masks the
  sitter. Horizontal sofas have one row, so this never showed before SIM-252.

## Scope
- Fix the cause above so sitters on every sit spot of a sofa draw in front of it; nothing else.

## Out of scope
- Other multi-row furniture that is not sittable; new art.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (e.g. a `placement` /
  `depth` unit test: `masksFor` for a sitter on the top tile of a rotation-90 sofa returns no sofa op).
- [ ] A member sitting on either tile of a vertical sofa (east and west) is drawn in front of the sofa; the bottom tile
  and the horizontal sofa are unchanged; a walker passing behind the sofa is still masked.
- [ ] The lobby demo seats a member on the top tile (as the SIM-252 plan first intended) and the PR shows it.
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/sprites/placement.ts` (occluder lines for sittable items), `src/lib/sprites/depth.ts`,
  `src/app/dev/roommap-lobby/*` (demo seat), tests next to them.
- Possible fixes for the planner: per-column/per-row occluder lines for sittable furniture, or exempt a sitter from the
  occluders of the item it sits on.
- Test level: the bug test level in `.claude/loop.config.md`; a one-off scripted check recorded in impl-log when that
  level cannot see the bug.

## Notes / answers from Ming
- 2026-12-18: Renumbered BUG-044 → BUG-045 (BUG-044 was taken on main by "lobby spawn in a closed pocket").
- 2026-12-18: Ming reported the same bug from a real room with stacked vertical sofas (screenshot: two columns of three vertical sofas; a member's name tag shows on a sofa, the character is hidden). Added a stacked-sofas regression test; it fails on main and passes with the fix.
- 2026-12-18: Ming chose "C. Sửa luôn rồi mở PR"; fixed on the SIM-252 branch; PR #548 was squash-merged before the fix landed, so the fix ships in PR #550.

## Handoff

### 2026-12-18 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 51k, implementer×1 default 51k, reviewer×1 sonnet 34k)
- Done: recorded; fast-lane plan; regression tests failed before the fix (2 of 4) and pass after; review PASS; PR #550 (PR #548 merged first).
- In progress / next: PR #550 merged 2026-12-18 (before the renumber); this follow-up restores BUG-044 (lobby spawn), moves the sofa bug to BUG-045 and adds the stacked-sofas test.
- Gotchas: fix only moves the occluder line of sittable fixtures; draw order unchanged.

### 2026-12-18 — claude — DONE
- Agent calls: 0
- Done: renumbered BUG-044 → BUG-045 (ID collision on main) and merged origin/main; added a stacked-vertical-sofas regression test from Ming's report (fails with main's `placement.ts`, passes with the fix); format ✓ typecheck ✓ check:layers ✓ test ✓ (10887 passed, 7 skipped).
- In progress / next: PR #550 merged 2026-12-18 (before the renumber); this follow-up restores BUG-044 (lobby spawn), moves the sofa bug to BUG-045 and adds the stacked-sofas test.
