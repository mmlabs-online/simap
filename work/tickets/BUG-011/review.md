## Attempt 1 — 2026-12-02
Verdict: PASS

### Checks (run by reviewer)
- format — `pnpm format:check` exit 0.
- typecheck / layers — `pnpm typecheck && pnpm check:layers` exit 0, "check-layers: 1197 files, no violations".
- test — `pnpm test`: Test Files 465 passed | 1 skipped; Tests 4603 passed | 7 skipped (matches impl-log).
- build — `pnpm build` exit 0.
- db integration — CI-only, not run (no migration or SQL change).

### Acceptance criteria
- [x] Regression test fails before, passes after — `src/lib/color/tokens.test.ts › globals.css › state layer root position sits in a cascade layer`. Passes now. The `origin/main` globals.css has no `@layer components { .state-layer { position: relative } }`, so the first assertion fails there. impl-log also records 1 failed before the fix. The one-off Chromium run on the pre-fix CSS reproduced `relative` (x 16..60, below the art).
- [x] Edit button computes `position: absolute`, bottom-right — I re-ran Chromium on the built chunk `.next/static/chunks/2rlg_bjxbw2e0.css` (the one containing "state-layer"). The button computes `absolute`, and its right and bottom edges sit 4 px inside the `div.relative` wrapper (`bottom-1 right-1`).
- [x] Other state-layer elements keep `relative` and the overlay — a generic button, link and span computed `position: relative`, `isolation: isolate`, `::after` absolute with opacity 0; hover 0.06 and active 0.1. The diff leaves the `::after`, `:hover` and `:active` rules untouched. A grep of `src/ui` and `src/app` shows MapItemCard.tsx:63 is the only `state-layer` element with a position utility, so every other user depends only on the default `relative`. impl-log also confirms the built layer order puts components before utilities. The evidence is sufficient. The per-component sweep from the plan would add nothing, because all of these elements share the one rule I tested.
- [x] All checks pass — see Checks.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R4: only `globals.css` and `tokens.test.ts` changed for this ticket, both in the plan. The other files in the branch diff are BUG-010 or the board, not this review's scope. R5: checks are green and a test was added.

### Blockers from review agents
None (no review triggers were run).

### Nits (do not block)
- impl-log does not show the exact pre-fix vitest failure text, only "1 failed | 30 passed". I confirmed the failure by inspecting origin/main's CSS.
- The `not.toMatch(/^\.state-layer\s*\{[^}]*position:/m)` guard only covers a top-level `.state-layer` block. This is enough for the stated purpose.

### Follow-ups (out of scope)
- Ming verification after merge: on the Map items page (production, v0.2.9+), each card's pencil button floats over the art tile's bottom-right corner. Spot-check a button, a tab and the help button for unchanged hover and press feedback.
