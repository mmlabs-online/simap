## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/lib/pet-battle/settings.ts` (new) | Types, defaults, ranges, row mapper and view shared by UI and server |
| `src/lib/validate/pet-battle-settings.ts` + `.test.ts` (new) | AC 1 |
| `src/server/pet-battle/settings.ts` + `settings.db.test.ts` (new) | AC 2-4: read, arena list, save with advisory lock and audit |
| `src/app/api/pet-battles/settings/route.ts` + `route.test.ts` (new) | AC 1-4: GET (any member), PUT (Admin) |
| `src/lib/validate/layout.ts`, `src/lib/api/error.ts` | AC 5: `arena_limit` rule and code |
| `src/lib/layout-editor/save-errors.ts`, `src/lib/layout-ai/compile-gate.ts` | `arena_limit` is `invalid` in the editor and `limit` in the AI gate |
| `src/ui/copy/api.ts`, `src/ui/copy/roomlayout.ts`, `src/ui/copy/pet-battle.ts` (new) | Messages and section copy (D36) |
| `src/ui/gaming/pet-battle-state.ts`, `pet-battle-api.ts`, `PetBattleSection.tsx`, `PetBattleSettings.tsx` (new, with tests) | AC 1, 3, 4, 6 |
| `src/ui/gaming/GamingSettingsView.tsx`, `GamingSettingsPage.tsx` + `.test.tsx` | One page frame with two sibling sections; Pet battles in development only until SIM-267 |
| `src/app/dev/gaming/GamingDemo.tsx`, `page.tsx`, `src/app/dev/arena-limit/page.tsx` (new) | Screenshots |
| `layout.test.ts`, `layout.db.test.ts`, layout `route.test.ts`, `place-tool.test.ts`, `save-errors.test.ts`, `compile.test.ts` | AC 5 cases |
| `work/tickets/SIM-263/screenshots/*.png` | UI PR rule |

### Tests added / changed
- `pet-battle-settings.test.ts` › ranges, cap against stake, field order, body errors
- `pet-battles/settings/route.test.ts` › withAuth, User GET 200, Manager and User PUT 403, 401, 400, 422, 409, success, 503
- `settings.db.test.ts` › defaults; audit old/new and no-change; points off; two first saves in parallel; arenas; org scope
- `pet-battle-state.test.ts`, `pet-battle-api.test.ts`, `PetBattleSection.test.tsx`
- `GamingSettingsPage.test.tsx` › development only; no request below Admin
- `layout.test.ts`, `layout.db.test.ts`, layout `route.test.ts`, `place-tool.test.ts`, `save-errors.test.ts`, `compile.test.ts` › `arena_limit`
- The "generator never places one" brief case already exists from SIM-260 (`brief.test.ts`); `compile.test.ts` adds the compile side.

### Checks (actual output summary)
Run after the last code change.
- typecheck: exit 0; check:layers: `2629 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 1037 passed | 1 skipped (1038)`, `Tests 11219 passed | 7 skipped (11226)`
- build: exit 0, `Compiled successfully`, lists `/api/pet-battles/settings`
- test:db (local Postgres 16): `Test Files 98 passed (98)`, `Tests 1687 passed (1687)`

### Manual check
No Identity sign-in is available here, so the signed-in run of the ticket test plan (place arenas in two rooms, change the
settings, check the audit page) was not done. The DB tests and the dev pages stand in for it.
- `next dev` + Playwright, 1280 and 390 px at 2x: `on`, `points-off`, `no-arena`, `closed`, `cap-error`, `arena-limit`.
  Each screenshot was looked at. `scrollWidth` equals the viewport width on every page.
- Keyboard on `/dev/gaming`: Tab goes switch, Highest stake, Daily stake cap, Save; Enter in a field submits.
- The layout editor itself was not opened; `/dev/arena-limit` shows its two refusal messages.

### Out-of-plan files
None. (`closed-*.png` are two screenshots beyond the plan's list.)

### Follow-ups (noticed, not done)
- SIM-267 must remove the development-only condition in `GamingSettingsPage.tsx` and merge after SIM-265 and SIM-266; its
  ticket should say so.
- The Pet battles card repeats "Pet battles" as the card title and the switch group legend, as the SiLoteri card does.
- `lottery/admin-settings.db.test.ts` orders audit rows by `id`, which is a random uuid; with two or more rows the order
  is not guaranteed.

### Scope self-check
- Could the diff be smaller? No: each file is in the plan.
- Diff size: tracked files +214 / -26; new files under `src/` +1393 lines (tests included).

## Attempt 2 — 2026-12-23

Fixes review Issue 1 (= security-review finding 1): the settings GET showed disabled rooms to Users (ROO-03, D96).

### Files touched
| File | Required because |
|---|---|
| `src/server/pet-battle/settings.ts` | `listArenas` and `readPetBattleView` take the tier; the query applies `visibleRoomSql` |
| `src/app/api/pet-battles/settings/route.ts` | GET and PUT pass `ctx.tier` |
| `settings.db.test.ts`, `route.test.ts` | Cover the fix |

### Tests added / changed
- `settings.db.test.ts` › arenas: a User gets only C401; Manager and Admin get C210 (flagged) and C401
- `route.test.ts`: the tier is passed on by GET (`user`) and PUT (`admin`)

### Checks (actual output summary)
Run after the last code change.
- typecheck: exit 0; check:layers: `2629 files, no violations`
- format:check: exit 0
- test: `Test Files 1037 passed | 1 skipped (1038)`, `Tests 11219 passed | 7 skipped (11226)`
- build: exit 0, `Compiled successfully`
- test:db: `Test Files 98 passed (98)`, `Tests 1687 passed (1687)`

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None new.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: +24 / -14 lines
