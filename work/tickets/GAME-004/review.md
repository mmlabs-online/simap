Verdict: REWORK

## Attempt 1 — 2026-12-03
Verdict: REWORK

Summary: the code, tests, tooling and reproducibility are sound. AC 1 and AC 2 are met, and the in-place remap
reproduces byte for byte. The rework covers only the data in `assets/art/recolour-map.json`. Three mappings break the
plan's own curation rules (plan.md, Approach step 3) on the most visible furniture. Ming would be shown a sheet with
known-bad results. Fixing them is a data change plus a re-run of `pnpm sprites:recolour` from the base atlas.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 1335 files, no violations".
- `pnpm test`: first run exit 1, with 1 failure in `src/server/identity/verify.test.ts › happy path` (`exp` off by
  1 s, a clock-second boundary flake in a file this ticket does not touch). The file passed 3/3 when run alone. A full
  re-run gave exit 0: "Test Files 525 passed | 1 skipped; Tests 5204 passed | 7 skipped", which matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db`: skipped (no DATABASE_URL; no DB change).
- Extra, independent (scratch scripts, nothing written to the repo):
  - I re-applied `recolourImg`/`tableFor` to the base atlas (`git show origin/feature/change-game-ui:public/sprites/office.png`).
    The output equals the committed `office.png` byte for byte, version `72a3cfe18be5` matches `office.json`, and
    0 unmapped colours remain.
  - Base vs committed atlas: same size (1024x300); 0 changed pixels outside the 84 imersa/2dpig map frames; 0 alpha
    changes anywhere.
  - Regenerating the before/after sheet gives a PNG identical to `.cache/sprites/recolour-before-after.png`, with all
    84 keys.

### Acceptance criteria
- [x] Every Imersa and 2dPig sprite uses only §3 palette colours. Evidence: `recolour.test.ts › committed atlas ›
  every imersa-office and 2dpig-office map frame uses only section 3 furniture colours` passes. My own frame histograms
  show only `FURNITURE_PALETTE` colours.
- [x] Keys and frame geometry are unchanged. Evidence: the `office.json` diff is only `meta.version`. The diff of
  `sprite-map.json`/`keys.json` is empty. Atlas size is the same and nothing changed outside the frames.
  `committed-atlas.test.ts` passes. `recolour.test.ts › pack output equals the committed atlas…` passes, comparing the
  5 2dPig keys (the 2dPig sheet is committed).
- [ ] Ming has reviewed the before/after sheet. This is Ming's step after the PR and does not block this review. The
  sheet is produced, documented (style guide §8b *Recolour*, impl-log) and reproducible. It should not go to Ming until
  Issues 1–3 are fixed.

Ming verification after merge (carry into the PR): AC 3 sheet review; Imersa pack reproduction on a machine that has
the sheets (M-G1); manual check of the check-in map and the editor at 1x and 2x.

### Issues
#### Issue 1 — 🔴 blocker — door and window glass mapped to opaque greys (plan Approach 3: map by §3 role)
- **Where**: `assets/art/recolour-map.json`, section `2dpig-office` (`"#3b5dc9": "#7d8896"`, `"#41a6f6": "#98a1b0"`,
  `"#29366f": "#2a3140"`); affects `door.s`, `door.n`, `window.double`.
- **Expected**: glass reads as glass, using the §3 Glass row (`#bfe3f5`, `#eaf7ff`, frame `#7d8896`), the same way
  `window.single` already does (12% `#bfe3f5`).
- **Actual**: `door.s` after = `#2a3140` 45%, `#7d8896` 35%, `#98a1b0` 17%, `#bfe3f5` 2%. `window.double` after =
  `#2a3140` 56%, `#7d8896` 27%. Both read as dark metal slabs, which does not match `window.single`.
- **Fix instruction**: add per-key `overrides` for `door.s`, `door.n` and `window.double` (keep the section values for
  `sofa`/`table.coffee`). Suggested mapping: `#73eff7`→`#eaf7ff`, `#41a6f6`→`#eaf7ff` or `#bfe3f5`, `#3b5dc9`→`#bfe3f5`,
  `#29366f`→`#7d8896`, `#1a1c2c`→`#2a3140`. The glass panes should be mostly Glass light tones, with outline only on
  the frame edge.

#### Issue 2 — 🔴 blocker — meeting-table wood grain mapped to Outline (plan Approach 3: Imersa wood → Wood furniture/Table; only outline-like darks → `#2a3140`)
- **Where**: `assets/art/recolour-map.json`, `overrides` for `table.meeting.s/.n/.e/.w` (and the matching
  `imersa-office` entries), notably `#6b4c3e` and `#5d433a`.
- **Expected**: the table keeps 2–3 wood tones (§4 "2–3 flat tones per material"; plan A3). `#2a3140` is used only
  for the real dark edges (e.g. `#392920`, `#2f3237` and darker).
- **Actual**: `table.meeting.s` after = `#a5805c` 59%, `#2a3140` 30% (before: `#795747` 36%, `#87624f` 19%,
  `#6b4c3e` 18%, …). `.e` has 33% outline. On the sheet this shows as heavy dark stripes across the whole top, and the
  table looks broken.
- **Fix instruction**: map the mid browns to two or three distinct tones from Wood furniture/Table (for example
  `#87624f`→`#c9a27a`, `#795747`→`#a5805c`, and `#6b4c3e`/`#5d433a`→`#a5805c` or `#cdb995` as grain). Keep only the
  near-black browns on `#2a3140`. Target: outline at or below ~10% of the frame. Check all four views on the sheet.

#### Issue 3 — 🔴 blocker — desk ramp collapsed to one dark tone; Desk top colours unused (plan Approach 3: "each material keeps 2–3 tones where §3 has them")
- **Where**: `assets/art/recolour-map.json`, `overrides` for `desk.single.s/.n/.e/.w`.
- **Expected**: per plan, the desk uses the Desk role with its tones: top `#f6f5f2`/`#ffffff`, front
  `#d8d3ca`/`#c3bdb2`, shadow edge `#8c95a3`. The top surface should be light and the front or legs darker, so the
  desk keeps its shading.
- **Actual**: `desk.single.s` after = `#8c95a3` 60%, `#2a3140` 15%, `#c3bdb2` 2%, `#d8d3ca` 1%, and 0% Desk top.
  The three main wood tones (`#ae8a6e`, `#a37f65`, `#95735b`, 51% together) all go to `#8c95a3`. The desk reads as a
  flat grey cabinet. It is the seat object, the most repeated sprite on the map.
- **Fix instruction**: map the three main wood tones to at least two distinct Desk tones: the lighter tone(s) of the
  top surface to `#f6f5f2` (or `#ffffff` for the highlight), the darker tones to `#d8d3ca`/`#c3bdb2`, and keep
  `#8c95a3` for the shadow edge. If light desks look wrong next to the floor, say so in impl-log for Ming rather than
  choosing Wood furniture yourself (the plan maps desks to Desk).

After Issues 1–3: re-run from the base atlas (style guide §8b *Recolour*: `git show origin/feature/change-game-ui:…`
into `.cache/sprites/recolour-before/`, then `pnpm sprites:recolour`). Then run `pnpm sprites:recolour --check`, run
every Check, look at the regenerated sheet, and record the before/after colour shares of the fixed keys in impl-log.

### Rules (CLAUDE.md)
No violations found. R1: only `scripts/`, `assets/`, `docs/`, `public/`, `work/` change, and check:layers is green.
R3: no env or secrets. R4: every changed file is in the plan's file list. `work/ming-todo.md` (M-G1) was added by the
orchestrator per plan Approach step 7. R5: new logic is covered (`recolour.test.ts`, 2 new `pack.test.ts` cases).
R2/R6/R7: not affected.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/sprites/pack.test.ts` › "applies recolour-map.json to map frames only" checks that an export is untouched,
  but not that a placeholder is untouched (the plan's test row names both).
- `plant.large` after is 33% `#2a3140`: the dark leaf greens (`#28481e`, `#183013`) went to Outline, not
  `#337a4d`. It looks acceptable on the sheet; worth a look while you are in the table.
- `recolour-atlas.mjs` apply mode does not detect a "before" atlas that has already been recoloured. That is harmless
  because the table is idempotent (tested), but the docs' "never over an already recoloured one" is advice only.
- `work/ming-todo.md` is edited on the GAME branch. Expect a merge conflict when `feature/change-game-ui` meets `main`.

### Follow-ups (out of scope)
- An optional guard test, e.g. the outline share per recoloured frame stays under a threshold, to catch ramp collapse
  to `#2a3140` automatically.
- §4 outlines and new §3 colours (plan A1/A3), if Ming asks for them after the sheet review.
