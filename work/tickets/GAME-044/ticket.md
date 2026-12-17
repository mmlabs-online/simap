# GAME-044: Draw the Butterfly, Snake and Snowman pets

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/511 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Claude draws three more pets, Butterfly, Snake and Snowman, in MetroCity style and packs them into the sprite atlas for Ming's review, so GAME-045 can seed them.

## Scope reference
Spec VIS-08 *Art*; D218 (Ming: three more built-in pets); D138 (Claude draws, Ming reviews, no AI generators); OQ-251 (cell size), OQ-252 (frame set), OQ-256 (keys). Follows GAME-038.

## Scope
- Pixel grids for the three pets in `scripts/sprites/pets.mjs`, next to the GAME-038 pets; `pnpm sprites:pets` exports `assets/art/export/pet.{butterfly,snake,snowman}.*.png` and the review sheet in `.cache/`; `pnpm sprites:pack --keep-atlas`.
- Keys `pet.<key>.walk.{s,e,n}.{0..3}`, `pet.<key>.sit.{s,e,n}`, `pet.<key>.sleep` (`w` mirrored), keys `butterfly`, `snake`, `snowman`; `keys.json` registry and `itemKeys` for slot `pet`.
- Motion per pet: the butterfly flutters low above the floor (wings open and close in the walk frames; `sit` = perched with wings folded); the snake slithers (body wave in the walk frames; `sit` = coiled, head up); the snowman hops (squash and stretch in the walk frames; `sleep` = eyes closed, slumped). All three keep a readable outline on the dark map background (the GAME-038 black-cat lesson).
- Ming's reference pictures are for the concept only: original art, not traced or copied (D218).
- `docs/art/style-guide.md` pet section lists the new pets.

## Out of scope
- Seeding the items in the database (GAME-045); any change to how pets move or rest on the maps (GAME-040/041).

## Acceptance criteria
- [ ] 3 pets, 16 frames each (OQ-252 frame set), packed by `pnpm sprites:pack`; never recolourable (no index colours).
- [ ] Each pet fits the OQ-251 cell and reads clearly on both the light and the dark map background.
- [ ] Ming reviews the contact sheet before merge (D138); his answer is recorded in this ticket.
- [ ] Keys resolve through the renderer fallback; the atlas stays within its size limit; tests pin the new key list.
- [ ] The 4 existing pets' exported frames are unchanged.

## Technical notes
- Files: `scripts/sprites/pets.mjs`, `assets/art/export/pet.*.png`, `public/sprites/office.png/json`, the pet key registry and its tests, `docs/art/style-guide.md`.
- Must merge before GAME-045, so no seeded item points at a missing key.
- Art is code-drawn; no licence row needed.

## Test plan
- Unit: key list, manifest entries, mirroring, existing frames unchanged.
- Manual (Ming): contact sheet review, on light and dark backgrounds.

## Notes / answers from Ming
- 2026-12-17 Ming (D138 review of `work/tickets/GAME-044/contact-pets.png`, PR #511): "Duyệt hình" — contact sheet approved as drawn (attempt 1); plan Decisions 1–5 keep their defaults.
- 2026-12-17 Ming: "tôi muốn tạo pet là con bươm bớm, con rắn, con người tuyết như ảnh"; chose built-in pets for every org at 500 cookies (D218).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from Ming's request (D218).
- 2026-12-17 — claude — PLANNING: consult frontend-developer; plan READY (medium, no High path, Gate none). Defaults for Decisions 1–5 taken; Ming can change them at the contact-sheet review (D138).
- 2026-12-17 — claude — REVIEW attempt 1: PASS (all checks green, 10385 tests; 488 pre-GAME-044 frames unchanged; R4 clean). Art findings for Ming: butterfly smallest and weakest (closed-wing dot, side stick, sleep like a leaf); snake front/back reads as a blob; snowman clearest. Waiting for Ming's contact-sheet answer (D138, AC3) before merge.
### 2026-12-17 — claude — DONE
- Agent calls: 4 (frontend-developer×1 60k, planner×1 55k, implementer×1 102k, reviewer×1 63k).
- Done: PR #511 opened (tier medium). Claim cleared.
- Next: Ming reviews `contact-pets.png` (D138, AC3) and answers in the ticket before merge; a redraw request goes back as a rework on this branch. Then GAME-045.
- Gotchas: any other atlas repack before merge forces re-running the fixture and the pack (and bumps `OFFICE_ATLAS_VERSION`).
- 2026-12-17 — claude — Ming approved the contact sheet ("Duyệt hình"); AC3 met. PR #511 ready for Ming to merge.
- 2026-12-17 — claude — MERGED: Ming merged PR #511.
