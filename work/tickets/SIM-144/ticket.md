# SIM-144: Christmas stocking cursor

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-142 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-07 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/PRNUM |

## Goal
When the org's Season cursor is on, the normal arrow becomes a pixel stocking, while every other cursor keeps its meaning.

## Scope reference
Spec SHL-06 *Season cursor*; OQ-132, OQ-133, OQ-134 (D153); D138 (original art). Decision D153.

## Scope
- Original pixel art: stocking tilted with the toe pointing up-left, 32×32 transparent PNG plus 64×64 (nearest-neighbour), outline readable on light and dark; under `public/seasons/christmas/`; Ming reviews the art.
- CSS under `@media (hover:hover) and (pointer:fine)`: `html[data-season-cursor]` sets the cursor (1x with image-set 2x, hotspot at the toe tip ≈ (2,2)), fallback `auto`.
- Zero-specificity resets so text fields keep the I-beam; explicit pointer, grab/grabbing, not-allowed, resize, move, wait, crosshair stay; plain page text shows the stocking (OQ-133).
- `forced-colors: active`: normal arrow.

## Out of scope
- Cursors for other seasons.

## Acceptance criteria
- [ ] With Season cursor on, the default arrow is the stocking on desktop pages, the sign-in screen and the map background where no other cursor applies.
- [ ] Links and buttons with a hand, text fields (I-beam), map grab/grabbing and editor cursors are unchanged.
- [ ] The click lands on the toe tip (hotspot test against the art).
- [ ] Touch devices, forced colours, or a failed image show the normal arrow.
- [ ] Ming approved the art (recorded in the ticket).

## Technical notes
- Files: `public/seasons/christmas/cursor.png`, `cursor@2x.png`, `src/styles/seasons/christmas.css`, a hotspot test.
- Risks: Safari `image-set` in `cursor`; Chrome refuses >32 px cursors near window edges (stay at 32).

## Test plan
- Unit: hotspot within the art and on an opaque pixel; CSS selector snapshot.
- Manual: Chrome, Safari, Firefox, Windows; light and dark.

## Notes / answers from Ming
- Plan approved (2026-12-07, batch 2026-12-07-1). Ming: "duyệt hết; cho merge SIM-142, SIM-143; câu hỏi theo mặc định" (batch questions 1–5 at their defaults).

## Handoff

### 2026-12-07 — claude — DONE (Ming merges after the art review)
- Agent calls: 3 in total (planner×1 sonnet 61k, fast lane; implementer×1 71k; reviewer×1 50k).
- Done: implemented attempt 1 (69be4abc); reviewer PASS; PR https://github.com/mmlabs-online/simap/pull/PRNUM. Contact sheet: work/tickets/SIM-144/stocking-contact.png.
- Next: Ming reviews the art (AC5) and merges, or asks for a redraw (edit the rows in `scripts/seasons/stocking-cursor.mjs`, then `node scripts/seasons/stocking-cursor.mjs`).
- Gotchas: out-of-plan edit to `src/lib/color/tokens.test.ts` (strips the `@layer base` block before counting season blocks); the hotspot is the white halo pixel, one pixel up-left of the dark tip; Safari `image-set` hotspot unverified.
