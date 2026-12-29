Status: READY

# Plan — SIM-292: Tug-of-war settings and placing several machines (GAM-18)

Pattern: SIM-282 (commit ea60b38e). Read its files, not its plan. No migration (`tug_settings` is from SIM-290).

## Scope summary
`docs/spec-v1.md`:
- GAM-18 *Fixture* (4307-4310): "a room may have **several**, by default at most 10 (422 `tug_machine_limit`), in any number of rooms, lobby or not (OQ-385). The LAY-08 AI generator never places it." Same in LAY-07 (893-896).
- GAM-18 *Settings* (4312-4314): "Configurations → Gaming gets a section **Tug-of-war**: an on/off switch only (default **off**, no row = off). The fee and the five rewards are shown, not edited (OQ-387). Only an Admin changes the switch, any member may read it, and every change writes one audit row (SYS-03)."
- GAM-18 (4315-4316): "The section names the rooms with machines and how many, or says that none is placed and nobody can play. While points are off the switch is disabled with "Turn cookies on first", as GAM-01."
- GAM-18 *During an event* (4317): "while the event ranking is on (PTS-02, D241) no new play starts (409 `event_running`), and the section and the machine say so." (Only the section is in this ticket.)
- GAM-18 (4321): "Keyboard-operable, screen-reader labelled, works at 390 px."
- D258 (1): "until SIM-296 the server refuses to switch the game on". (4): until SIM-291 and SIM-292 Admins "may place more than 10 in a room".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Up to 10 machines per room; the 11th gives 422 `tug_machine_limit` in editor and server | `layout.test.ts`, `place-tool.test.ts`, layout `route.test.ts`, `layout.db.test.ts` |
| 2 | Only an Admin changes it, any member reads it, one audit row per change with old and new | `tug/settings.db.test.ts` › save and audit, org scope; `tug/settings/route.test.ts` › User GET 200, Manager and User PUT 403 |
| 3 | Names rooms with machine counts, or says none is placed | `TugSection.test.tsx`; `settings.db.test.ts` › machines |
| 4 | Points off: disabled with "Turn cookies on first"; event ranking on: says nobody can play | `TugSection.test.tsx`; `/dev/gaming?points=off`, `?event=on` |
| 5 | Fee and five rewards shown, not editable, taken from `src/lib/tug/rules.ts` | `TugSection.test.tsx` builds its expectations from `TUG_FEE` and `TUG_OPPONENTS`; the card has no input but the switch |
| 6 | Hidden until SIM-296; keyboard; 390 px | `GamingSettingsPage.test.tsx` › no Tug-of-war section; `TugSection.test.tsx` › labels; Tab, Space, Enter on `/dev/gaming`; 390 px screenshots with `scrollWidth` equal to the viewport |
| 7 | Switching on is refused (409 `not_allowed`) while `TUG_AVAILABLE` is false; off always works | `settings.db.test.ts` › not available (default flag); `route.test.ts` › 409, no flag passed |

## Ming verification after merge
- In a room's layout, ten tug-of-war machines can be placed; the eleventh is refused with "A room can have at most 10 tug-of-war machines."
- Configurations → Gaming shows no Tug-of-war section yet (expected until SIM-296).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tug/settings.ts` | Create: `TUG_AVAILABLE`, `TUG_MACHINES_PER_ROOM = 10`, `TugRoom`, `TugSettingsView` | Shared by rules, UI, server (R1) | No |
| `src/lib/validate/layout.ts` | `"tug_machine_limit"` in `LayoutRuleCode` (49); count check after line 181 | AC 1 | No |
| `src/lib/api/error.ts` | `tug_machine_limit` after `xidach_table_limit` (35) | New code | No |
| `src/lib/layout-editor/save-errors.ts` | Add to `INVALID` after line 19 | No type check catches it; else "Try again" | No |
| `src/lib/layout-ai/compile-gate.ts` | `tug_machine_limit: "limit"` in `RULE_CODE` (after 72) | No type check catches it (`Record<string, …>`) | No |
| `src/ui/copy/api.ts` (38), `src/ui/copy/roomlayout.ts` (123) | "A room can have at most 10 tug-of-war machines." | AC 1 | No |
| `src/ui/copy/tug.ts` | Create: `tugSettingsCopy`, `tugOpponentNames` | D36, GAM-21 (4386) | No |
| `src/server/tug/settings.ts` | Create: read, `listTugRooms`, view, save | AC 2, 3, 7; SIM-293 reuses the read | No |
| `src/server/tug/settings.db.test.ts` | Create | AC 2, 3, 7 | No |
| `src/app/api/tug/settings/route.ts` + `route.test.ts` | Create GET, PUT | AC 2, 7 | No |
| `src/ui/gaming/xidach-state.ts` | Type parameter only, see step 5 | Reuse instead of copy | No |
| `src/ui/gaming/xidach-api.ts` | Extract `createSwitchApi`, see step 5 | Reuse instead of copy | No |
| `src/ui/gaming/tug-api.ts` + `.test.ts` | Create: `readView` + one call of `createSwitchApi` | AC 2 | No |
| `src/ui/gaming/TugSection.tsx` + `.test.tsx` | Create: pure card | AC 3-6 | No |
| `src/ui/gaming/TugSettings.tsx` | Create: container (copy of `XidachSettings.tsx`) | Own load | No |
| `src/ui/gaming/GamingSettingsPage.tsx` + `.test.tsx` | `{TUG_AVAILABLE && <TugSettings />}` after line 47; test | AC 6 | No |
| `src/app/dev/gaming/GamingDemo.tsx`, `page.tsx` | Add the card; `machines` parameter (`event`, `points` shared) | Screenshots | No |
| `src/app/dev/arena-limit/page.tsx` | Third pair of messages | Screenshot of the refusal | No |
| `src/lib/validate/layout.test.ts`, `src/lib/layout-editor/{place-tool,save-errors}.test.ts`, `src/lib/layout-ai/compile.test.ts`, `src/lib/sprites/resolve-layout.test.ts`, `src/app/api/rooms/[id]/layout/route.test.ts`, `src/server/layout/layout.db.test.ts` | Limit cases beside the table ones | AC 1 | No |
| `work/tickets/SIM-292/screenshots/*.png` | Create | UI PR rule | No |

**No file matches a High path** in `.github/risk-tiers.yml`: nothing under `db/`, no `*.sql`, `auth*`, `config.*`, `src/server/http/**` or `identity/**`. The PR tier is the default, Medium. `src/server/` triggers the security review.

**Not touched:** `db/**`, `brief.ts` and `library.ts` (the machine is already excluded from the AI and listed), `XidachSection.tsx`, `XidachSettings.tsx`, `no-literals.test.ts` (no diacritics).

## Data model / migration
None. Uses `tug_settings` (`db/migrations/20261229110000_tug.sql:28`): `org_id`, `enabled`, `updated_by`, `updated_at`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/tug/settings` | — | 200 `{ enabled, pointsOn, eventRunning, rooms: [{ roomCode, roomName, roomDisabled, machines }] }`, `no-store`. No row = off | 503 `unavailable` | `{ tier: "user" }` |
| PUT | `/api/tug/settings` | Exactly `{ "enabled": boolean }` | 200, same view | 400 `invalid_request`; 409 `not_allowed`, `points_off`; 503 | `{ tier: "admin" }` |
| PUT | `/api/rooms/[id]/layout` | unchanged | unchanged | new 422 `tug_machine_limit` | unchanged |

PUT refusals are inside the transaction and only for off → on: `not_allowed` first, then `points_off`. The event ranking does not block the switch. The fee and rewards are not in the response.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `validate/layout.test.ts` | 10 machines ok, 11 give `tug_machine_limit` (rules and save); machines do not use up the kiosk, arena, table or jukebox limit |
| `place-tool.test.ts` | 10th placed, 11th refused; allowed after deleting one; a draft built with 12 can delete (to 11, then 10) while place and move are refused |
| `resolve-layout.test.ts` | A stored room with 11 machines reads all 11 (the limit never drops one on read) |
| layout `route.test.ts`, `layout.db.test.ts` | 11 give 422, version, fixtures and audit unchanged; 10 in each of two rooms save; a room with 11 inserted by SQL saves with one removed |
| `save-errors.test.ts`; `compile.test.ts` | `invalid`; `limit` |
| `tug/settings/route.test.ts` (copy of the xì dách one, no settle mock) | `withAuth` on every export; User GET 200; Manager and User PUT 403 before any service call; 401; 400 (not JSON, non-boolean, missing, extra key such as `available`); 409 for both codes; 503; tier passed; save called with `(pool, scope, sub, enabled)` and no fifth argument |
| `tug/settings.db.test.ts` (copy of the xì dách one) | defaults; not available (default flag, points on and off; a seeded on row can be turned off with one audit row); save and audit (`true`); points off; parallel saves; event; org scope |
| › machines | Count per room (3 and 1), ordered by code; disabled room flagged for Admin and Manager, hidden from User; a room with only a xì dách table is absent; another org's machines not counted |
| `tug-api.test.ts` | Reads the view; rejects a malformed room (missing or non-number `machines`); PUT goes to `/api/tug/settings` with `{ enabled }`. Shared error paths stay covered by `xidach-api.test.ts` |
| `TugSection.test.tsx` | Heading names the form; switch label and hint; fee and five name/reward pairs; points off = unchecked, disabled, linked hint; rooms: one machine, several, two rooms, disabled, only disabled, none; event note only while on; saving, saved, error |
| `GamingSettingsPage.test.tsx` | Admin sees no Tug-of-war section (development, production, test) |

The existing `xidach-state.test.ts` and `xidach-api.test.ts` must pass unchanged.

## Approach
1. **Lib.** `src/lib/tug/settings.ts`; `TUG_AVAILABLE: boolean = false` with a comment that SIM-296 sets it.
2. **Limit.** In `checkGridSpritesRotations`: more than `TUG_MACHINES_PER_ROOM` fixtures with `TUG_MACHINE_KEY` → `fail("tug_machine_limit")`. This one line covers the route, the save under the room lock and the editor. Do not use `> 1`. Then the other code lists and copy.
3. **Server**, copy of `src/server/xidach/settings.ts`, every query through `orgQuery` (R6): lock `simap.tug_settings:<org>`; audit `tug.settings_update`, entity `tug_settings`, `entityId: null`, same `meta`. `listTugRooms`: `select r.code, r.name, …disabled, count(*)::int as machines … where f.sprite_key = $2 and visibleRoomSql(…) group by r.id order by r.code` (replaces `distinct`). Doc comment on `available`: tests only, routes never pass it.
4. **Route**, copy of the xì dách one without `settleXidachQuietly`. For the body import `validateXidachSettingsPut` as `validateSwitchPut` (same shape; no new validator). 401/403 only from `withAuth` (R7).
5. **Share state and API client, without behaviour change:**
   - `xidach-state.ts`: `SwitchForm<V extends { enabled: boolean; pointsOn: boolean }>`, keep `export type XidachForm = SwitchForm<XidachSettingsView>`, make the six functions generic. `settleSave` takes `SwitchResult<V>`.
   - `xidach-api.ts`: `export type SwitchResult<V>` and `export function createSwitchApi<V>(fetcher, path, readView)` holding the current body; `XidachResult` and `createXidachApi` keep their names and signatures.
   - Copy the container (no tests, moving it would rewrite xì dách) and the card (content differs).
6. **Card**, after `XidachSection.tsx`: heading, lead, fee and rewards (a `<dl>` from `TUG_OPPONENTS`, amounts through `cookies()` in `copy/cookies.ts`), rooms block, event note (id added to the switch's `describedBy`), form.
7. **Copy.** Title "Tug-of-war"; lead "An arcade machine for one member. Tap to pull the rope, hold to brace. Each opponent pays once a week per member."; switch "Turn tug-of-war on"; hint "Turning this off stops new plays. A play that is already running finishes and pays."; fee "One play costs 50 cookies" (from `TUG_FEE`); headings "Rewards", "Machines"; names Sleepy cat, Buffalo, Monkey, Elephant, Dragon; room "C302 (3 machines)" / "C401 (1 machine)"; "In …"; "Closed, room disabled: …"; "No tug-of-war machine is placed. Nobody can play until you place one in a room's layout."; "Every room with a machine is disabled, so nobody can play."; event "The event ranking is on. Nobody can play until it is turned off."; loading and saved lines. Retry, save, pointsOff, roomsLink from `gamingCopy`.
8. **Screenshots** (`next dev`, Playwright, 1280 and 390 px): the card (`on`, `points-off`, `no-machine`, `closed`, `event`); `machine-limit` from `/dev/arena-limit`; a room with several machines from the existing `/dev/tug-art` map. Link with `?raw=true`. The PR body says they come from dev pages and that production shows no section until SIM-296.
9. Run the Checks, `pnpm test:db`, and `pnpm check:dev-bundle` after the build.

## Rooms that already hold more than 10 machines
No migration and nothing is removed.
- The map and editor read all machines (`resolve-layout.ts:94-99` checks one item at a time).
- In the editor, delete and undo work (`draft.ts:269` does not run the rules). Every other edit, of any item, and Save are refused until 10 or fewer remain. A machine refusal shows the new message; the save bar shows the generic "Check the limits…" text.
- Resizing in the editor shows the "outside the smaller room" notice, and the AI size step (`src/server/layout/resize.ts:73-86`) answers 409 `layout_out_of_bounds`. Both name the wrong cause; arena and xì dách behave the same. Accepted.
- An AI draft never includes machines, so applying one removes them, as today.

No room or layout duplicate/copy feature exists (no such route in `src/app/api`); the only writer of `layout_fixtures` is `src/server/layout/save.ts:228`.

## Specialist input used
None (no consult files; the SIM-282 decisions are reused).

## Assumptions
- Saving the same value, or "off" with no row, writes no audit row (as xì dách).
- "Sleepy cat" is the spec's name (GAM-19). SIM-296 decides the history wording.
- Admins see nothing until SIM-296 (ticket: the section stays hidden), so a stored "on" after a rollback from SIM-296 can be turned off only through the API or by turning cookies off. Accepted, as SIM-282.
- **For SIM-293:** check points and the event ranking inside the start transaction, and require `TUG_AVAILABLE` or record that the rollback case is accepted (SIM-282 security review, notes 1 and 2).
- **For SIM-296:** set `TUG_AVAILABLE` to true, pass `false` explicitly in the "not available" DB test, and expect the section in `GamingSettingsPage.test.tsx`.
- **Hotspots:** SIM-293 to SIM-296 depend on this ticket, so none runs beside it.

## Blocking questions
None.

## Split proposal
Not split. The estimate is about 450 production and 500 test lines, above the 400-line guide, but it mostly mirrors SIM-282 with no migration and no High path. If needed: (a) steps 1-4 (limit, server, route), which is what SIM-293 needs; (b) steps 5-8 (UI).
