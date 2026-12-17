# GAME-047: Draw the Chibi boy pet

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/528 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Claude draws the Chibi boy pet in MetroCity style and packs it into the sprite atlas for Ming's review, so GAME-048 can seed it.

## Scope reference
Spec VIS-08 *Art*; D223 (Ming: Chibi boy pet); D138 (Claude draws, Ming reviews, no AI generators); OQ-251 (cell size), OQ-252 (frame set), OQ-256 (keys). Follows GAME-044.

## Scope
- A pixel grid for the Chibi boy in `scripts/sprites/pets.mjs`, next to the GAME-038 / GAME-044 pets; `pnpm sprites:pets` exports `assets/art/export/pet.chibi_boy.*.png` and the review sheet in `.cache/`; `pnpm sprites:pack --keep-atlas`.
- Keys `pet.chibi_boy.walk.{s,e,n}.{0..3}`, `pet.chibi_boy.sit.{s,e,n}`, `pet.chibi_boy.sleep` (`w` mirrored); `keys.json` registry and `itemKeys` for slot `pet`; `PET_IDS` gets `chibi_boy` after `snowman`.
- Look (D223), kept readable at pet size: messy black hair with a cowlick, big brown eyes, blush, white jacket with black sleeves and a plain blue round badge (no emblem, no text), black trousers, white shoes. Readable outline on the light and the dark map background.
- **Size (Ming, 2026-12-17, amends OQ-251 for this pet):** the Chibi boy is a standing human, taller than the owner's character (character art is a 32 x 32 cell, about 32 px tall): about 36-40 px tall in its own larger cell (e.g. 32 x 48, feet at the bottom centre). Its frames, rest tile, depth, shadow, click box and picker preview must work with that cell; the 16 x 16 pets are unchanged.
- Motion: walks upright on two legs like a person, never crawling (legs alternate in the walk frames); `sit` = standing and waving both hands (as in the reference); `sleep` = lying down, eyes closed.
- The reference picture (`work/tickets/GAME-047/reference/concept.png`) is a concept reference only: original art, not traced or copied (D223, as D218).
- `docs/art/style-guide.md` pet section lists the new pet, its palette and its `PET_BANDS` heights.

## Out of scope
- Seeding the item in the database (GAME-048); any change to how the other pets move, rest or fly (GAME-040/041/046).

## Acceptance criteria
- [ ] 1 pet, 16 frames (OQ-252 frame set), packed by `pnpm sprites:pack`; never recolourable (no index colours).
- [ ] It stands and walks upright, is taller than the owner's character on the map, and reads clearly on both the light and the dark map background (in-map screenshot next to a character).
- [ ] The larger cell works wherever pets are drawn: check-in map (follow, rest, sleep), room maps, GAME-042 hearts click box, the picker / Characters preview; the 16 x 16 pets' output is unchanged.
- [x] Ming reviews the contact sheet before merge (D138); his answer is recorded in this ticket.
- [ ] The key resolves through the renderer fallback; the atlas stays within its size limit; tests pin the new key list.
- [ ] The 7 existing pets' exported frames are unchanged.

## Technical notes
- Files: `scripts/sprites/pets.mjs` (+ `pets.test.ts`), `assets/art/export/pet.chibi_boy.*.png`, `public/sprites/office.png/json`, `src/lib/sprites/wardrobe.ts` (`PET_IDS`) and its tests, the key registry, `docs/art/style-guide.md`.
- Must merge before GAME-048, so no seeded item points at a missing key.
- Art is code-drawn; no licence row needed. The PR shows the contact sheet and an in-map screenshot (CLAUDE.md, UI PRs).
- Risk: the reference is a large illustration; at about 14 px tall only its main traits survive. Ming judges the likeness at the contact-sheet review.

## Test plan
- Unit: key list, manifest entries, mirroring, `PET_BANDS`, existing frames unchanged.
- Manual (Ming): contact sheet review, on light and dark backgrounds.

## Notes / answers from Ming
- 2026-12-17 Ming: "thêm 1 con pet, là con này, giống ảnh anime nhất có thể" (reference picture); "Có sẵn, 500 cookie"; name "Chibi boy"; rest pose "Vẫy hai tay" (D223).

- 2026-12-17 Ming (after seeing attempt 1): "đây là con người nên đi dạng đứng chứ không có bò, chiều cao sẽ cao hơn character"; size answer: "Cao hơn character" (about 36-40 px, own larger cell). Re-plan.
- 2026-12-17 Ming: "tôi muốn vẽ nó theo phong cách chibi giống ảnh tôi gửi" — chibi proportions like the reference (big head about half the height, large round eyes with highlights, blush, short arms and legs, soft rounded silhouette); original pixel art, not traced (D223 amendment).
- 2026-12-17 Ming (D138 review of `work/tickets/GAME-047/contact-pets.png` and the screenshots, PR #528): "Duyệt hình" — approved as drawn (attempt 2); plan Decisions 1-10 keep their defaults; the badge, sleep pose, dark-panel sleeves and shadow nits are accepted as is.
- 2026-12-17 Ming (after approving): "chiều ngang của nhân vật nhỏ lại xíu" — make the Chibi boy a little narrower (default: about 4 px narrower: standing ~20 px wide instead of 24, waving ~26 instead of 30; height and chibi style unchanged).
- 2026-12-17 Ming (PR #528, after attempt 3): "Duyệt cả hai" — the narrower Chibi boy is approved.

## Handoff
- 2026-12-17 — claude — BACKLOG; created from Ming's request (D223).
- 2026-12-17 — claude — attempt 1 REWORK (hand outline); rework stopped and discarded after Ming's size change; back to PLANNING for a re-plan with the larger cell.
- 2026-12-17 — claude — re-plan READY (32 x 48 cell, chibi style, plan Decisions 1-10); IN_PROGRESS, attempt 2 (full redraw).
### 2026-12-17 — claude — DONE
- Agent calls: 9 (frontend-developer×2 69k+33k, planner×2 84k+121k, implementer×3 102k+partial (stopped)+166k, reviewer×2 66k+100k; default models).
- Done: attempt 1 (14 px pet) REWORK; Ming changed size and style; re-plan; attempt 2 full redraw (32 x 48 chibi, sleep 32 x 16); review PASS (all checks green, 10569 tests); PR https://github.com/mmlabs-online/simap/pull/528 with contact sheet and screenshots.
- In progress / next: Ming reviews the likeness (D138, AC4) and records his answer here before merge; then GAME-048 (plan approval).
- Gotchas: the repack moves every frame position (shelf packer sorts by height): any ticket that repacks the atlas before merge forces a re-pack and `OFFICE_ATLAS_VERSION` / scene-prop updates. Ran on the session branch, not ticket/GAME-047.
- 2026-12-17 — claude — attempt 3 (Ming: narrower, 24→20 / 30→26 px): review PASS (sonnet reviewer 35k, implementer 70k); PR #528 updated. DONE.
- 2026-12-17 — claude — MERGED: Ming merged PR #528 (verified on GitHub).
