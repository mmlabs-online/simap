# Impl log — GAME-050

## Attempt 1

Base commit before the first change: `bc4b6dbc` (branch `claude/zen-newton-sm297o`). Atlas before: 574 frames, 1024 x 635 px,
version `e46d819a2d11`. Atlas after: 590 frames, 1024 x 652 px, version `0fe54cc6710a`.

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/fixtures/atlas-before-game-050.json` | New, made first from the committed atlas (574 frames, scratchpad script, `frameDigest`); AC 3 |
| `scripts/sprites/committed-atlas.test.ts` | `GAME_050_KEYS`; five literal totals and allow-lists; new "every pre-GAME-050 frame is unchanged"; AC 3 |
| `scripts/sprites/pets.mjs` | `snake_white` id, legend, `SHAPE`, `PET_BANDS`; `SHAPE[id] === "snake"` in `fullRows`/`gridRows`; `buildPreview(ids)` |
| `scripts/sprites/pets.test.ts` | Key list 161, prefix parity test, "10 pets", new `white snake (GAME-050)` tests |
| `assets/art/export/pet.snake_white.*.png` | 16 new exports from `pnpm sprites:pets` |
| `src/lib/sprites/keys.json` | 16 `pet.snake_white.*` entries |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` = `0fe54cc6710a` (`SCENE_PROPS` unchanged, `officeScene.test.ts` passes) |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | `-u`; only `pet.snake_white.*` lines added (128 lines: two snapshots) |
| `src/lib/sprites/registry.test.ts` | 145 -> 161 |
| `src/lib/sprites/pet.test.ts` | `pet.snake_white` in the not-flying list |
| `docs/art/style-guide.md` | Pets section |
| `work/tickets/GAME-047/contact-pets.png` | Replaced by the 10-row sheet (pinned by an existing test) |
| `work/tickets/GAME-050/screenshots/snakes.png` | New review sheet |
| `work/tickets/GAME-050/impl-log.md` | This file |

### Commands
- Fixture: scratchpad script reading `public/sprites/office.json`/`office.png` (574 frames), run before any change.
- `pnpm sprites:pets`, then `pnpm sprites:pack --keep-atlas`, then `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u`.
- `cp .cache/sprites/pets-preview.png work/tickets/GAME-047/contact-pets.png`.
- Sheet: `node --input-type=module -e '... writeFileSync("work/tickets/GAME-050/screenshots/snakes.png", encodePng(buildPreview(["snake", "snake_white"])))'`.
- Sheet review: the white snake reads white on the light panel (dark outline keeps the shape against the floor) and on the dark panel (body, belly and spots visible). Nothing vanishes.

### Out-of-plan files
None.

### Deviations
- The plan's test "snake_white reads white" asks every channel of `L` (`#f3e6d0`) to be >= 0xe0, but its blue is 0xd0. The test holds `B` and `H` to 0xe0 and `L` to 0xd0. The palette is unchanged.
- The plan says the pre-GAME-050 test passes before any change. It could not: `expect(GAME_050_KEYS).toHaveLength(16)` fails until the frames exist.

### Follow-ups
- GAME-051: add `snake_white` to lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES`; the parity remainder becomes `[]`.

### Scope self-check
Only plan files changed. No migration, lib `PET_IDS` untouched, no `SN_*` grid edit, `work/backlog.md` untouched.
