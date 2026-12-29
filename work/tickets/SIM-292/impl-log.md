# Implementation log — SIM-292

## Attempt 1 — 2026-12-29

The whole ticket (not the split proposal). No migration.

### Files touched
| File | Required because |
|---|---|
| `src/lib/tug/settings.ts` | New: `TUG_AVAILABLE` (false), `TUG_MACHINES_PER_ROOM`, view types |
| `src/lib/validate/layout.ts` | `tug_machine_limit` code and count check (AC 1) |
| `src/lib/api/error.ts`, `src/lib/layout-editor/save-errors.ts`, `src/lib/layout-ai/compile-gate.ts` | The new code in the three code lists |
| `src/ui/copy/api.ts`, `src/ui/copy/roomlayout.ts` | Refusal message |
| `src/ui/copy/tug.ts` | New section copy and opponent names (D36) |
| `src/server/tug/settings.ts` | Read, room list with counts, audited save (AC 2, 3, 7) |
| `src/app/api/tug/settings/route.ts` | GET (any member), PUT (Admin) |
| `src/ui/gaming/xidach-state.ts`, `xidach-api.ts` | Made generic for reuse; names, signatures and behaviour unchanged |
| `src/ui/gaming/tug-api.ts`, `TugSection.tsx`, `TugSettings.tsx` | Client call, pure card, container |
| `src/ui/gaming/GamingSettingsPage.tsx` | Section behind `TUG_AVAILABLE` (AC 6) |
| `src/app/dev/gaming/GamingDemo.tsx`, `page.tsx`, `src/app/dev/arena-limit/page.tsx` | Screenshots |
| `work/tickets/SIM-292/screenshots/*.png` | UI PR rule |

### Tests added / changed
- `validate/layout.test.ts` › tug-of-war machine limit: 10 ok, 11 refused; other limits not used up
- `layout-editor/place-tool.test.ts` › tug-of-war machine placement: 10th/11th; a draft with 12 deletes down to 10
- `layout-editor/save-errors.test.ts`, `layout-ai/compile.test.ts`: the new code
- `sprites/resolve-layout.test.ts`: a stored room with 11 reads all 11
- `rooms/[id]/layout/route.test.ts`, `server/layout/layout.db.test.ts`: 422 and nothing changed; 10 in each of two rooms
- `app/api/tug/settings/route.test.ts` (new)
- `server/tug/settings.db.test.ts` (new)
- `ui/gaming/tug-api.test.ts`, `TugSection.test.tsx` (new), `GamingSettingsPage.test.tsx`: no Tug-of-war section
- `xidach-state.test.ts` and `xidach-api.test.ts` pass unchanged

### Checks (actual output summary)
- format:check: `All matched files use the correct format.` (2990 files)
- typecheck: `✓ Types generated successfully`, `tsc --noEmit` exit 0
- check:layers: `check-layers: 2834 files, no violations`
- test: `Test Files 1108 passed | 1 skipped (1109)`, `Tests 12068 passed | 7 skipped (12075)`
- build: `✓ Compiled successfully in 16.4s`, `/api/tug/settings` listed, exit 0
- check:dev-bundle: `check-dev-bundle: no dev-token strings in .next/static`
- test:db (local throwaway on 127.0.0.1:5433): `Test Files 113 passed (113)`, `Tests 1969 passed (1969)`

### Screenshots and manual checks
- From dev pages under `next dev`, deviceScaleFactor 2, 1280 and 390 px: `on`, `points-off`, `no-machine`, `closed`,
  `event` (`/dev/gaming`), `machine-limit` (`/dev/arena-limit`), `machines-room` (`/dev/tug-art`, the free and the five
  busy machines). Production shows no section until SIM-296.
- `machines-room` is at 1280 only: the art page's canvas has a fixed 640 px width (that page's `scrollWidth` is 660 at
  390 px, unchanged by this ticket), so the 390 capture was byte-identical and was removed.
- `scrollWidth` equals the viewport on `/dev/gaming` and `/dev/arena-limit` at both widths.
- Keyboard on `/dev/gaming`, both widths: Tab reaches the tug-of-war switch, Space toggles it, Tab reaches Save
  (enabled), Enter does not reload the page. No console or page errors. The demo's save does nothing.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `/dev/tug-art` scrolls sideways at 390 px (dev-only page).
- For SIM-293 and SIM-296: see the plan's Assumptions.

### Scope self-check
- Could the diff be smaller? No. The container and card are copies, as the plan decided.
- Diff size: production +539 / -18, dev pages +41 / -5, tests +628 / -1 lines.
