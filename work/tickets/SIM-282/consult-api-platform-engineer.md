API consult for SIM-282 and SIM-283. Read-only; nothing was run or changed. This checkout has no `src/lib/xidach/` and no xì dách migration, so table, column and constraint names come from the plan and consults and are unverified. Re-check them after SIM-279 and SIM-280 merge. I took cards as `text[]` of `Card` strings, as you said; the SIM-280 consults had proposed `smallint[]`.

# SIM-282: settings and table placement

## Findings
- The precedent is `src/server/pet-battle/settings.ts` with `src/app/api/pet-battles/settings/route.ts`: GET at tier user, PUT at tier admin, advisory lock, `points_off` checked only when turning on, one audit row, no-op writes nothing.
- The ticket hides the switch only in the UI, so an Admin's PUT could still turn on a game that cannot deal.
- The one-per-room limit follows `arena_limit`: `src/lib/validate/layout.ts:177`, `src/lib/api/error.ts`, `src/lib/layout-ai/compile-gate.ts:71`, `src/lib/layout-editor/save-errors.ts:18`. The SIM-280 database consult suggested SIM-280 add it, so check before planning.

## Recommendations
**Endpoints** (`withAuth`, `no-store`)

| Route | Tier | Body | Success |
|---|---|---|---|
| `GET /api/xidach/settings` | user | none | 200 view |
| `PUT /api/xidach/settings` | admin | `{ "enabled": boolean }`, exact keys | 200 view |

View: `{ "enabled": false, "pointsOn": true, "eventRunning": false, "tables": [{ "roomCode", "roomName", "roomDisabled" }] }`
- `eventRunning` comes from `eventRankingOn` (AC3).
- `tables` is like `listArenas`: tier-aware `visibleRoomSql`, ordered by code. It covers "names the rooms" and "none placed".

**PUT refusal order** (R7): wrapper auth codes, 400 `invalid_request`, then inside the advisory lock `simap.xidach_settings:<org>`:
1. Enabling while the game is unfinished: 409 `not_allowed`.
2. Enabling while points are off: 409 `points_off`.
3. No change: 200, no audit row.
4. Upsert plus one audit row `xidach.settings_update` with `{changed:{enabled:{old,new}}}` (AC1).

Turning off is never refused. An event ranking does not block the switch; it only blocks opening and betting. Grant-account Admins may PUT.

**Server refusal until finished, and how SIM-288 lifts it**
- Add `export const XIDACH_AVAILABLE = false` in `src/lib/xidach/settings.ts`. No env var, no migration.
- The save function takes `available` with that constant as default, so SIM-282's DB tests can exercise enable and audit with `true`. The route passes nothing.
- The UI shows the switch when `XIDACH_AVAILABLE || view.enabled`. A rollback of SIM-288 then still lets an Admin turn the game off.
- SIM-288 flips the constant and updates the route test that expects 409. That is its only server change.
- Do not check the constant in open or bet. Later tickets' tests seed the settings row directly, and a row cannot be enabled in production through the API.

**Table limit** (AC2): 422 `xidach_table_limit` in `validate/layout.ts` next to `arena_limit`, plus the four sites above and their copy. Test that a room that already holds two tables (possible between SIM-280 and SIM-282) can be saved with one removed.

## Risks
- A second constant or UI-only check would let UI and server drift. Keep the single constant.
- `tables` must not show disabled rooms to Users.
- SIM-283 must add the overdue resolver to these settings routes, and run it after a PUT that turns the game off, so a bank returns at once.

## Open questions
1. The refusal code: I suggest reusing 409 `not_allowed` rather than a temporary new code.
2. SIM-288 lists area `ui` only. Its plan should include the constant flip and the route test.

