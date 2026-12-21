# Impl log — SIM-256

## Attempt 1
Plan approved with G1-G6 as written; G1 recorded as D231.

### Files touched
- `src/lib/snow.ts`: BlossomProfile, TET_BLOSSOM, createPiece/createPieces/seedPieces, piece sway/turn in stepFlakes, optional profile in resizeFlakes, drawPieces, SNOW_LOOKS.tet, optional setTransform. `createFlake` and `drawFlakes` unchanged. Required: engine per-season look.
- `src/lib/snow.test.ts`: flipped two Tết assertions, new blossom tests. Required: R5.
- `src/ui/shell/snow-loop.ts` (+ test): profile tracking, reseed on profile change, `sprites` dep, drawPieces path.
- `src/ui/shell/snow-gate.ts` (comment only), `snow-gate.test.ts`: Tết now on/off cases.
- `src/ui/shell/SeasonEffects.tsx`: `loadSprite`, `flakeSprite`, `blossomSprites`.
- `scripts/seasons/tet-blossoms.mjs`, `.test.ts`, `public/seasons/tet/{mai,dao,petal}.svg`: art (G1, G2).
- `src/app/dev/tet-blossoms/{page,TetBlossomsDemo,page.test}.tsx`: review sheet (G5). Uses CSS tokens for panel colours (check-tokens) and `alt={""}` (no-literals test).
- `docs/spec-v1.md` (SHL-07 Art, D231), `docs/art/style-guide.md` (§3 row).
- `work/tickets/SIM-256/screenshots/*`.

### Tests added
snow.test.ts (density, profile, bounds, weights, step, resize, drawPieces, look), snow-loop.test.ts (6), snow-gate.test.ts (Tết cases), tet-blossoms.test.ts (6), dev page test (3).

### Checks
- format:check: pass. typecheck: pass. check:layers: no violations.
- test: Test Files 1019 passed | 1 skipped; Tests 10946 passed | 7 skipped.
- build: pass.
- An earlier full run failed on check-tokens and no-literals for the new dev page; fixed (see above).

### Performance (Playwright, rAF callback time incl. step + draw, 8 s each)
- /dev/theme?season=tet 390x844 (15 pieces): p50 0.20 ms, p95 0.50 ms.
- /dev/theme?season=tet 1920x1080 (80 pieces): p50 0.20 ms, p95 1.10 ms (< 2 ms, so no pre-rasterising).
- /dev/roommap-busy 1920x1080 with Tết attributes: p50 0.50 ms, p95 3.30 ms (includes the room map's own rAF work, not only blossoms).

### Screenshots / GIF
In `work/tickets/SIM-256/screenshots/`: tet-blossoms-sheet.png, tet-blossoms-sheet-dark.png, tet-blossoms-light.png, tet-blossoms-dark.png, tet-blossoms-390.png, christmas-snow-unchanged.png, tet-reduced-motion.png (canvas count 0 asserted), tet-blossoms-room.gif. GIF tool: Playwright screenshot frames (70 frames, 720x450) encoded with ffmpeg (palettegen/paletteuse) at 10 fps; 246 KB. Frame timing is screenshot-paced, so motion speed in the GIF is approximate.

### Out-of-plan files
None. (`node_modules` symlink replaced by a real `pnpm install --frozen-lockfile` because Turbopack cannot follow the symlink; not committed.)

### Follow-ups
- G6: scale the canvas by devicePixelRatio (affects Christmas too).

### Scope self-check
Only plan files changed; Christmas draw path untouched.
