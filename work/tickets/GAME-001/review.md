## Attempt 1 — 2026-12-03
Verdict: PASS

Diff base: `origin/feature/change-game-ui` (GAME track, D142). Diff: 30 files, +1751/-140 (product code and tests +
work files); no High path touched; `public/sprites/*` unchanged (`git diff --stat origin/feature/change-game-ui...HEAD -- public/sprites` is empty).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1335 files, no violations".
- `pnpm test` — exit 0, "Test Files 519 passed | 1 skipped (520)", "Tests 5132 passed | 7 skipped (5139)". Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only, not applicable (no DB change).

### Acceptance criteria
- [x] Layers draw in the VIS-01 order; an empty slot draws nothing — evidence: `SLOTS` in `src/lib/sprites/character.ts:6-16`, loop at `:175`; `character.test.ts › draws slots in VIS-01 order`, `› an empty slot or a slot with no frame draws nothing` (pass).
- [x] Head, face, hair and headwear are placed at the body frame's head anchor — evidence: `character.ts:184-196`; `character.test.ts › head layers sit at body top-left + head anchor`, `› no head anchor keeps each layer's own anchor`, `› mirrored head anchor`; validator `sprite-manifest.ts:74-78` + `sprite-manifest.test.ts`; pack `pack.mjs:131-137,181,205-210` + `pack.test.ts › a sprite-map head is scaled by m.scale ...` (pass).
- [x] Three index colours remapped to a ramp of the chosen colour; other colours unchanged — evidence: `palette.ts` (`rampFor`, `remapRgba`), `paint.ts:22-68`; `palette.test.ts` (3 cases), `paint.test.ts › tintedFrame remaps via getImageData/putImageData`, `› getImageData throwing falls back to multiply`, `› a null tint returns the plain frame`, `› the recolour cache is per atlas and capped`; `character.test.ts › tints: ...` (pass). Placeholder avatar greys are exactly `#e6e6e6/#bdbdbd/#8f8f8f` (`placeholders.mjs`), and only avatar ops carry a tint, so no other art is affected.
- [x] `w` is the mirrored `e` unless a `w` override exists, pixel-aligned at every zoom — evidence: `perDir` `character.ts:71-78`, mirror maths `:195,198`; `paint.ts drawBox` (integer `translate(d.left + d.width, d.top)`, `scale(-1, 1)`, dest `0,0,d.width,d.height`, save/restore); `character.test.ts › w mirrors e`, `› a w override wins`; `paint.test.ts › a flipped op draws inside its whole-pixel screenRect at 1, 1.3 and 2.5` (pass).
- [x] A missing frame follows the fallback chain and never throws — evidence: `candidateKeys` `character.ts:81-101`, `hairCandidates` `:103-111`, `own()` guards a manifest without `frames`; `character.test.ts › fallback chain ...`, `› sit.s/sit.n alias front/back`, `› walk key missing falls back to stand, then to today's seated view`, `› direction-only hair ...`, `› exhausted body chain ...`, `› an empty manifest returns no ops and never throws` (pass).
- [x] Existing maps render as before with placeholder art — judged from tests and code (no browser here, as instructed): `character.test.ts › with the committed manifest the wrappers return today's keys, tints and positions` (every style × front/back × 4 dirs × 2 steps: legacy keys, anchors, no flip); `placement.ts` seated loop builds the same ops as the old `frameOp(..., [0,0], tint)` (same `x = chairX*TILE + anchor`, missing frame skipped); `walkerOps` chain gives the old walk→seated fallback; `placement.test.ts` unchanged and green; `palette.test.ts › rampFor equals the old multiply on the placeholder greys`; `public/sprites/*` untouched. The one intended difference (avatar outline `#2a3140` no longer multiplied, VIS-01) is listed for Ming below.

Ming verification after merge (from plan.md, not verified by the reviewer):
- Open `/dev/roommap` and the check-in map in a browser on `feature/change-game-ui`: seated, walking (all four directions), look-picker previews and check-in head look as before; confirm the unmultiplied 1 px avatar outline is acceptable (Assumption A2).
- Optional: `pnpm sprites:pack` on the machine with the Imersa sheets now also packs placeholders for the 21 optional keys.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `character.ts`/`palette.ts` are pure lib (`character.ts` imports only a type from `./placement`); pixel reads stay in `src/ui/roomlayout/paint.ts`; `check:layers` green. R2/R6/R7/R3: no schema, query, route or config change. R4: every changed product file is in the plan's file list; no out-of-plan files. R5: checks green, new logic tested.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `character.ts:194-196`: when the body is mirrored (`headAt.flipped`) but a head-group layer resolves to an unmirrored key (its own `w` key, or a legacy `.front` fallback), the layer is placed at the mirrored position yet drawn unflipped. Correct for a native `w` override; untested. A test can come with the first `w` head-group art.
- Placeholder `avatar.<layer>.stand.<d>` equals the walk step-0 drawing (legs apart), not a neutral stance. Fine for placeholders (plan Approach 7); real art replaces it.

### Follow-ups (out of scope)
- Register `w` override, `head`, `face`, `headwear`, `pants`, `shadow`, `hand` and hair `trim` keys with the art tickets (GAME-003/005), as impl-log notes.
- An outfit taking both shirt and pants colours (OQ-98) needs more index colours (plan A8): wardrobe tickets.
