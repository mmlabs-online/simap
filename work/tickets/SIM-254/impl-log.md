
## Attempt 1

### Files touched
- `src/lib/season.ts`: `tet` entry (season entry, SHL-07).
- `src/lib/season.test.ts`, `src/lib/validate/season.test.ts`, `src/ui/theme/theme-state.test.ts`: tet registry, parse, effects, init script, PUT, draft tests.
- `src/styles/seasons/tet.css` (new), `src/app/globals.css`: palette and import (hex values exactly as planned; token test passes without changes).
- `src/styles/seasons/christmas.css`: cursor selectors scoped to `data-season="christmas"`; header comments; token blocks untouched.
- `scripts/seasons/christmas-cursor.test.ts`: pins scoped selectors (also widened two `:where(html[...])` regexes to allow two attributes); new "no other season file ..." test.
- `src/lib/snow.ts`, `src/lib/snow.test.ts`: `hasSnowLook` and rewritten/added tests.
- `src/ui/shell/snow-gate.ts`, `snow-gate.test.ts`: gate requires a snow look; observer also watches `data-season`.
- `src/ui/copy/theme.ts`, `src/ui/copy/theme.test.ts` (new): per-season effect copy + `effectCopy`.
- `src/ui/theme/ThemeSettingsView.tsx`, `ThemeSettingsView.test.tsx`: season-aware EffectSwitch; tet tests.
- `src/app/dev/theme/page.tsx`, `ThemeDemo.tsx` (new): dev demo for screenshots.
- `work/tickets/SIM-254/screenshots/theme-{tet,christmas}-{light,dark}.png`.

### Deviation from plan
- Tết cursor hint reads "a red and gold Lunar New Year one" (not "Tết one"): `no-literals.test.ts` forbids Vietnamese diacritics in `src/ui/copy` (D36/D226 exception only for ranking.ts). The season name keeps its diacritics (it lives in `src/lib/season.ts`).

### Checks
- `pnpm format:check`: all files formatted. `pnpm typecheck`: ok. `pnpm check:layers`: 2583 files, no violations.
- `pnpm test`: 1017 files passed, 10921 tests passed (7 skipped). `pnpm build`: ok.
- `pnpm schema:check` / `pnpm test:db`: not run (no DB here); no migration in diff.

### Scripted cursor check (dev demo, Chromium, fine pointer = true)
- tet: html cursor `auto`, `.cursor-pointer` computed `pointer`, no snow canvas.
- christmas: html cursor and `.cursor-pointer` both `image-set(url(.../seasons/christmas/cursor.png) ...)`; snow canvas present.

### Out-of-plan files
None.

### Follow-ups
- SIM-256 adds `SNOW_LOOKS.tet` and flips the tet snow tests; SIM-257 adds Tết cursor block inside `@layer` in tet.css.

### Scope self-check
Only plan files changed; no migration.
