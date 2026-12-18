# Review — SIM-254: Tết season entry and palette (SHL-07)

## Attempt 1 — 2026-12-18
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format" (2715 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit).
- `pnpm check:layers` — exit 0, "2583 files, no violations".
- `pnpm test` — exit 0, 10921 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm vitest run src/lib/color/tokens.test.ts -t tet` — 9 passed (the generic seasons suite runs the `tet` block: file exists, import order, selectors, 7 tokens, light/dark AA pairs).
- `pnpm test:db` / `pnpm schema:check` — not run (CI-only per loop.config.md, no local `DATABASE_URL`); the diff touches nothing under `db/` and no server code, so CI's run is the remaining evidence for AC6's DB half.

### Acceptance criteria
- [x] AC1 `parseSeason("tet")`, dropdown order, saving stores `tet`, both switches on — evidence: `src/lib/season.ts:16` entry; `src/lib/season.test.ts` "SEASONS is christmas then tet…", "parseSeason keeps a listed key…" (incl. `Tet`/`TET`/`tết` → null), "tet defines snowfall and season-cursor…", SEASON_INIT_SCRIPT "lists tet and its effects…"; `src/lib/validate/season.test.ts` "tet with both effects is accepted"; `src/ui/theme/theme-state.test.ts` "selectDraft to tet…"; `ThemeSettingsView.test.tsx` "tet draft: two switches, both checked…". All green.
- [x] AC2 Tết token values in light and dark, WCAG test passes, Christmas values unchanged — evidence: `src/styles/seasons/tet.css` (hex exactly as plan step 2), `globals.css:4` import; tokens.test `tet` block green; christmas.css diff only touches the header comment and cursor selectors, token blocks unchanged. Screenshots `theme-tet-{light,dark}.png` show red/apricot-gold; warmth judgement is Ming's (below).
- [x] AC3 "Falling blossoms" + Tết hints, Christmas keeps "Snowfall" — evidence: `src/ui/copy/theme.ts` `effectCopyBySeason` (`satisfies Record<Season, …>`), `src/ui/copy/theme.test.ts` (Christmas strings pinned byte-identical), `ThemeSettingsView.test.tsx` "tet draft: Falling blossoms…; no Snowfall" and Christmas test `not.toContain("Falling blossoms")`. Green.
- [x] AC4 No Christmas cursor under Tết; Christmas unchanged — evidence: every cursor selector in `christmas.css` now `html[data-season="christmas"][data-season-cursor="on"]`; `scripts/seasons/christmas-cursor.test.ts` "css selector is scoped to the christmas season" (every `[data-season-cursor="on"]` preceded by the season attr) and new "no other season file sets a cursor…". Impl-log scripted Chromium check: tet → `auto`/`pointer`, christmas → cursor image on both. Green.
- [x] AC5 No snowflakes under Tết — evidence: `src/lib/snow.ts` `hasSnowLook`, `src/ui/shell/snow-gate.ts` gate requires it and observer watches `data-season`; `snow-gate.test.ts` tet case false and filter `["data-season-snow","data-season"]`; `snow.test.ts` `hasSnowLook` tests. Impl-log demo check: no snow canvas under tet. Green.
- [x] AC6 No migration, drift guards pass — evidence: `git diff --stat origin/main...HEAD -- db .github` empty; `season.test.ts` drift guards green in `pnpm test`; DB-side checks left to CI (see Checks).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui/shell` → `@/lib/snow`, dev page → ui/lib only (check:layers green). R2: no schema change. D36: Tết copy in `src/ui/copy/theme.ts`, English; the hint avoids "Tết" because `no-literals.test.ts:54` forbids diacritics in copy files (deviation accepted; the season name keeps diacritics in `src/lib/season.ts`, as the spec requires). R4: all files are in the plan's file list; `theme-christmas-dark.png` is one extra screenshot beyond the planned three, harmless. Dev page `/dev/theme` returns `notFound()` outside development (decision 5).

### Blockers from review agents
None.

### Nits (do not block)
- impl-log lists the widened `:where(html[...])` regexes under *Files touched*, not *Deviation from plan*; the widening (`(?:\[[^\]]+\])?`) is sound and still pins the shape.
- `theme.ts` doc comment writes "Tet" without diacritics (forced by the same no-literals test); fine.

### Ming verification after merge
- Theme preview screenshots (light and dark, Tết next to Christmas): the Tết red reads visibly warmer than the Christmas crimson and the gold reads as apricot gold (OQ-330); check on the PR before merge, then a glance at a real org with Tết on in light and dark.

### Follow-ups (out of scope)
- SIM-256 adds `SNOW_LOOKS.tet` and flips the tet snow tests (`snow.test.ts`, `snow-gate.test.ts`).
- SIM-257 adds the Tết cursor block inside `@layer base` / `@layer utilities` in `tet.css` and must relax the "no other season file sets a cursor" test for tet's own scoped block.
