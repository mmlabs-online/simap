# Implementation log — SIM-282

## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/settings.ts` (new) | Flag and view types shared by UI and server |
| `src/lib/validate/xidach-settings.ts` (new) | PUT body, AC 1 |
| `src/server/xidach/settings.ts` (new) | Read, tables, view, audited save |
| `src/app/api/xidach/settings/route.ts` (new) | GET (user), PUT (admin) |
| `src/lib/api/error.ts`, `src/lib/validate/layout.ts`, `src/lib/layout-editor/save-errors.ts`, `src/lib/layout-ai/compile-gate.ts` | `xidach_table_limit`, AC 2 |
| `src/ui/copy/api.ts`, `src/ui/copy/roomlayout.ts`, `src/ui/copy/xidach.ts` (new) | Copy |
| `src/ui/copy/no-literals.test.ts` | D255 exemption for the new strings, per file, whole quoted literals, with a stale check |
| `src/ui/gaming/{xidach-state,xidach-api}.ts`, `XidachSection.tsx`, `XidachSettings.tsx` (new), `GamingSettingsPage.tsx` | Section, hidden while `XIDACH_AVAILABLE` is false |
| `src/app/dev/gaming/{GamingDemo,page}.tsx`, `src/app/dev/arena-limit/page.tsx` | Screenshots |
| `work/tickets/SIM-282/screenshots/*.png` | UI PR rule |

### Tests added / changed
- `lib/validate/xidach-settings.test.ts`, `app/api/xidach/settings/route.test.ts`, `server/xidach/settings.db.test.ts`
- `ui/gaming/{xidach-state,xidach-api}.test.ts`, `XidachSection.test.tsx`, `GamingSettingsPage.test.tsx` (no section)
- Table cases: `layout.test.ts`, layout `route.test.ts`, `layout.db.test.ts`, `place-tool.test.ts`, `save-errors.test.ts`, `compile.test.ts`
- `ui/copy/no-literals.test.ts` (exemption still present in its files)

### Checks (actual output summary)
- format:check: all matched files use the correct format (2946 files)
- typecheck: exit 0
- check:layers: 2793 files, no violations
- test: 1097 files passed, 1 skipped; 11981 tests passed, 7 skipped
- build: exit 0; check:dev-bundle: no dev-token strings
- test:db (local throwaway Postgres): 108 files, 1863 tests passed

### Screenshots
`screenshots/{on,points-off,no-table,closed,event,table-limit}-{1280,390}.png`, from `/dev/gaming` and
`/dev/arena-limit` on `next dev` at 2x (the Next dev badge hidden). `scrollWidth` equals the viewport at both widths.
Keyboard on `/dev/gaming`: Space toggles the switch, Tab moves to Save. Enter on Save was not exercised (the dev page
saves nothing). Production shows no section until SIM-288; the layout editor itself was not opened.

### Out-of-plan files
`src/ui/copy/no-literals.test.ts`: the copy rule refuses diacritics in copy files (asked for in the task).

### Follow-ups (noticed, not done)
- SIM-288: set `XIDACH_AVAILABLE` to true, pass `false` explicitly in the "not available" DB test, and expect the
  section in `GamingSettingsPage.test.tsx`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: existing files +171 / -5 lines; new source and test files about 1,080 lines.
