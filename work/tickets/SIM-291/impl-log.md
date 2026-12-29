## Attempt 1 — 2026-12-29

All five opponents (29 frames) and the machine (free and five busy) are drawn; the plan's split rule was not needed.

Atlas fixture taken before any export PNG existed: a one-off node script (`decodePng` + `frameDigest`) wrote
`{w,h,anchor,head?,tiles,blocks,source,sha}` for all 888 committed frames to
`scripts/sprites/fixtures/atlas-before-sim-291.json`.

### Look, fix, look again (each PNG opened; silhouettes first)

| Art | What looked wrong | What changed |
|---|---|---|
| Cat | `pull.0` 46 px tall and leaning forward; whiskers clotted outside the head; half-pixel coordinates gave wrong colours in `win`; flat ears read as a hat brim; `win` tail merged with an arm | Head lower, torso tipped back; whiskers inside the head; `set` rounds; smaller airplane ears; body moved left, tail alone at the right |
| Elephant | Trunk covered the eye and curled back instead of reaching out; in `lose` it read as a fifth leg | Thinner trunk starting lower, straight to the rope; `lose` trunk curls on the floor, front legs out |
| Buffalo | Muzzle hid the rope (read as biting it) and then the eye; `warn.yank` horns looked like whiskers, collar hidden, raised hoof lost | Head up and smaller muzzle, eye drawn above it; two thick horns forward, collar over the neck, legs spread for a gap under the hoof; `pull` 1 px lower to stand on row 61 |
| Monkey | `warn.burst` near arm crossed the face; far hand hidden | Arm under the chin, head shifted right so both hands show wide apart on the rope |
| Dragon | `pull.0` too tall; `lose` legs, horns and belly jumbled; shut and x eyes vanished in the green; `warn.burst` open jaw read as a second head; `nap` tail tip read as a tongue | Head lower; legs apart and further from the horns; light lid and white-checked x eyes; mouth shut in burst; shorter nap tail |
| Machine | Reel read as a crate or a fence, its rope end invisible, turns too striped | Round flanges, rounded coil with calmer turns, outlined rope end running to the floor with a red marker |

Weakest points, for Ming: the buffalo's raised hoof in `warn.yank` is small (the warning is carried by head on the
floor, horns forward and the high hump); the sleeping dragon's eye is very small; the rope reel is the least obvious
part of the machine at 1x.

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/tug.mjs` | generator, review images, `--export` (AC1 to AC4) |
| `scripts/sprites/tug.test.ts` | pins the art (AC2, AC3) |
| `src/lib/sprites/tug.ts` | sheet layout, version, pose mapping, busy keys (plan contract) |
| `src/lib/sprites/tug.test.ts` | R5 |
| `src/lib/sprites/keys.json`, `scripts/sprites/registry.test.ts` | five busy variant keys |
| `assets/art/export/machine.tug*.png` (6), `public/sprites/tug.png` | generated |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` |
| `src/ui/announcements/officeScene.ts` | atlas version and three moved `SCENE_PROPS` frames |
| `scripts/sprites/committed-atlas.test.ts`, `fixtures/atlas-before-sim-291.json` | atlas tests (AC1, AC3) |
| `package.json` | `sprites:tug` |
| `src/app/dev/tug-art/{page.tsx,TugArtDemo.tsx,page.test.tsx}` | UI PR screenshots |
| `docs/art/style-guide.md` | inventory rows, export command, opponent sheet section; no new colour |
| `work/tickets/SIM-291/screenshots/` | AC4 |

### Tests added / changed
- `scripts/sprites/tug.test.ts`: frame list, palette, outline, baseline and rope, heights, warning silhouettes, machine frames, committed files equal the generator.
- `src/lib/sprites/tug.test.ts`: every cue has a frame, act kinds, pose timing, unknown kind, rectangles, sheet hash, busy keys.
- `committed-atlas.test.ts`: busy frames are export frames; pre-SIM-291 frames unchanged; older filters skip the new keys.
- `registry.test.ts`: variant list. `dev/tug-art/page.test.tsx`: production and test mode call `notFound`.

### Checks (actual output summary)
- typecheck: `✓ Types generated successfully`, exit 0; `check-layers: 2784 files, no violations`
- format:check: `All matched files use the correct format.`, exit 0
- test: `Test Files 1095 passed | 1 skipped (1096)`, `Tests 11983 passed | 7 skipped (11990)`
- build: exit 0, `/dev/tug-art` listed; `check-dev-bundle: no dev-token strings in .next/static`
- `pnpm sprites:tug --export` and `pnpm sprites:pack --keep-atlas` rerun: `tug.png` and `office.png` byte-identical
- test:db: not run (no schema or server change)

### Screenshots
`tug-{cat,buffalo,monkey,elephant,dragon,machine,overview}.png` (review images), `tug-map-{1,2,4}x.png`,
`tug-poses-390.png` (Playwright, `deviceScaleFactor` 2, Next dev badge hidden; no console errors). No shot of the real
layout palette: it needs a sign-in, so the PR should say so.

### Out-of-plan files
None.

### Deviations from the plan
- The demo's dragon machine stands at x 6 so the desk chair does not cover it.

### Follow-ups (noticed, not done)
- Add `sprites:tug` (and the missing `sprites:xidach`) to `CLAUDE.md` → Commands, with Ming's consent.
- Tell SIM-294 that it draws the warning icons and words.

### Scope self-check
- Could the diff be smaller? No. `tug.mjs` is long (about 2,700 lines) mostly because oxfmt puts each drawing point on
  its own lines.
- Diff size: see `git diff --stat` of the three SIM-291 commits.
