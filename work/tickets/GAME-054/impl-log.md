# Impl log — GAME-054

## Attempt 1

Drawn directly in the main session at Ming's request (no planner or implementer run). Atlas: 606 -> 638 frames.

- `scripts/sprites/pets.mjs`: `dress_girl` and `suit_boy`. `girlStand` / `girlRows` take a part set; the Chibi girl's frames are byte-identical (fixture test).
- `scripts/sprites/fixtures/atlas-before-game-054.json`: made from the committed atlas before the repack.
- 32 exports, `public/sprites/office.{png,json}`, `src/lib/sprites/keys.json`, `src/ui/announcements/officeScene.ts` (atlas version and prop positions).
- Tests: `pets`, `committed-atlas`, `pet`, `registry`, `wardrobe-sheet-frames`, the editor golden snapshot.
- `docs/art/style-guide.md`, `work/decisions.md` (D235), `work/tickets/GAME-047/contact-pets.png` (pinned by a test).
- `screenshots/pets-map.png`: `/dev/roommap-busy` with a temporary, reverted edit that gives the sofa sitters these pets.
