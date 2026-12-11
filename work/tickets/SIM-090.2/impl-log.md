# Implementation log — SIM-090.2

## Attempt 1 — 2026-12-11

### Commands
- Fixture BEFORE any art change: one-off `node` module (kept out of the repo) with `frameDigest` of `scripts/sprites/pack.mjs` over every frame of the committed `public/sprites/office.{png,json}`, writing `scripts/sprites/fixtures/atlas-before-sim-090-2.json` (`{w,h,anchor,head?,tiles,blocks,source,sha}`): 414 frames.
- Art: `node scripts/sprites/metrocity.mjs` ("8 derive files, 105 sprites") `&& pnpm sprites:derive && pnpm format`; the 4 keys hand-added to `src/lib/sprites/keys.json` (copy of `avatar.body.stand.s`, sorted after `walk.w.3`); `pnpm sprites:pack --keep-atlas` (no `--force`): "418 frames (3 export, 327 map, 88 placeholder)" (414 + 4).
- Contact sheet: `pnpm sprites:contact --scale 4 --looks "" --out .cache/contact-sim-090-2.png` (all looks, 1474x23824, git-ignored). The PR/D138 review crop (stand, wave.0, wave.1 at 4x, the 6 hair styles, front row only) is **`work/tickets/SIM-090.2/contact-sim-090-2.png`** (9.7 KB). I looked at it: the raised arm reads as a wave with every hair style, the hand sits clear of the head and hair, frame 1 moves the hand 2 px outward and tilts the forearm. Ming still reviews the art (D138).

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/metrocity.mjs` | `WAVE_GRIDS`, `WAVE_RECT`, `WAVE_KEYS`, `METROCITY_KEYS`, `metrocity-wave.json` spec, `wave` source file and 4 sprite-map entries, header |
| `assets/art/derive/metrocity-wave.json`, `assets/art/derived/metrocity-wave.png` (new), `assets/art/sprite-map.json` | Generated art |
| `src/lib/sprites/keys.json` | 4 registry keys |
| `public/sprites/office.png`, `public/sprites/office.json` | Atlas rebuilt with `--keep-atlas` |
| `scripts/sprites/fixtures/atlas-before-sim-090-2.json` (new) | Pixel-identity fixture of the 414 frames |
| `scripts/sprites/committed-atlas.test.ts`, `metrocity.test.ts` | Wave frame tests, new "unchanged" test, counts and allowlists |
| `scripts/sprites/contact-sheet.mjs`, `contact-sheet.test.ts` | `wave.0`/`wave.1` poses; 10 poses |
| `src/lib/sprites/character.ts`, `character.test.ts` | `Anim` `wave`, `poseSuffix`, `hasWave` |
| `src/lib/sprites/wave.ts`, `wave.test.ts` (new) | Timing, pose override, `wavesFrom`, `waveFrameKey` |
| `src/lib/sprites/idle.ts`, `idle.test.ts` | Desk-only seat wave |
| `src/lib/sprites/depth.ts`, `depth.test.ts` | Off-seat remote and own standing wave; `own.seatId`/`resting` |
| `src/lib/sprites/placement.ts`, `placement.test.ts` | `art.waving` static frame 0 |
| `src/lib/realtime/emotes.ts`, `emotes.test.ts` | `SeatEmote.startedAt` |
| `src/ui/roomlayout/WalkLayer.tsx`, `RoomMap.tsx` | `waves` wiring, repaint on frame change, `waving` for the static layer |

### Tests added / changed
- `wave.test.ts` (new): waveFrame timing and skew clamp, reduced frame 0, wavingPose (any stand dir, blink kept; sit/type/walk/trans, no wave, expired, no art), wavesFrom (filter, clock conversion, latch per seq), waveFrameKey.
- `character.test.ts`: wave key resolution and head, stand fallback, `hasWave`.
- `idle.test.ts`, `depth.test.ts`, `placement.test.ts`, `emotes.test.ts`: as in the plan (a remote walk is not constructed in the depth test; it uses the same `resting` flag as the tested own walk).
- `metrocity.test.ts`: WAVE_KEYS, wave spec cells, sprite-map entries, WAVE_RECT/grid letters.
- `committed-atlas.test.ts`: wave frames (size, anchor, head, pixels outside `WAVE_RECT` = stand, frames differ inside), "every pre-SIM-090.2 frame is unchanged", totals and allowlists `+ WAVE_KEYS.length`, METROCITY_KEYS count +4.
- `contact-sheet.test.ts`: 10 poses.

### Checks (actual output summary)
- format:check: `All matched files use the correct format.`
- typecheck: exit 0 (`✓ Types generated successfully`, tsc no errors)
- check:layers: `check-layers: 2129 files, no violations`
- test: `Test Files  833 passed | 1 skipped (834)`, `Tests  8565 passed | 7 skipped (8572)`
- build: exit 0

### Out-of-plan files
- `scripts/sprites/pack.test.ts` — placeholder-pack warning count 22 -> 23 (new `metrocity-wave` sheet, like GAME-016's note).
- `scripts/sprites/registry.test.ts` — the optional-key list gains the 4 wave keys (they are `optional: true` like `stand.s`).
- `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` — snapshot lists every registry key; updated with `-u`, diff is only the 12 new `avatar.{body,shirt}.wave.s.<f>` lines per snapshot.
- `src/ui/roomlayout/SeatOverlay.test.tsx` — fixtures gain `startedAt` (type change of `SeatEmote`).
- `WalkLayer` `waves` prop is optional (default empty map) so `src/app/dev/roommap-busy/BusyRoomDemo.tsx` need not change.

### Not done / limits
- The local two-browser run and the reduced-motion browser run (plan AC 1 and 3, "Local run") were NOT done: no browser in this environment. Behaviour is covered by the unit tests above only; Ming's post-merge check on the deployed app remains.

### Follow-ups (noticed, not done)
- The shirt layer of wave frames 0 and 1 is identical (only the body hand/forearm differ); a sleeve change in frame 1 could be added if Ming wants more motion.
- `placement.ts` imports `wave.ts` which imports `character.ts` which type-imports `placement.ts` (type-only, no runtime cycle).

### Scope self-check
- Could the diff be smaller? No: the extra files are forced by the counts/snapshots/type change above.
- Diff size: about +1075 / -443 lines in tracked files (mostly generated `office.json` and `keys.json`), plus 6 new files.
