Verdict: PASS

## Attempt 1 — 2026-12-17
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2537 files, no violations"
- `pnpm test` — exit 0, "Test Files 1001 passed | 1 skipped (1002); Tests 10561 passed | 7 skipped (10568)"
- `pnpm build` — exit 0
- `pnpm test:db` — CI-only; no schema/query change in this diff.
- Matches impl-log's reported results.

### Acceptance criteria
- [x] 1a 16 frames exported from the grid — `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key))" passes; 16 `assets/art/export/pet.chibi_boy.*.png` in the diff.
- [x] 1b Packed by `pnpm sprites:pack` — `committed-atlas.test.ts` › "pack --keep-atlas … byte for byte" and `pets.test.ts` › "committed atlas: every pet key …" pass.
- [x] 1c Never recolourable — `pets.test.ts` › palette test (loops `PET_KEYS`) passes; legend `scripts/sprites/pets.mjs:96-112` uses section 3 colours only.
- [x] 2a Fits the OQ-251 cell — bands/centring tests pass with `PET_BANDS.chibi_boy` (`pets.mjs:810`); new GAME-044 literal-bands test.
- [ ] 2b Reads clearly on the light and the dark background — FAILED for the raised hands, see Issue 1. Hair, trousers and jacket read on both panels.
- [ ] 3 Ming's contact-sheet review — not the reviewer's; happens on the PR (see Ming verification). `pets.test.ts` › contact sheet equals `work/tickets/GAME-047/contact-pets.png`: passes.
- [x] 4a Renderer fallback (`w` mirrored) — `candidateKeys` test loops script `PET_IDS`, passes.
- [x] 4b Atlas within its size limit — `fitsCanvas` test passes; atlas stays 1024 x 560 (origin/main 1024 x 560, checked by decoding both PNGs).
- [x] 4c Tests pin the key list — "PET_KEYS is exactly the 129 keys …"; 16 `keys.json` entries; golden snapshot adds 128 `chibi_boy` lines and nothing else.
- [x] 5 Existing pets unchanged — `git diff --stat origin/main...HEAD` over the 7 pets' exports and `pet.shadow.png` is empty; I recomputed `frameDigest` of all 536 frames of `origin/main`'s atlas: 0 mismatches with `scripts/sprites/fixtures/atlas-before-game-047.json`; "every pre-GAME-047 frame is unchanged" passes.
- [x] 6 Motion — new tests "chibi_boy walk: legs alternate …", "chibi_boy sit waves both hands …", "chibi_boy sleep: eyes closed …" pass. Contact sheet shows the pose. Readability: see Issue 1.
- [x] 7 Style guide — `docs/art/style-guide.md:419-450` lists id, palette, outline, motion and bands.
- [x] 8 UI screenshots — `contact-pets.png` and `screenshots/chibi-map.png` committed (PR links are the orchestrator's step).
- [x] 9 Checks green — above.

Out-of-plan files (R4): `src/lib/sprites/registry.test.ts:40` (113 -> 129) and `src/ui/announcements/officeScene.ts:8`
(`OFFICE_ATLAS_VERSION` = `8c1b6e9d2038`, equals `public/sprites/office.json` `meta.version`) are both one-line
updates forced by existing tests that pin the pet count and the atlas version. Justified in impl-log; accepted, not
a blocker. No High path touched.

### Issues
#### Issue 1 — 🔴 blocker — art readability (AC 2b, D222 rest pose)
- **Where**: `scripts/sprites/pets.mjs:675-716` (`CB_SIT_S`, `CB_SIT_N`, `CB_SIT_E`), the raised `P` hands.
- **Expected**: the waving hands (the rest pose Ming chose in D222) read on both panels. The plan's legend (plan.md
  Approach 2) puts the dark outline `O` `#2a3140` on "face, jacket, shoes, hands", and the style guide (§3 "1 px outline
  on every object sprite") requires it.
- **Actual**: the raised hands are bare `P` (`#f3e6d0`) blocks at cols 0-1 / 14-15 with no outline; they touch
  transparent pixels on their outer side, top and bottom. On the light panel of `contact-pets.png` (and the beige floor of
  `screenshots/chibi-map.png`) they almost vanish, so on light floors the pet reads as "standing with arms up beside the
  hair" rather than waving. They read fine on the dark panel.
- **Fix instruction**:
  1. Redraw the raised hands in `CB_SIT_S`, `CB_SIT_N` and `CB_SIT_E` so every `P` pixel's 4-neighbours that would be
     transparent are `O` instead (outline on top, outer side and bottom of each hand; e.g. a hand becomes `O` / `OP`
     / `OP` / `O`-style cluster, moved 1 px inward if needed to fit in cols 0-15). Keep s/n centred within 2 px and the
     sit height within `PET_BANDS.chibi_boy.sit` (adjust the band only if the real height changes, and record it).
  2. Add a test to `scripts/sprites/pets.test.ts` (next to "chibi_boy sit waves both hands"): "chibi_boy sit: every hand
     pixel is outlined" — in `keyRows("pet.chibi_boy.sit.{s,e,n}")`, no `P` has a 4-neighbour that is `.` or outside the
     grid.
  3. Re-run `pnpm sprites:pets`, `pnpm sprites:pack --keep-atlas`, copy the new `.cache/sprites/pets-preview.png` to
     `work/tickets/GAME-047/contact-pets.png`, update `OFFICE_ATLAS_VERSION` to the new `meta.version`, retake
     `screenshots/chibi-map.png` with the same reverted demo edit, and re-run all Checks. The pre-GAME-047 fixture must stay
     unchanged (only `pet.chibi_boy.*` frames may move).
  4. Record the new hand grids and the contact-sheet check in a new impl-log attempt.

### Rules (CLAUDE.md)
No violations found. R1: no `src/server` import; layers check green. R2/R6/R7/R3 not applicable (no schema, query, route
or env). R4: two test-forced out-of-plan lines, justified. R5: new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 The walk/front `P` hands on the last body row (`CB_BODY_S`, `pets.mjs:649`, `"..OPPSWWWWSPPO.."`) also have no
  outline below (row 11 has `.` under cols 3-4 and 11-12); a 1 px faint spot on light floors. Optional while redrawing.
- 💭 impl-log says "Atlas after: see office.json"; the atlas size did not change (1024 x 560); state it.

### Follow-ups (out of scope)
- GAME-048: add `chibi_boy` to the lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES` ("Chibi boy") and restore the
  lib-equals-script parity test in `pets.test.ts`.
- An animated wave (two sit frames) would need a renderer change.

### Ming verification (carry to the PR)
- Before merge (D138, AC 3): Ming reviews the contact sheet (light and dark panels) and the in-map screenshot, plus plan
  Decisions 1-6; his answer goes verbatim and dated under `## Notes / answers from Ming` in `ticket.md`.

## Attempt 2 — 2026-12-17
Verdict: PASS

Re-plan after Ming's size and style change (32 x 48 standing chibi boy); full redraw. Diff base `origin/main`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished … on 2661 files".
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2537 files, no violations".
- `pnpm test` — exit 0, "Test Files 1001 passed | 1 skipped (1002); Tests 10569 passed | 7 skipped (10576)".
- `pnpm build` — exit 0.
- `pnpm test:db` — CI-only; no schema, query or seed change in this diff.
- Matches impl-log attempt 2's reported results. `git status --porcelain` clean after the run (no leftover dev-page edits).

### Acceptance criteria (plan.md verification table)
- [x] 1a 16 frames exported from the grids — `pets.test.ts` › "export PNGs: exactly PET_KEYS, each byte-equal to encodePng(buildFrame(key)), anchor per cell" passes; 16 `assets/art/export/pet.chibi_boy.*.png` in the diff.
- [x] 1b Packed — `pets.test.ts` › "committed atlas: every pet key is an export frame of its cell size and anchor …" and `committed-atlas.test.ts` › "pack --keep-atlas … byte for byte" pass. Manifest: `pet.chibi_boy.sit.s` 32 x 48 anchor `[0, -16]`, `pet.chibi_boy.sleep` 32 x 16 anchor `[0, 16]`.
- [x] 1c Never recolourable — palette test (loops `PET_KEYS`) passes; legend `scripts/sprites/pets.mjs:106-121` uses section 3 colours plus `#e86a5a` (Accent warm red).
- [x] 2a Standing in its own cell, 36-40 px — "pet cells: chibi_boy walk/sit 32x48, sleep 32x16 …", "visible height and bottom row per pet …", "PET_BANDS.chibi_boy literal" (walk [36,40], sit [36,42], sleep [13,13], walkY1 [47,47]) pass.
- [x] 2b Taller than the character — "chibi_boy in the committed manifest › is taller than any character frame" passes (every `avatar.*` ≤ 32 px, every standing chibi frame ≥ 36). Seen in `screenshots/chibi-map.png` (boys beside seated/standing characters) and `screenshots/chibi-preview.png` (clearly taller than the standing character).
- [x] 2c Upright, legs alternate — "chibi_boy stands upright …" and "chibi_boy walk: legs alternate …; y1 is 47" pass; contact sheet shows two-legged walk in s/e/n.
- [x] 2d Chibi style — "chibi_boy proportions: head is 45-55% …; eyes have a highlight I in s and e, none in n" passes (head 20 of 38 rows). Likeness is Ming's (AC 4).
- [x] 2e Every pixel outlined — "chibi_boy: every pixel is outlined" passes (attempt-1 Issue 1 resolved: raised hands `CB_WAVE`, `pets.mjs:752-764`, are fully ringed by `O`).
- [x] 2f Reads on light and dark — I looked at both panels of `contact-pets.png` (zoomed): hair (light rim `R`), trousers (rim), white jacket, shoes and the raised hands read on both panels; on the light panel and the beige map floor the waving hands are now clearly outlined. See nit on dark sleeves.
- [x] 3 Larger cell works where pets are drawn — "stands with its feet on the tile bottom, centred; zzz just above the lying boy; click box is the frame" and "picker preview box is 48 high …" pass. `pet.shadow` (16 x 16, anchor `[8, 16]`) stays centred at tile x + 16 under the 32-wide frame (`src/lib/sprites/pet.ts:162-171`). Screenshots show wave rest beside sofas, n-view walking, desk occluder, picker stand/sit/sleep. No renderer change.
- [x] 3b / 6 The 7 existing pets unchanged — `git diff --stat origin/main...HEAD` lists only `pet.chibi_boy.*` exports; "every pre-GAME-047 frame is unchanged" (536-frame fixture, digest + size + anchor + source) passes. Fixture unchanged since attempt 1 (origin/main atlas unchanged, per impl-log).
- [ ] 4 Ming's contact-sheet review — not the reviewer's; on the PR (see Ming verification). "buildPreview() … the ticket copy equals it" passes.
- [x] 5a Renderer fallback — "candidateKeys resolves every walk/sit pose …; w uses e flipped, centred" passes.
- [x] 5b Atlas size — "atlas is ATLAS_WIDTH wide and fitsCanvas" passes; atlas 1024 x 560 -> 1024 x 587 (decoded `public/sprites/office.png`), as impl-log states.
- [x] 5c Key list pinned — "PET_KEYS is exactly the 129 keys …", "keys.json: every PET_KEY has the pet entry shape" (15 `tiles [1, 1]`, sleep `null`) pass; golden snapshot adds only `pet.chibi_boy.*` lines.
- [x] 7 Style guide — `docs/art/style-guide.md` Pets section lists id, cells/anchors, chibi proportions, palette, outline, motion, bands (sleep 13).
- [x] 8 UI screenshots — `contact-pets.png`, `screenshots/chibi-map.png`, `screenshots/chibi-preview.png` committed; PR links are the orchestrator's step.
- [x] 9 Checks green — above.

Plan deviation: sleep cell 32 x 16 (anchor `[0, 16]`) instead of 32 x 24, recorded and reasoned in impl-log (zzz placement from the frame top) and pinned by tests. Accepted: same intent as the plan, smaller.

### Scope (R4)
- Out-of-plan, attempt 2: `src/ui/announcements/officeScene.ts:8,27-30` — `OFFICE_ATLAS_VERSION` and the atlas `x`/`y` of 3 `SCENE_PROPS`, forced by `officeScene.test.ts` comparing them with `office.json` after the repack moved frames (content of every pre-existing frame is unchanged, fixture test). Only used by the in-app `OfficeScene.tsx` with the version-busted URL. Accepted.
- Out-of-plan, attempt 2: `src/lib/sprites/wardrobe-sheet-frames.test.ts:105-106` — excludes `pet.chibi_boy.*` from "PET_SHEET_ANCHOR equals every builtin pet anchor"; the plan keeps the upload template at 16 x 16 (Decision 3, `PET_SHEET_ANCHOR` untouched), so this exclusion is the direct consequence. Accepted.
- Carried over from attempt 1 (accepted there): `src/lib/sprites/registry.test.ts:40` (113 -> 129), `src/lib/sprites/pet.test.ts` (chibi in the not-flying list), `committed-atlas.test.ts` + fixture.
- `work/backlog.md`, `work/decisions.md` (D222 + amendment): orchestrator bookkeeping.
- No High path touched. No lib `PET_IDS`, seed, migration or renderer change.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` green; the new `scripts/sprites/pets.test.ts` imports from `src/lib/**` and the pure `src/ui/portal/pixel-look-preview` (as planned), no `src/server`. R2/R3/R6/R7 not applicable. R4: see Scope. R5: new logic (`PET_CELLS`, `cellOf`, `atCell`, preview tile height) has tests.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 The 3 x 3 plus-shaped badge (`pets.mjs:719-721`, sleep `:853-855`) reads as a blue "+" (medical-cross look) in `chibi-map.png` and the picker shot, while D222 says "plain round badge, no emblem". It is the standard 3 px disc, but worth naming to Ming at the likeness review; a 4 x 4 disc with cut corners or a 2 x 2 dot would read rounder.
- 💭 Sleep frame: a frontal face (two closed eyes, mouth) on a sideways body reads more like a head on a pillow than "lying on his side"; Ming judges.
- 💭 Dark panel: the black sleeves `K` `#3a4250` with outline `#2a3140` nearly merge with the dark map on the raised arms; the hands and jacket still read, so the wave pose survives.
- 💭 The shared 10 x 3 `pet.shadow` is barely visible under the 12 px wide feet in `chibi-map.png`; Decision 5 already lists an own wider shadow as a follow-up.
- 💭 Test name "picker preview box is 48 high with both bottoms aligned" (`pets.test.ts:448`) only asserts the height.
- 💭 impl-log attempt 2 "Files touched" omits the carried-over `registry.test.ts`, `pet.test.ts`, `committed-atlas.test.ts`, fixture and golden snapshot.
- 💭 Sleeping on the map was not screenshotted (only via the zzz test and the picker shot).

### Follow-ups (out of scope)
- GAME-048: lib `PET_IDS`, `wardrobe.test.ts`, `PET_NAMES` "Chibi boy", restore the lib-equals-script parity test.
- Renderer follow-ups (Decisions 4, 5, 7, 10): tall pet never overlapping the chair tile, own wider shadow, animated wave, tighter click box.

### Ming verification (carry to the PR)
- Before merge (D138, AC 4): Ming reviews `contact-pets.png` (light and dark panels), `screenshots/chibi-map.png`, `screenshots/chibi-preview.png` and plan Decisions 1-10 (plus the sleep-cell deviation 32 x 16 and the badge shape); his answer goes verbatim and dated under `## Notes / answers from Ming` in `ticket.md`.

## Attempt 3 — 2026-12-17
Verdict: PASS

Ming's follow-up after approving attempt 2: the Chibi boy about 4 px narrower in every frame. Diff reviewed: `git diff HEAD~2 HEAD~1` (commit bbb2e101).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished … on 2663 files".
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2539 files, no violations".
- `pnpm test` — exit 0 (includes the pets, committed-atlas, officeScene and fixture tests).
- `pnpm build` — exit 0.
- `git status --porcelain` clean afterwards. Matches impl-log "Attempt 3".

### Evidence
- Only Chibi boy changed: the diff touches 16 `assets/art/export/pet.chibi_boy.*` exports, `scripts/sprites/pets.mjs`, the repacked `public/sprites/office.{json,png}`, `officeScene.ts` and ticket artefacts. No other pet export changed. The "every pre-GAME-047 frame is unchanged" fixture test (7 other pets, byte digest, size, anchor) passes; the fixture is unchanged.
- Widths decoded from the exported PNGs: walk s/e/n all 20 px (x 6..25), sit (wave) s/e/n 26 px (x 3..28), sleep 26 px (x 3..28). This matches impl-log (24 -> 20, 30 -> 26) and is 4 px narrower in every frame. Cells unchanged (32 x 48, sleep 32 x 16), centred.
- Outline, centring, proportion, height-band and "every pixel is outlined" tests pass without edits to `PET_BANDS` or the tests; height unchanged.
- Images: `contact-pets.png` (light and dark panels) shows the narrower boy in every pose, face, outline and wave hands intact, the 7 other pets unchanged. `screenshots/chibi-map.png` shows the narrower waving boys beside the sofas, still taller than the seated characters. `screenshots/chibi-preview.png` shows a pose strip (stand, walk E, back, wave, sleep) beside the character body; the boy is still clearly taller.

### Scope (R4)
- Out-of-plan: `src/ui/announcements/officeScene.ts` is `OFFICE_ATLAS_VERSION` only (its test requires it to equal the atlas version). Accepted. No High path touched. No `SCENE_PROPS` change.
- `chibi-preview.png` was replaced by a static strip because the old preview dev page is gone (impl-log says so). Accepted.

### Issues
None.

### Rules (CLAUDE.md)
No violations. R5: existing tests cover the new shape.

### Nits (do not block)
- 💭 The attempt-1/2 nits on the "+" badge and the sleep face still apply; the narrower head makes the badge no easier to read.
- 💭 `chibi-preview.png` is no longer produced by a tool, so it will go stale on the next art change.

### Ming verification (carry to the PR)
- Ming checks that the narrower width is what he meant (`contact-pets.png`, `screenshots/chibi-map.png`, `screenshots/chibi-preview.png`) before merge.
