## Attempt 1 — 2026-12-03
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D142). 21 files, +1829 / -5 (incl. work files).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1401 files)
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit, no errors)
- `pnpm check:layers` — exit 0, "check-layers: 1335 files, no violations"
- `pnpm test` — exit 0, "Test Files 524 passed | 1 skipped (525)", "Tests 5187 passed | 7 skipped (5194)" (matches impl-log)
- `pnpm build` — exit 0, "Compiled successfully"
- `pnpm test:db` / `pnpm schema:check` — skipped, no DATABASE_URL (no schema or server change in the diff)
- Local CLI runs (output into the scratchpad, not the repo):
  - `pnpm sprites:template --out <tmp>/t1` and `--out <tmp>/t2` — 9 kinds; `sha256sum` of all 18 files (PNG + JSON) identical across both runs. Opened `hair.png`: magenta rings on s/e/n, grey on w and trim.*, labels above the cells, blue guide ticks in the gutters.
  - `pnpm sprites:palette assets/art/sources/metrocity/v1/CharacterModel/Shadow.png` — `# sheet` / `#0000004e  64`; on a missing file exits 1 with an ENOENT message.
  - `pnpm sprites:derive` — "sprites:derive: 0 file(s)", exit 0 (empty folder).
  - `pnpm sprites:contact --out <tmp>/c.png` — "1122x2320", exit 0.
  - `git status --short` clean after the checks and the CLI runs; nothing written under `public/`.

### Acceptance criteria
- [x] `pnpm sprites:template` writes the template PNGs deterministically — evidence: `template.test.ts` (7 tests, incl. "writes one PNG + JSON per kind … identical bytes", "every pixel inside every cell is transparent; label pixels lie in the label strip", "required = direction not w and not trim.*", "head and feet guide ticks are in the gutter") pass; reviewer double run gives identical sha256 for all 18 files.
- [x] A derive file can crop, mask, palette-map and shift; the pack picks up its output — evidence: `derive.test.ts:66,79,101,115,129` step tests; `derive.test.ts:184` derived sheet packed through a sprite-map `derived` source as source "map" with index-colour pixels and `head` [2, 4]; `derive.test.ts:222` export packed as source "export" with anchor [13, 26]; `derive.test.ts:138,165` error and nothing-written cases. All pass.
- [x] `pnpm sprites:palette <png>` lists colours with counts — evidence: `palette.test.ts:15,24,33` pass; reviewer run on Shadow.png above.
- [x] `pnpm sprites:contact` renders a review sheet from the current atlas — evidence: `contact-sheet.test.ts:40,61,92,113,132` pass (132 spawns the CLI against the committed atlas); reviewer run above.
- [x] No new runtime dependency — evidence: `git diff origin/feature/change-game-ui...HEAD -- package.json` shows only the four `sprites:*` script lines; `pnpm-lock.yaml` unchanged; new modules import only `node:*` and `./` repo files.

Guardrails: no `public/sprites/*` change, no `assets/art/derived/` or `assets/art/export/` file in the diff, no derive JSON committed (only `assets/art/derive/.gitkeep`); `pnpm sprites:pack` not run by the reviewer; impl-log states it was not run and `public/` is unchanged in the diff.

Scope: every changed file is in plan.md "Files to create / modify" (raster, font, template, derive, palette, contact-sheet + tests, `.gitkeep`, package.json, `.gitignore`, style guide, CLAUDE.md). No High path touched. No out-of-plan file.

### Ming verification after merge
- Open one template (`pnpm sprites:template` → `.cache/sprites/templates/body.png`) at 4–8× zoom: grid, labels above cells, guide ticks and required marks readable.
- Open the `pnpm sprites:contact` output: today's placeholder/legacy characters in every direction and pose at 4×.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: all new code is under `scripts/`; nothing in `src/` imports it; `check:layers` green. R2/R6/R7: no schema, query or route. R3: no env or secret. R4: diff matches the plan's file list. R5: checks green, new logic has tests.

### Blockers from review agents
None (no review-trigger path changed).

### Nits (do not block)
- `scripts/sprites/derive.mjs:137` — `registry[out.export]` and `out.export in mapped` are plain-object lookups, so an export key like `constructor` passes the "known key" check. Use `Object.hasOwn` (as `contact-sheet.mjs:48` does).
- `scripts/sprites/derive.mjs:43` — `strict` is accepted on any step (e.g. `{ "clear": [...], "strict": true }`) and silently ignored; it could be rejected outside `map`.
- `scripts/sprites/derive.mjs:229` — two derive files with the same output path are not reported; the later one wins silently.
- `scripts/sprites/palette.mjs:87-88` — a non-numeric `--cell` / `--row` falls back to the whole-sheet listing without a message.
- `scripts/sprites/template.mjs:49` — `required(suffix)` instead of the plan's `required(kind, suffix)`; fine today, since the rule does not depend on the kind. GAME-021 reuses it.
- impl-log "Attempts" in ticket.md still reads 0 (orchestrator bookkeeping).

### Follow-ups (out of scope)
- `derive --check` plus CI and `loop.config.md` Checks wiring when GAME-005 commits the first derived sheet (A3).
- `strict` map: report all unmapped colours of every cell in one run (already collected per cell; currently stops at the first failing cell).
- Duplicate-output detection across derive files (see nit).
