# BUG-046: A seated character behind a tall item is painted over it

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Found in | main, dev page `/dev/tet-decor` in SIM-255 (2026-12-23) |
| Introduced in | unknown (before SIM-255) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 3 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/621 |

## Report
Seen by the agent in the SIM-255 screenshot `work/tickets/SIM-255/screenshots/dev-tet-decor.png`: people at the back
desks are drawn on top of the crowns of the mai and đào trees that stand in front of them. Ming, 2026-12-23: "Tạo ba
ticket lỗi".

## Environment
- Room map, any browser. Not a production report. The live map with a sign-in was not viewed.

## Steps to reproduce
1. Run `pnpm dev` and open `/dev/tet-decor`.
2. Look at the seated people one or two rows behind the tall trees.

Same layout by script: a desk at (1,1) with a seated member and `decor.xmas.tree`, `decor.tet.mai`, `decor.tet.dao` or
`plant.tall` at (1,3).

## Expected
- PRE-09 *Drawing* (`docs/spec-v1.md:2277`): characters, sitting ones included, are depth-sorted with the furniture by tile
  row, so the tree crown covers part of the person behind it.

## Actual
- The whole seated person is drawn over the crown. Walking and standing characters are hidden correctly.

## Root cause
**Confirmed** in the SIM-255 review by running `buildDrawList` and `layerPainters` with the layout above (review.md,
"Open point"):
- Idle animation on: `src/lib/sprites/placement.ts:962` gives a seated character a mask that holds only its own desk, and
  only when it faces south. `idlePainters` (`src/lib/sprites/idle.ts:50`) uses that mask as it is, so no other furniture in
  front hides the character. Walkers use `masksFor` with all occluders (`src/lib/sprites/depth.ts:61`).
- Idle animation off: draw operations sort by layer first, and a seated character is an avatar operation, so it is drawn
  after all furniture. Only a character behind its own desk is ranked with the furniture (`placement.ts:335`).

## Scope
- Make furniture in front of a seated character hide it, with idle animation on and off.

## Out of scope
- Name tags, bubbles and seat-state overlays: they stay above everything (PRE-09).
- New art or anchor changes.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (name the test).
- [ ] A seated character is partly hidden by a tall item in front of it, with idle animation on and off, in all four
      facings; an item behind it still does not cover it.
- [ ] A character's own chair and desk, a vertical sofa (BUG-045) and side-by-side seats look as before.
- [ ] The VIS-05 performance bar still holds.
- [ ] All checks pass; the PR shows before and after screenshots of `/dev/tet-decor`.

## Technical notes
- Files: `src/lib/sprites/{placement,idle,depth}.ts` and their tests.
- Risk: masking a seated character with its own chair or sofa would bring BUG-045 back.
- Useful before Tết: tall mai and đào trees make the bug easier to see.

## Notes / answers from Ming
Ming 2026-12-29, on the second escalation, option 1: "Mở PR BUG-046". The rare projector case is accepted here and becomes BUG-049 (D266).
Ming 2026-12-29, on escalation.md option 1: "Sửa BUG-046 thêm một lần". One more attempt beyond the loop limit is allowed.

## Handoff
- 2026-12-23 — claude — recorded; record PR https://github.com/mmlabs-online/simap/pull/577

### 2026-12-29 — claude — ESCALATED
- Agent calls: 7, tokens about 813k plus the attempt 3 review at 119k (planner ×1 sonnet 145k; implementer ×3 225k, 78k, 121k; reviewer ×3 131k, 112k, 119k; in/out split not reported)
- Done: the reported bug is fixed and checks are green; three blockers found in review, two fixed.
- In progress / next: Ming picks an option in escalation.md; recommended is one more attempt with the one-line fix in the attempt 3 section of review.md.
- Gotchas: every blocker was with idle animation off. Compare painted pixels against `main`, not bounding boxes.

### 2026-12-29 — claude — ESCALATED (second time)
- Agent calls: 2 (implementer ×1 126k; reviewer ×1, tokens not reported when this was written)
- Done: attempt 4 fixed its blocker and one more regression; checks green; screenshots still match.
- In progress / next: Ming picks an option in escalation.md, *Second escalation*. Recommended: accept the rare projector case, open the PR, record a bug.
- Gotchas: the exact fix and test for the projector case are in review.md, attempt 4.

### 2026-12-29 — claude — DONE
- Agent calls: 0 (the attempt 4 review reported 161k tokens)
- Done: Ming accepted the rare projector case (BUG-049, D266); PR opened.
- In progress / next: Ming merges, and confirms that desks do not cover people (PRE-09 wording).
- Gotchas: the last review verdict is REWORK; the acceptance is Ming's decision, not a PASS.
