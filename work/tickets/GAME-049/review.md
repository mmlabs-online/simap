Verdict: PASS

## Attempt 1 — 2026-12-17
Verdict: PASS

Scope reviewed: commit `2cd8328a` (`git diff 2cd8328a~1 2cd8328a`), plan.md, impl-log.md attempt 1. GAME-047's changes on
the same branch are not re-reviewed.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished in 208ms on 2668 files".
- `pnpm typecheck` — exit 0. `pnpm check:layers` — exit 0, "check-layers: 2543 files, no violations".
- `pnpm test` — exit 0, "Test Files 1003 passed | 1 skipped (1004); Tests 10618 passed | 7 skipped (10625)". Matches impl-log.
- `pnpm build` — exit 0, route table printed, no errors.
- `git status --porcelain` after the checks: clean.
- `pnpm test:db` — CI-only; no DB change in this ticket.

### Acceptance criteria
- [x] 1a 1 pet, 16 frames exported from the grids — `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)) …" green (loops PET_KEYS incl. `coat_boy`); 16 `assets/art/export/pet.coat_boy.*.png` in the diff; 16 `coat_boy` entries in `src/lib/sprites/keys.json`.
- [x] 1b D223 cells — "pet cells: human pets walk/sit 32x48, sleep 32x16; every other pet 16x16" (`isHuman`), green; `PET_CELLS.coat_boy` in `scripts/sprites/pets.mjs:28`.
- [x] 1c Packed by `pnpm sprites:pack` — `committed-atlas.test.ts` › "pack --keep-atlas over the committed atlas reproduces office.png and office.json byte for byte", green.
- [x] 1d Never recolourable — palette test loops PET_KEYS, green; legend `PET_LEGENDS.coat_boy` uses only section 3 colours (reviewed `pets.mjs:127-151`).
- [x] 2a Upright, legs alternate — "coat_boy stands upright …", "coat_boy walk: legs alternate …; y1 is 47" (parameterised over `HUMAN_PETS`), green.
- [x] 2b Taller than the character — "coat_boy in the committed manifest › is taller than any character frame" (>= 36 px vs avatar <= 32), green; visible in `screenshots/coat-map.png` (Coat boy beside seated characters).
- [x] 2c Every pixel outlined — "coat_boy: every pixel is outlined", green.
- [x] 2d Chibi proportions and Ming's width — "coat_boy proportions: head is 45-55% …"; "coat_boy: standing width 18-22 px, centred" (walk 18-22, sit <= 26, centre within 2 px), green.
- [x] 2e Look traits, distinct from the Chibi boy — "coat_boy look: blue iris, long beige coat, closed smile"; "the 9 pets differ in every frame", green. Contact sheet: beige coat, blue eyes, closed smile vs the Chibi boy's white shirt, brown eyes, open red mouth; clearly distinct at a glance.
- [x] 2f Rest pose = standing as in the picture — "coat_boy sit: one hand holds the coat at the chest, the other is in the pocket", green; `coat-preview.png` Rest S/E/N.
- [x] 2g Sleep lying, eyes closed — "coat_boy sleep: eyes closed (no E or I), y1 is 15, wider than tall", green.
- [x] 2h Readable on light and dark — checked both panels of `work/tickets/GAME-047/contact-pets.png` and `coat-preview.png`: hair keeps its `R` rim on dark, trousers and soles keep the rim, coat edge reads on both; no frame where hair, trousers, shoes, hoodie or coat edge vanish. On the light map (`coat-map.png`) all parts read.
- [ ] 3 Ming reviews contact sheet + in-map screenshot before merge (D138) — Ming verification on PR #528 (not the reviewer's). Reviewer check done: the contact-sheet test (light and dark panels; ticket copy equals `buildPreview()`) is green with the refreshed 9-row sheet.
- [x] 4a Key resolves through the renderer fallback — "candidateKeys resolves every walk/sit pose of every pet …" loops script `PET_IDS` incl. `coat_boy`, green.
- [x] 4b Larger cell on map and in previews — "coat_boy in the committed manifest › feet on the tile bottom, centred; zzz just above; click box is the frame" and "› picker preview box is 48 high", green.
- [x] 4c Atlas within its size limit — "atlas is ATLAS_WIDTH wide and fitsCanvas" green; impl-log: 1024 x 587 → 1024 x 604.
- [x] 4d Tests pin the key list — "PET_KEYS is exactly the 145 keys …", keys.json shape test, `registry.test.ts:40` 145, green.
- [x] 5 The 8 existing pets' frames unchanged — `committed-atlas.test.ts` › "every pre-GAME-049 frame is unchanged" (552-frame fixture `scripts/sprites/fixtures/atlas-before-game-049.json`), green; `git diff --name-only 68e075e3 HEAD -- assets` lists only the 16 `pet.coat_boy.*` files. No `CB_*` grid, helper or timing array edited (diff of `pets.mjs` only adds).
- [x] 6 Style guide — `docs/art/style-guide.md` Pets section lists `coat_boy`, its cell, palette, look, rest/sleep pose and bands.
- [x] 7 UI PR screenshots — `work/tickets/GAME-049/screenshots/coat-map.png`, `coat-preview.png`, refreshed `work/tickets/GAME-047/contact-pets.png` committed.
- [x] 8 All checks green — see Checks.

### Issues
None.

### Scope
Every changed file is in the plan's file list (pets.mjs, pets.test.ts, committed-atlas.test.ts, new fixture, 16 exports,
keys.json, office.png/json, officeScene.ts version + `SCENE_PROPS` x (forced by the repack, plan item), golden snapshot
(only `pet.coat_boy.*` lines added), registry/pet/wardrobe-sheet-frames tests, style guide, contact sheet, screenshots,
impl-log). The temporary `src/app/dev/roommap-busy` edit is not in the commit. No High path.

### Rules (CLAUDE.md)
No violations found. R1: only `scripts/`, data, docs, tests and a `src/ui` constant change; `check:layers` clean.
R4: no seed, lib `PET_IDS`, renderer or Chibi boy change. R5: new tests listed above. R2/R3/R6/R7 do not apply.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 Likeness for Ming (AC 3): the single fringe strand between the eyes (`CO_HEAD_S` rows 7-9, the `LL`/`HH` notch at x 9-10) reads at 1x as a dark dot on the forehead ("third eye") in `coat-map.png` and Walk S/Rest S; a 2-px-wide strand or ending it at the eyebrow line may read more like hair.
- 💭 Rest S: `CO_BENT` puts the elbow 5 px left of the torso with an outlined coat loop; on the map (`coat-map.png`) it reads a little like a handle/ring rather than a bent arm. Worth showing Ming explicitly when asking about the rest pose.
- 💭 `coat-preview.png`'s "Character" is the grey placeholder body (`avatar.body.stand.s`), so the height comparison there understates a dressed character; `coat-map.png` covers it with real characters (already noted in impl-log follow-ups).
- 💭 Local variable name `chibiKeys` in the `HUMAN_PETS` loop (`pets.test.ts`) now also holds `coat_boy` keys; `humanKeys` would read better.

### Follow-ups (out of scope)
- A true west rest pose needs a `w` key and a renderer change (mirroring `e` swaps the lapel hand) — impl-log follow-up.
- GAME-048: add `coat_boy` ("Coat boy") to lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES`; parity remainder becomes `[]`.
