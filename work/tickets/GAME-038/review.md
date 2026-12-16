# Review — GAME-038

## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished in 205ms on 2550 files".
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2431 files, no violations".
- `pnpm test` — exit 0, "Test Files 958 passed | 1 skipped (959); Tests 9896 passed | 7 skipped (9903)" (matches impl-log).
- `pnpm build` — exit 0.
- Targeted re-run (pets, committed-atlas, placeholders, both registry tests, wardrobe, pack, editor golden): 8 files, 98 tests passed.
- `pnpm test:db` — CI-only; no schema, query or route change in this diff.
- Extra: one-off scratchpad script recomputed `frameDigest` over `origin/main`'s `public/sprites/office.{png,json}`: 423 frames, atlas height 521, 0 mismatches against `scripts/sprites/fixtures/atlas-before-game-038.json` (the fixture really is the pre-change atlas).

### Acceptance criteria
- [x] 1a 4 pets × 16 frames + `pet.shadow` as exports generated from the grids — evidence: `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor [8, 16]" passes (the byte-equality covers the "regenerate leaves no diff" check without the reviewer writing files).
- [x] 1b Packed by `pnpm sprites:pack` — evidence: `pets.test.ts` › "committed atlas: every pet key is an export frame 16x16 …"; `committed-atlas.test.ts` › "pack --keep-atlas … reproduces office.png and office.json byte for byte" and new › "every pre-GAME-038 frame is unchanged" pass; fixture verified against origin/main (above).
- [x] 1c Never recolourable, no index colours — evidence: `pets.test.ts` › "every pet pixel is a style guide section 3 colour or the outline/shadow, never an INDEX grey"; legends in `scripts/sprites/pets.mjs:24-61`.
- [x] 1d Frame quality rules — evidence: `pets.test.ts` › grids 16x16 legend-only, height/feet/centring, walk frames 1 and 3 differ, 4 pets differ in every frame.
- [ ] 2 Ming reviews the contact sheet before merge (D138) — human gate, handled by the orchestrator at PR time (not judged here). Reviewer support check done: `work/tickets/GAME-038/contact-pets.png` exists and equals `encodePng(buildPreview())` (`pets.test.ts` › "contact sheet"); the sheet shows all 4 pets in walk s/e/n/w, sit s/e/n/w, sleep e/w at 2x and 1x on light and dark panels.
- [x] 3a Keys resolve through the renderer fallback — evidence: `pets.test.ts` › "candidateKeys resolves every walk/sit pose …; w uses e flipped, centred".
- [x] 3b Atlas size within limits — evidence: `pets.test.ts` › "atlas is ATLAS_WIDTH wide and fitsCanvas"; height 521 → 538 (impl-log; base 521 confirmed above).
- [x] 3c Tests pin the key list — evidence: `pets.test.ts` › "PET_KEYS is exactly the 65 keys in OQ-256 order, no .w key"; `scripts/sprites/registry.test.ts` optional-key set includes `PET_KEYS`; `src/lib/sprites/wardrobe.test.ts` › "itemKeys for slot pet".
- [x] 4 `itemKeys` for slot `pet` — evidence: `src/lib/sprites/wardrobe.ts:56-84`, `wardrobe.test.ts` › "itemKeys for slot pet: 16 keys …" (other slots unchanged); `WardrobeSlot`/`BUNDLED_ITEMS` untouched as planned.
- [x] 5 Pet keys not placeable — evidence: `src/lib/sprites/registry.test.ts` › "pet keys are not in paletteEntries, LIBRARY_ITEMS, DEVICE_SPRITE_FAMILIES, spriteAllowedFor".
- [x] 6 Docs — evidence: `docs/art/style-guide.md` new `### Pets (GAME-038)` and section 8 sentence; `package.json` `sprites:pets`; `CLAUDE.md` Commands line; `.claude/loop.config.md` note under Checks (as planned, no new row).
- [x] 7 All checks green — see Checks.

Ming verification to carry in the PR: before merge, Ming views `work/tickets/GAME-038/contact-pets.png` and his answer is recorded verbatim under `## Notes / answers from Ming` in `ticket.md` (D138). After merge: none. The plan also lists non-blocking confirmations: the OQ-251/252/256 defaults, and the loop.config note instead of a Checks row.

### Issues
None.

### Scope
Every changed file is in the plan's file list, apart from `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`. That one is justified under impl-log "Out-of-plan files": the diff adds only `pet.*` lines and removes nothing. No High path was touched.

### Rules (CLAUDE.md)
No violations found. R1: only `src/lib` (pure, no runtime imports added to `wardrobe.ts`) and `scripts/` changed, and `check:layers` is green. R2/R6/R7: no schema, query or route change. R3: no env or secrets. R4: no renderer, picker or seeding work. R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/sprites/pets.mjs:320-336` `GAIT_FRONT` frame 2 equals frame 0, so `walk.{s,n}.2` is pixel-identical to `walk.{s,n}.0`. This is a valid 4-beat cycle (OQ-252 only requires frame 0 to double as standing), but Ming may want a visible frame 2 in the front and back views.
- On the dark panel the black cat is hard to see (outline `#2a3140` on `#353b45`). Impl-log notes this; it is Ming's call at the contact-sheet review.
- `buildPreview` labels the sit group `sit.sewn` because the font has no space glyph. Cosmetic, and only on the review sheet.

### Follow-ups (out of scope)
- The sleep frame is not horizontally centred (side view). GAME-040 may need a per-frame offset when it draws pets (impl-log follow-up).
- Whichever of GAME-038 and SIM-220 merges second re-runs `pnpm sprites:pack --keep-atlas` and updates the committed-atlas totals (plan hotspots).

## Attempt 2 — 2026-12-16
Verdict: PASS

Scope of this attempt: rebase fallout after SIM-220 (#491) redrew `kiosk.lottery` on main. Since attempt 1, the branch changes only `scripts/sprites/fixtures/atlas-before-game-038.json` (c5831b6c, 2 lines: `kiosk.lottery` `source` placeholder -> export, plus its new `sha`) and the re-packed atlas. Branch base is 8afeae3e. `origin/main` is now aa19ad42, but the two newer commits touch only `work/` (backlog, batches, runs), so no sprite or code inputs differ.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished in 220ms on 2584 files".
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2463 files, no violations".
- `pnpm test` — exit 0, "Test Files 972 passed | 1 skipped (973); Tests 10020 passed | 7 skipped (10027)" (matches impl-log Attempt 2). This includes `committed-atlas.test.ts` › "every pre-GAME-038 frame is unchanged" and "pack --keep-atlas … byte for byte".
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; no schema, query or route change.
- Extra: a one-off scratchpad script compared the branch atlas directly with `origin/main:public/sprites/office.{png,json}`, without going through the fixture. It found 423 main frames, all present on the branch, with identical `w/h/anchor/head/tiles/blocks`, identical `meta.sources` and identical `frameDigest` pixels: 0 mismatches. `kiosk.lottery` (SIM-220, source `export`) is among them. The branch has 488 frames: 65 added, all in `PET_KEYS` (65 keys), and no other key was added. `tile` and `layers` are identical. `meta.version` changes as expected. Atlas size is 1024x521 on main and 1024x538 on the branch. The same script confirmed that every fixture entry equals main's `sha`/`source`/`w`/`h` (0 mismatches), so the regenerated fixture really is main's current atlas.
- Under `assets/`, the diff touches only the 65 `assets/art/export/pet.*.png` files, so SIM-220's kiosk export is untouched.

### Acceptance criteria
Unchanged from attempt 1. All evidence still holds on the re-run (same test names, all green). Criterion 1b is re-verified above against the post-SIM-220 main atlas. Criterion 2 (D138 contact sheet) remains Ming's human gate at PR time and is not judged here.

### Issues
None.

### Scope
The attempt 2 change (one fixture file, plus the re-packed atlas from `--keep-atlas` by the orchestrator) is rebase-driven and within the plan's file list. The overall changed-file set is the same as attempt 1. No High path was touched.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- Same as attempt 1.

### Follow-ups (out of scope)
- Same as attempt 1. The "whichever merges second re-packs" follow-up is now resolved for SIM-220.
