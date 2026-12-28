# Implementation log — GAME-057

## Files
- `scripts/sprites/ao-dai.mjs` (new): pixel grids and palettes of the three áo dài and the two headpieces.
- `scripts/sprites/wardrobe.mjs`: derive cells, keys, colours and sprite-map entries for them.
- `scripts/sprites/placeholders.mjs`: placeholder size of `avatar.pants`.
- `scripts/sprites/contact-sheet.mjs`: an outfit's own trousers are worn in its sample looks.
- Generated: `assets/art/derive/wardrobe-{outfits,headwear}.json`, `assets/art/derived/wardrobe-{outfits,headwear}.png`, `assets/art/sprite-map.json`, `public/sprites/office.{png,json}`.
- `src/lib/sprites/keys.json`: 134 new optional keys. `src/ui/announcements/officeScene.ts`: atlas version.
- Tests: editor golden snapshot (registry list, added lines only), `wardrobe.test.ts`, `committed-atlas.test.ts` (fixture `atlas-before-game-057.json`), `avatar-walk.test.ts`.
- `docs/art/style-guide.md`: colours and generator notes.

## Deviation from the ticket
The ticket assumed a base pants layer would show in the member's pants colour. The atlas has no base pants frames, so
`ao-dai-colour` ships its own `avatar.pants.ao-dai-colour.*` (32 frames, index colours). The renderer already asks for
that key when an outfit is worn; no renderer change.

`ao-dai-men` uses the same cut as `ao-dai-red`, one row shorter (its hem row is trousers), not a looser one. Open for
Ming to judge at the art review.

## Checks
`format:check`, `typecheck`, `check:layers`, `build` and the full `pnpm test` pass (after the snapshot update). Screenshots: `ao-dai-preview.png`, `headpieces-hair.png` (all 7 hair styles) and
`ao-dai-map.png` (`/dev/roommap-busy` with a temporary, reverted edit that dresses people in these items).
