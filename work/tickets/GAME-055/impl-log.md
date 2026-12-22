# Impl log — GAME-055

- `scripts/sprites/pets.mjs`: `critterRows` (three critters) and `kidRows` (three humans), legends, cells, bands.
- 96 exports, `public/sprites/office.{png,json}` (packed with `--keep-atlas`), `src/lib/sprites/keys.json`, `officeScene.ts` positions and version.
- Tests: counts and cells for 19 pets, a critter suite, the pre-GAME-055 atlas fixture. Lib `PET_IDS` stays a prefix until GAME-056.
- `screenshots/pets-map.png`: `/dev/roommap-busy` with a temporary, reverted edit that gives people these pets.
