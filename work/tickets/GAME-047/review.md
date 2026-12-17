Verdict: REWORK

## Attempt 1 — 2026-12-17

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
