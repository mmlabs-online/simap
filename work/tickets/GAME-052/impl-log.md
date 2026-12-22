# Impl log — GAME-052

## Attempt 1

Drawn directly in the main session at Ming's request (no planner or implementer run). Atlas: 590 -> 606 frames.

- `scripts/sprites/pets.mjs`: `chibi_girl` id, cell, legend, bands and grids. Walk legs reuse the boys' step table.
- `scripts/sprites/fixtures/atlas-before-game-052.json`: made from the committed atlas before any change.
- `assets/art/export/pet.chibi_girl.*.png` (16), `public/sprites/office.{png,json}`, `src/lib/sprites/keys.json` (16 keys).
- `src/ui/announcements/officeScene.ts`: atlas version and prop positions moved by the repack.
- Tests: `pets`, `committed-atlas`, `pet`, `registry`, `wardrobe-sheet-frames`, the editor golden snapshot (chibi_girl lines only).
- `docs/art/style-guide.md`, `work/tickets/GAME-047/contact-pets.png` (pinned by a test).
- Found by tests and fixed: side walk frames 1 and 3 were identical, so the far leg now has a darker sock.
- `screenshots/girl-map.png`: `/dev/roommap-busy` with a temporary, reverted edit that gives the sofa sitters the human pets.
