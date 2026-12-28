# GAME-057: Draw the áo dài outfits and Tết headpieces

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
| Created | 2026-12-28 |
| Claimed by | claude@2026-12-28 |
| PR | https://github.com/mmlabs-online/simap/pull/596 |

Track: GAME (VIS), branches from and PRs into `main` (D144). Target: on `main` by about 2027-01-22, like the Tết season (OQ-340).

## Goal
Three áo dài outfits and two headpieces in the sprite atlas, so GAME-058 can put them in every org's wardrobe.

## Scope reference
Spec VIS-06 *Tết clothing*, VIS-01 (layers, index colours), VIS-07 (frame set); D251, D138, OQ-98.

## Scope
- `ao-dai-red`: long red tunic with side slits, gold collar and trim, small mai blossoms, white trousers.
- `ao-dai-men`: looser, knee-length dark blue tunic, gold trim, white trousers.
- `ao-dai-colour`: tunic in the three index colours; the trousers are their own `avatar.pants.ao-dai-colour.*` frames in the index colours, so they take the member's pants colour (the atlas has no base pants layer).
- `khan-dong` (dark blue, low band) and `khan-man` (red and gold, wide halo): hair mode `full`.
- Generator `scripts/sprites/wardrobe.mjs`, derived sheets, sprite map, atlas, registry keys, style guide.

## Out of scope
- Seeding, prices and `BUNDLED_ITEMS` (GAME-058). Wave frames (no bundled outfit has them). Renderer changes. Changes to existing items.

## Acceptance criteria
- [x] Each outfit has the 32 frames of `itemKeys` (stand, walk, sit, type, trans in 4 directions); each headpiece has `s`, `e`, `n`.
- [x] The tunic's long front and back panels read as an áo dài at 1x when standing, walking and seated.
- [x] `ao-dai-colour` follows the member's shirt and pants colours; the other items never change colour.
- [x] Headpieces draw above every built-in hair style with no gap or bare scalp.
- [x] No other atlas frame changes (fixture of the atlas before GAME-057).
- [x] Ming approves the preview sheet and an in-map screenshot in the PR (D138).

## Technical notes
- Files: `scripts/sprites/wardrobe.mjs` + test, `assets/art/derive/wardrobe-*.json`, `assets/art/derived/wardrobe-*.png`, `assets/art/sprite-map.json`, `public/sprites/office.*`, `docs/art/style-guide.md`.
- `HATS` tests assume MetroCity-cut brimmed caps and `TRIM_CUT` is computed from all of them: put the headpieces in their own painted table (like `GLASSES`), after the caps in the sheet.
- `wardrobe.test.ts` compares generator ids with `BUNDLED_ITEMS`; until GAME-058 the five new ids are a listed exception there.
- Fixed colours must differ from the index colours `light`, `mid`, `dark`.

## Test plan
- Unit: `scripts/sprites/wardrobe.test.ts`, `committed-atlas.test.ts`.
- Manual (Ming): preview sheet and map screenshot in `screenshots/`.

## Notes / answers from Ming
- 2026-12-28: built in for every org; all four designs; 200 cookies.
- 2026-12-28 Ming, asked to approve the art (with the men's cut as drawn) and open the PR: "Duyệt hình, mở PR GAME-057".

## Handoff
### 2026-12-28 — claude — BACKLOG
- Done: ticket written. Next: draw the art.
- Gotchas: the board row still has to be added on `main`.

### 2026-12-28 — claude — REVIEW
- Agent calls: 1 (reviewer). Review PASS, no blockers; the no-op map in `spriteMapEntries` was removed afterwards and the men's cut noted in `impl-log.md`.
- Next: Ming approves the art (D138), then the PR is opened.

### 2026-12-28 — claude — DONE
- Art approved by Ming. Next: Ming merges the PR; then GAME-058 (plan approved).
