# Implementation log — SIM-090.3

## Attempt 1 — 2026-12-11

### Commands
- Fixture BEFORE any art change: one-off node module (kept out of the repo, scratchpad) with `frameDigest` of `scripts/sprites/pack.mjs` over every frame of the committed `public/sprites/office.{png,json}`, writing `scripts/sprites/fixtures/atlas-before-sim-090-3.json`: 418 frames.
- Art: `node scripts/sprites/metrocity.mjs` ("8 derive files, 109 sprites") `&& pnpm sprites:derive && pnpm format`; 4 keys hand-added to `src/lib/sprites/keys.json` (copy of `avatar.body.wave.s.0`, after `avatar.<l>.sit.w`); `pnpm sprites:pack --keep-atlas`: "422 frames (3 export, 331 map, 88 placeholder)" (418 + 4).
- Contact sheet: `pnpm sprites:contact --scale 4 --looks "" --out .cache/contact-sim-090-3.png`; D138 crop (sit, sitwave.0, sitwave.1, 6 hair styles, front row) at `work/tickets/SIM-090.3/contact-sim-090-3.png`. Looked at it: the raised arm reads at every hair style, hand clear of the head.
- Golden snapshot regenerated: `pnpm vitest run src/lib/layout-editor/editor.golden.test.ts -u` (only `sitwave` lines added).

### Files touched
All files in plan.md's list, nothing else. Plain shifted grids were kept (no hand tuning): the contact sheet shows the arm above the torso; the desk-overlap check at 1x/2x/min zoom needs the running app and is left for Ming's feel check.

### Deviations
- `committed-atlas.test.ts` head-attach test extended to `sitwave.s.0` only: the one-piece check fails for `s.1` on the body layer alone (the hand shifted 2 px outward is joined only by the shirt sleeve; same for standing `wave.s.1`).
- placement.test.ts front-facing case uses `chair.office` at rotation 0 (a Standard desk seat at rotation 0 faces n).

### Tests added
wave, character, idle, depth, placement, metrocity, committed-atlas (fixture + sitwave frames), registry, contact-sheet updates as in plan.

### Check results
- `pnpm format:check`: clean. `pnpm typecheck && pnpm check:layers`: "check-layers: 2151 files, no violations".
- `pnpm test`: "Test Files 842 passed | 1 skipped (843); Tests 8671 passed | 7 skipped (8678)".
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
- Local two-browser run and desk-overlap check not done here (no browser); Ming verifies on the deployed app.

### Scope self-check
Within plan; no UI/server change.
