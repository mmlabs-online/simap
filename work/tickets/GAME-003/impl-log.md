## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `scripts/sprites/raster.mjs`, `raster.test.ts` | `flipX`, `clearRect` helpers + tests |
| `scripts/sprites/font.mjs`, `font.test.ts` (new) | 3x5 label font, tests |
| `scripts/sprites/template.mjs`, `template.test.ts` (new) | AC1 |
| `scripts/sprites/derive.mjs`, `derive.test.ts` (new) | AC2 |
| `assets/art/derive/.gitkeep` (new) | folder the derive CLI scans |
| `scripts/sprites/palette.mjs`, `palette.test.ts` (new) | AC3; also exports `INDEX` (derive imports it) |
| `scripts/sprites/contact-sheet.mjs`, `contact-sheet.test.ts` (new) | AC4 |
| `package.json` | four `sprites:*` scripts only |
| `.gitignore` | `.cache/` |
| `docs/art/style-guide.md` | §8b templates/derive/review |
| `CLAUDE.md` | Commands list |

### Tests added / changed
- raster (flipX, clearRect), font (2), template (7), derive (11 incl. pack integration, index parity), palette (3), contact-sheet (5 incl. CLI spawn).

### Checks (actual output summary)
- typecheck: 0 errors (after fixing two type issues)
- check:layers: 1335 files, no violations
- format:check: All matched files use the correct format.
- test: 524 files passed | 1 skipped; 5187 tests passed | 7 skipped (full run before the two type-only tweaks; `vitest run scripts/sprites` rerun: 60 passed)
- build: not run (no src/ change)
- DB checks (test:db, schema:check): skipped, no DATABASE_URL.
- Local CLIs: template -> 9 kinds, second run same sha256 for body.png; palette on Shadow.png prints `#0000004e  64`; derive with empty folder "0 file(s)"; contact wrote `.cache/sprites/contact.png` (1122x2320, viewed, 3 looks x 4 dirs x 8 poses). `public/sprites/*` untouched; `pnpm sprites:pack` not run.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `derive --check` + CI wiring when GAME-005 commits the first derived sheet (A3).
- `strict` map reports all unmapped colours of a cell in one error message.

### Scope self-check
- Could the diff be smaller? No (about half is tests).
- Diff size: ~+1500 / -2 lines incl. tests (larger than the 650-750 estimate; mostly test fixtures and oxfmt-wrapped code).
