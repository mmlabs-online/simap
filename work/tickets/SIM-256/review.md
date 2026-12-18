# Review — SIM-256

## Attempt 1
Verdict: PASS

Date: 2026-12-18. Diff: `git diff origin/main...HEAD` (HEAD dbbe0969), 29 files.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 (2720 files).
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "2586 files, no violations".
- `pnpm test` — exit 0; "Test Files 1019 passed | 1 skipped (1020)", "Tests 10946 passed | 7 skipped (10953)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (CI-only, no schema change in this ticket).

### Acceptance criteria
- [x] Blossoms fall on one canvas above the map and below dialogs with Tết + Falling blossoms on; off → nothing drawn — evidence: `src/ui/shell/snow-gate.test.ts` (Tết + `seasonSnow: "on"` → true; Tết without the attribute → false); `src/lib/snow.test.ts` › "hasSnowLook: christmas and tet true, unknown false" and "every season that defines snowfall has a SNOW_LOOKS entry ..."; canvas markup in `SeasonEffects.tsx` unchanged (`SeasonEffects.test.tsx`, `snow-z.test.ts` untouched and green); screenshots `tet-blossoms-light.png`, `tet-blossoms-dark.png`, `tet-blossoms-390.png`, `tet-blossoms-room.gif`.
- [x] Count follows Tết density, never above 80; 30 fps; nothing on a hidden tab — evidence: `snow.test.ts` › "snowCount with the Tết profile: 390x844 -> 15, 1440x900 -> 59, 1920x1080 -> 80 (cap) ...", "resizeFlakes with the Tết profile ... never above 80"; `snow-loop.test.ts` › "Tết: 15 pieces at 390x844 ...", "Tết resize to 1920x1080 gives 80 pieces"; clock/visibility code in `snow-loop.ts` unchanged, existing 30 fps and hidden-tab tests green.
- [x] No layer with reduced motion or forced colours; never takes input — evidence: `snow-gate.test.ts` (Tết + `matches: true` → false; query is `SNOW_OFF_QUERY`); canvas still `pointer-events-none` (`SeasonEffects.tsx` markup unchanged); `tet-reduced-motion.png` (impl-log: canvas count 0 asserted).
- [x] Christmas snowfall unchanged — evidence: `createFlake`, `drawFlakes` and the Christmas branches have no diff; in `src/lib/snow.test.ts` only the two planned "until SIM-256" Tết assertions changed, plus an added optional `setTransform` on the shared fake ctx (drawFlakes never calls it); existing `snow-loop.test.ts` tests untouched; new "Christmas start calls rng exactly 110 times at 390x844 (22 flakes x 5)" pins the rng order; `stepFlakes` adds fields only when `f.vr !== undefined` ("stepFlakes on Christmas flakes adds no fields"); `christmas-snow-unchanged.png`.
- [ ] Ming approves the blossom review sheet / GIF before merge (OQ-339) — Ming's step, not the reviewer's. Files exist: `work/tickets/SIM-256/screenshots/tet-blossoms-sheet.png`, `tet-blossoms-sheet-dark.png`, `tet-blossoms-room.gif` (246 KB). The PR body must link them with `?raw=true` and ask Ming to approve.

Ming verification (carry into the PR):
- Before merge: approve `tet-blossoms-sheet.png` and `tet-blossoms-room.gif` (OQ-339).
- After merge: on a real phone and a hi-dpi laptop with Tết + Falling blossoms on, check smoothness over a busy room and readability on light and dark pages (hi-dpi sharpness is G6, a follow-up).

### Scope
Every changed file is in plan.md's file list (engine, loop, component, gate comment, art script + test, three SVGs, dev page + test, spec SHL-07 Art amendment per D231, style-guide §3 row, screenshots, ticket/impl-log/plan). No `package.json`, `src/styles/**` or High-path change. The dev sheet's dark panel uses `var(--color-text-primary)` instead of the planned `#1c1f26` (token rule, explained in impl-log) — acceptable.

### Code review
- Reseed only on profile identity change (Christmas ↔ Tết), so a theme switch keeps the pieces (tested). Resize passes the profile to `resizeFlakes`.
- `drawPieces` resets transform and `globalAlpha` at the end (tested); images used only when all three decoded, otherwise square fallback (tested).
- Art: all geometry within radius 30 of centre (stroke 4 reaches 32 = inscribed circle), so a turned piece stays inside its box and respawn at `y = -px` stays hidden. SVGs contain no text, image, script, external href or `url(` (tested); generator output matches committed files byte for byte (tested).
- Dev page: `notFound()` outside development, demo loaded by dynamic import only in development (tested); imports only `@/lib/snow`.
- Performance (impl-log): p95 1.10 ms at 80 pieces, below the 2 ms threshold, so no pre-rasterising, as planned.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: lib stays pure, ui → lib, dev page → lib (check:layers clean). R3: no config. R4: within plan. R5: new logic covered by tests. R2/R6/R7 not touched. D36: only new visible text is on the dev-only page, as JSX expressions.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `src/app/dev/tet-blossoms/TetBlossomsDemo.tsx`: `// eslint-disable-next-line @next/next/no-img-element` has no effect (the project has no ESLint, D2); it can go.
- `TetBlossomsDemo` sets `data-season`/`data-theme` on `<html>` without restoring them on unmount (dev page only).

### Follow-ups (out of scope)
- G6: scale the snow canvas by `devicePixelRatio` (affects Christmas too).
