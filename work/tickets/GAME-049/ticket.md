# GAME-049: Draw the Coat boy pet

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-047 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/528 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Claude draws a second chibi human pet, the Coat boy, in the same 32 x 48 chibi style as the Chibi boy and packs it into the sprite atlas for Ming's review, so GAME-048 can seed it.

## Scope reference
Spec VIS-08 *Art*; D224 (Ming: Coat boy pet); D223 as amended (32 x 48 human pet cell, chibi style); D138 (Claude draws, Ming reviews); OQ-252 (frame set). Follows GAME-047 (per-pet cell support in `scripts/sprites/pets.mjs`).

## Scope
- Grids for `coat_boy` in `scripts/sprites/pets.mjs`, reusing GAME-047's per-pet cell (32 x 48 walk/sit, 32 x 16 sleep) and the Chibi boy's body parts where it helps; `pnpm sprites:pets` exports `assets/art/export/pet.coat_boy.*.png`; `pnpm sprites:pack --keep-atlas`.
- Keys `pet.coat_boy.walk.{s,e,n}.{0..3}`, `pet.coat_boy.sit.{s,e,n}`, `pet.coat_boy.sleep` (`w` mirrored) in `keys.json`; script `PET_IDS` gets `coat_boy` after `chibi_boy` (the lib `PET_IDS` follows in GAME-048, as in GAME-047).
- Look (D224): messy black hair, blue eyes with highlights, smile, blush, long beige coat over a dark grey hoodie and a striped shirt, black cargo trousers, dark shoes; about the Chibi boy's final width (standing ~20 px, Ming 2026-12-17) and height; every pixel outlined; readable on the light and the dark map background. Distinct from the Chibi boy at a glance (coat colour, blue eyes, smile).
- Motion: walks upright; `sit` = standing as in the reference (one hand in the coat pocket, the other holding the coat, smiling); `sleep` = lying down, eyes closed.
- The reference picture (`work/tickets/GAME-049/reference/concept.webp`) is a concept reference only: original art, not traced.
- `docs/art/style-guide.md` pet section lists the new pet, its palette and bands.

## Out of scope
- Seeding (GAME-048); renderer changes; any change to the 8 existing pets' frames.

## Acceptance criteria
- [ ] 1 pet, 16 frames (OQ-252 frame set) in the D223 cells, packed by `pnpm sprites:pack`; never recolourable.
- [ ] Stands and walks upright, taller than the owner's character, readable on light and dark; every pixel outlined.
- [x] Ming reviews the contact sheet and the in-map screenshot before merge (D138); his answer is recorded in this ticket.
- [ ] The key resolves through the renderer fallback; the atlas stays within its size limit; tests pin the new key list.
- [ ] The 8 existing pets' exported frames are unchanged (fixture of the pre-GAME-049 atlas).

## Technical notes
- Files: `scripts/sprites/pets.mjs` (+ `pets.test.ts`, a new pre-GAME-049 atlas fixture in `committed-atlas.test.ts`), `assets/art/export/pet.coat_boy.*.png`, `public/sprites/office.png/json`, `src/lib/sprites/keys.json`, the golden snapshot, `OFFICE_ATLAS_VERSION` / scene props in `src/ui/announcements/officeScene.ts` if the repack moves them, `docs/art/style-guide.md`.
- Runs after GAME-047 is merged (needs its per-pet cell support and atlas).
- PR: contact sheet + in-map screenshot next to a character and the Chibi boy (CLAUDE.md UI PR rule).

## Test plan
- Unit: key list, cells, bands, upright/legs alternate, outline, existing frames unchanged.
- Manual (Ming): contact sheet and screenshots.

## Notes / answers from Ming
- 2026-12-17 Ming: "vẽ thêm 1 người boy nữa" (reference picture); name "Coat boy"; "Giống Chibi boy" (built-in, 500 cookies, same size and style); rest pose "Đứng như ảnh" (D224).
- 2026-12-17 Ming: "vẽ luôn vào PR #528" — draw the Coat boy in the same PR as the Chibi boy (GAME-047), on the same branch; the GAME-047 dependency is met inside that branch.
- 2026-12-17 Ming (D138 review of the contact sheet and coat-map.png / coat-preview.png, PR #528): "Duyệt cả hai" — Coat boy approved as drawn; plan Decisions 1-11 keep their defaults; the fringe dot, elbow ring and west-mirror nits are accepted as is.

## Handoff
- 2026-12-17 — claude — BACKLOG; created from Ming's request (D224).
- 2026-12-17 — claude — PLANNING (claimed 2026-12-17T13:26:49Z); runs on the GAME-047 branch claude/practical-archimedes-h49oet into PR #528 at Ming's request.
### 2026-12-17 — claude — DONE
- Agent calls: 4 (frontend-developer×1 81k, planner×1 121k, implementer×1 146k, reviewer×1; default models).
- Done: plan READY (Decisions 1-11); attempt 1 review PASS (all checks green, 10618 tests); added to PR https://github.com/mmlabs-online/simap/pull/528 with coat-map.png, coat-preview.png and the 9-row contact sheet.
- In progress / next: Ming reviews the likeness (D138, AC3) on PR #528; then GAME-048 seeds both boys.
- Gotchas: reviewer nits for Ming — the fringe strand reads as a dot on the forehead; the bent elbow in Rest S reads like a ring.
- 2026-12-17 — claude — MERGED: Ming merged PR #528 (verified on GitHub).
