# BUG-015: Check-in map does not always show members' names (some seats fall back to a nameless dot, names only on hover); tags sit by the desk, not above the character's head

| Field | Value |
|---|---|
| Type | bug |
| State | DONE |
| Severity | S2 |
| Priority | P1 |
| Size | M |
| Areas | ui, ux |
| Gate | plan-approval |
| Found in | unknown (Ming, 2026-12-06) |
| Introduced in | SIM-060 (presence view name tags, `src/lib/sprites/tag-layout.ts`) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/307 |

## Report
Ming, 2026-12-06: "ở home checkin, trên map không luôn hiện tên user trên seat, chỉ khi hover vào mới thấy, còn tên
sẽ hiện trên đầu nhân vật" — on the home check-in map a user's name is not always shown on their seat, it only shows
on hover; the name should show above the character's head.
The screenshot of BUG-014 also shows a tag (`hasan…`) on the desk top below the character's head, and the next seat's
tag cut off at the map edge.

## Environment
- Home (`/`, check-in home for Users) and `/checkin`, presence view (`RoomMap` with `presenceView`), any browser.
  Most visible in rooms with adjacent desks.

## Steps to reproduce
1. Several members check in to a room whose desks are adjacent (e.g. rows of 2-tile desks).
2. Open the home check-in map without hovering.

## Expected
- Spec PRE-06 / D80: in the presence view every occupied seat's name tag is **always visible** and stays readable when
  seats are adjacent ("no overlap: offset, stack or truncate, with the full name on hover/focus") — never name-less.
- Ming 2026-12-06: the tag sits **above the character's head** (follows the character, not the desk box).

## Actual
- When no candidate slot is free, `layoutTags` drops the name and draws a 10 px marker-only dot inside the seat rect;
  the name is then only in the hover/focus tag (`SeatOverlay.tsx:248-277`).
- Tags are placed against the seat box (desk footprint), above or below it and up to two rows further out, so a tag
  can land on another desk, below the desk, or over the character's body instead of above the head.

## Root cause
**Confirmed** (code read + a one-off Vitest probe of `layoutTags`, not committed):
- `src/lib/sprites/tag-layout.ts:73-88`: candidates are relative to the seat rect (`s.top - TAG_H - GAP` /
  `s.top + s.h + GAP`, ± 2 rows); `:98-103`: no free slot → `kind: "dot"` with no text.
- `src/ui/roomlayout/SeatOverlay.tsx:219-231`: the seat rect passed in is the desk footprint (`list.seats`), not the
  character's position (chair spot `chairX/chairY` / avatar head).
- Probe: a 6×4 grid of 2-tile desks at 1.0× (64×32 px, rows 64 px apart) → 4 of 24 seats became dots
  (`r2s2, r3s1, r3s2, r3s4`); a 4×2 grid of adjacent desks → tags scattered to y = 16…178 px for desks at y = 64…128,
  some on the other row's desks.

## Scope
- Every occupied seat in the presence view shows a readable name tag at all times (no name-less dot); crowded tags
  truncate (full name on hover/focus) or stack, but keep a visible name.
- Anchor each tag above its character's head (the chair spot / standing spot of the seat, D107), centred, then resolve
  overlaps from there.
- Keep away/neutral looks, the away cue and open desk tags (D77) as today.

## Out of scope
- Non-presence map views (D50 hover-only stays).
- Bubble placement (D92), unless it must move to avoid the new tag position.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (e.g. in
      `tag-layout.test.ts`: the 6×4 adjacent-desk grid above yields a tag with text for every seat, none `dot`; and a
      tag's anchor is above the seat's character spot).
- [ ] The expected behaviour above holds at 1.0× and at the fit zoom below 1.0× (D91).
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/sprites/tag-layout.ts`, `src/ui/roomlayout/SeatOverlay.tsx`, possibly `src/lib/sprites/placement.ts`
  (expose the character/head rect per seat in `DrawList.seats`), tests.
- "Above the head" is Ming's placement rule from this report; the planner records it next to D80 in the plan.
- Test level: Vitest unit test.

## Notes / answers from Ming
Waiting for Ming: plan approval (P1 policy `high-paths+P1`; M-143)
- 2026-12-06 Plan approved (Ming: "duyệt plan BUG-015"), including the three assumptions in the plan.

## Handoff

### 2026-12-06 — claude — BLOCKED
- Agent calls: 3 (frontend-developer×1 consult 30k, ux-architect×1 consult 29k, planner×1 default model 82k; totals as reported by the Agent tool)
- Done: consult (frontend, ux), plan.md READY (anchor tags above the character's head via new `SeatBox.spotX/headY`, remove the name-less dot, stack/truncate, D80 amendment row).
- In progress / next: Ming approves the plan (M-143), then implement on top of BUG-014 (both touch `src/lib/sprites/placement.ts`).
- Gotchas: shallow clone — `git log` cannot date the origin; tag widths are estimated (`CHAR_W`), wide glyphs may still overlap.

### 2026-12-06 — claude — DONE
- Agent calls: 4 after approval (implementer×2 default 71k + 41k, reviewer×2 default 59k + resumed run after a usage-limit stop; totals as reported by the Agent tool)
- Done: tags anchored above the character's head (`SeatBox.spotX/headY`), name-less dot removed, plan try order with row-0 slot reservation, D148 (renumbered from D146 at merge: main took D146/D147 in #303); regression test fails on the old code on the dot check (5 dots at 1×, 6 at 0.75×) and passes now; all checks green. PR https://github.com/mmlabs-online/simap/pull/307 (#302 merged before the fix, with the record only).
- In progress / next: Ming reviews and merges; visual check of tags vs the row above and D92 bubbles.
- Gotchas: attempt 1's `crowded` rule truncated almost every tag (REWORK); `verify.test.ts` has a one-second `exp` timing flake (unrelated).
