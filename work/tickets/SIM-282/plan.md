Status: READY

# Plan — SIM-282: Xì dách settings and table placement (GAM-13)

> **For the orchestrator:** start only after SIM-280 and SIM-281 are on `main` (table `xidach_settings`,
> `XIDACH_TABLE_KEY`, final table art). `src/lib/xidach/` does not have to exist.

## Decision: what an Admin sees until SIM-288
**Nothing. The Xì dách section is not shown at all**, and the page makes no xì dách request.
- One constant, `XIDACH_AVAILABLE = false` in `src/lib/xidach/settings.ts`, drives both sides: the UI does not mount the
  section, and the server refuses switching on (409 `not_allowed`). Switching off always works.
- Why not a disabled switch or "coming soon": it announces a game nobody can play and needs copy the spec does not have.
- An Admin can already place the table in the layout editor (since SIM-280); this ticket only limits it to one per room.
- **Rollback:** an image from before SIM-288 also hides the section when the game is already on. An Admin can then still
  turn it off through the API, or turn cookies off. Accepted; showing the section whenever the stored value is on would add
  a load and a hidden error state to every Gaming visit for this one case.

## Scope summary
`docs/spec-v1.md`:
- GAM-13 *Settings* (4115): "Configurations → Gaming gets a section **Xì dách**: an on/off switch only (default **off**, no row = off). There is no bet limit to set (decision 4). Only an Admin changes the switch, any member may read it, and every change writes one audit row (SYS-03)."
- GAM-13 *During an event* (4118): "while the event ranking is on (PTS-02, D241) no new round opens (409 `event_running`), and the section says so." (Only the last part is in this ticket.)
- GAM-13 (4120): "The section names the rooms with a table, or says that none is placed and nobody can play. While points are off the switch is disabled with "Turn cookies on first", as GAM-01."
- GAM-13 (4125): "Keyboard-operable, screen-reader labelled, works at 390 px."
- LAY-07 (888): "At most **one per room** (422 `xidach_table_limit`)."
- PTS-02 (3010): the **Event** switch: "any member may read it. While it is on no new xì dách round opens (GAM-13)."

Ticket: "The switch stays hidden until SIM-286, SIM-287 and SIM-288 are on `main`". D254, D255 (OQ-358, OQ-364, OQ-371).

**Not in this ticket:** opening rounds and the overdue resolver (SIM-283), the event hold refusal (SIM-284), Cookie rules (SIM-288).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Off by default; only an Admin changes it; each change writes one audit row; any member reads it (R6) | `settings.db.test.ts` › defaults, audit, org scope; `route.test.ts` › User GET 200, Manager and User PUT 403 |
| 2 | Second table in a room: 422 `xidach_table_limit`; rooms may each have one | `layout.test.ts`, layout `route.test.ts`, `layout.db.test.ts`, `place-tool.test.ts` |
| 3 | Names the rooms with a table or says none is placed; disabled while points are off; says so while the event ranking is on | `XidachSection.test.tsx`; `settings.db.test.ts` › tables, event; `/dev/gaming` with `tables=none`, `points=off`, `event=on` |
| 4 | Hidden until SIM-288; no Admin turns on an unfinished game | `GamingSettingsPage.test.tsx` › no Xì dách section; `settings.db.test.ts` › default flag refuses; `route.test.ts` › 409, no flag passed |
| 5 | Keyboard, screen reader, 390 px | `XidachSection.test.tsx` › labels; Tab through the card on `/dev/gaming` (link if any, switch, Save; Space toggles, Enter on Save submits); 390 px screenshots with `scrollWidth` equal to the viewport |

## Ming verification after merge
- In a room's layout, placing a second xì dách table is refused with "A room can have only one xì dách table."
- Configurations → Gaming shows no Xì dách section yet (expected until SIM-288).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/settings.ts` | Create: `XIDACH_AVAILABLE`, `XidachTable`, `XidachSettingsView` | Shared by UI and server (R1) | No |
| `src/lib/validate/xidach-settings.ts` + `.test.ts` | Create | AC 1 | No |
| `src/server/xidach/settings.ts` | Create: read, `listXidachTables`, view, save | AC 1, 3, 4; SIM-283 reuses the read | No |
| `src/server/xidach/settings.db.test.ts` | Create | AC 1, 3, 4 | No |
| `src/app/api/xidach/settings/route.ts` + `route.test.ts` | Create GET, PUT | AC 1, 4 | No |
| `src/lib/api/error.ts` | `xidach_table_limit` after `arena_limit` (34) | New code | No |
| `src/lib/validate/layout.ts` | `LayoutRuleCode` (47); count check after 177 | AC 2 | No |
| `src/lib/layout-editor/save-errors.ts` | Add to `INVALID` after `arena_limit` (18) | Else the banner offers "Try again"; no type check catches it | No |
| `src/lib/layout-ai/compile-gate.ts` | `xidach_table_limit: "limit"` in `RULE_CODE` (71) | Else undefined; no type check catches it | No |
| `src/ui/copy/api.ts` (37), `src/ui/copy/roomlayout.ts` (122) | Message | AC 2 | No |
| `src/ui/copy/xidach.ts` | Create: `xidachSettingsCopy` | D36, spec 4200 | No |
| `src/ui/gaming/xidach-state.ts` + `.test.ts` | Create: form steps | AC 3 | No |
| `src/ui/gaming/xidach-api.ts` + `.test.ts` | Create | AC 1 | No |
| `src/ui/gaming/XidachSection.tsx` + `.test.tsx` | Create: pure card | AC 3, 5 | No |
| `src/ui/gaming/XidachSettings.tsx` | Create: container (load, form, save) | Own load, so other sections' errors do not affect it | No |
| `src/ui/gaming/GamingSettingsPage.tsx` + `.test.tsx` | `{XIDACH_AVAILABLE && <XidachSettings />}` after line 44; test | AC 4 | No |
| `src/app/dev/gaming/GamingDemo.tsx`, `page.tsx` | Add the section; `tables`, `event` parameters | Screenshots | No |
| `src/app/dev/arena-limit/page.tsx` | Second pair of messages with `xidach_table_limit` | Screenshot of the refusal | No |
| `src/lib/validate/layout.test.ts`, `src/lib/layout-editor/{place-tool,save-errors}.test.ts`, `src/lib/layout-ai/compile.test.ts`, `src/app/api/rooms/[id]/layout/route.test.ts`, `src/server/layout/layout.db.test.ts` | Table cases beside the arena ones | AC 2 | No |
| `work/tickets/SIM-282/screenshots/*.png` | Create | UI PR rule | No |

**Not touched:** `db/**`, `brief.ts` and `library.ts` (done in SIM-280), the lottery and pet battle sections, points code.

## Data model / migration
None. Uses `xidach_settings` from SIM-280: `org_id`, `enabled`, `updated_by`, `updated_at`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/xidach/settings` | — | 200 `{ enabled, pointsOn, eventRunning, tables: [{ roomCode, roomName, roomDisabled }] }`, `no-store`. No row = off | 503 `unavailable` | `{ tier: "user" }` |
| PUT | `/api/xidach/settings` | Exactly `{ "enabled": boolean }` | 200, same view | 400 `invalid_request` (not JSON, not an object, missing or extra key, not a boolean); 409 `not_allowed`, `points_off`; 503 | `{ tier: "admin" }` |
| PUT | `/api/rooms/[id]/layout` (existing) | unchanged | unchanged | new 422 `xidach_table_limit` | unchanged |

- PUT refusals inside the transaction, only for off → on: `not_allowed` (not available), then `points_off`.
- An event ranking does not block the switch; it only blocks rounds (SIM-283).
- `eventRunning` is the stored `eventRankingOn`, also while points are off.

```ts
// src/lib/xidach/settings.ts
/** False until every xì dách screen is on `main`: the server refuses turning the game on and the UI hides the
 *  section. SIM-288 sets it to true. */
export const XIDACH_AVAILABLE: boolean = false;

// src/server/xidach/settings.ts
export async function readXidachEnabled(db: Db, scope: OrgScope): Promise<boolean>;
export async function listXidachTables(db: Db, scope: OrgScope, tier: Tier): Promise<XidachTable[]>;
export async function readXidachSettingsView(db: Db, scope: OrgScope, tier: Tier): Promise<XidachSettingsView>;
export async function saveXidachSettings(
  pool: TxPool, scope: OrgScope, actorSub: string, enabled: boolean, available: boolean = XIDACH_AVAILABLE,
): Promise<{ ok: true } | { ok: false; code: "not_allowed" | "points_off" }>;
```

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `validate/xidach-settings.test.ts` | true and false ok; `"yes"`, 1, null, missing key, extra key, array, null body refused |
| `xidach/settings/route.test.ts` (copy of the pet battle one) | `withAuth` on every export; User GET 200; Manager and User PUT 403 before any service call; 401; 400; 409 for both codes; 503; GET and PUT pass the tier; PUT calls the save with `(pool, scope, sub, enabled)` and **no fifth argument** |
| `settings.db.test.ts` › defaults | No row: off, `pointsOn` false, `eventRunning` false, no tables |
| › not available (default flag) | Off → on gives `not_allowed` with points on and with points off, nothing written; a row seeded on can be turned off, with one audit row |
| › save and audit (flag `true`) | On then off: one audit row each with old and new; same value again and "off" with no row write nothing |
| › points off (flag `true`) | Off → on gives `points_off`, nothing written; on → off allowed |
| › two saves in parallel (flag `true`) | The second waits (`waitForLockWait`); both ask for on: one audit row |
| › tables | Ordered by code; a disabled room flagged for Admin and Manager, hidden from a User; a room with only an arena is absent; a room with two tables is listed once |
| › event | `event_ranking_on` stored on gives `eventRunning: true` |
| › org scope | Another org's row, tables and audit rows never appear and never change |
| `layout.test.ts` (beside 1010), layout `route.test.ts` (beside 235) | Two give `xidach_table_limit` in the rules and the save; table + arena + kiosk + jukebox ok; 422 and `saveRoomLayout` not called |
| `layout.db.test.ts` (beside 848) | 422, version, fixtures and audit unchanged; one table in each of two rooms saves; **a room that already holds two tables (inserted by SQL) saves with one removed** |
| `place-tool.test.ts` (beside 251) | Second placement refused; allowed after removing the first; a draft with two can delete one |
| `save-errors.test.ts`; `compile.test.ts` (beside 418) | `invalid`; `limit` |
| `xidach-state.test.ts` | `startSave` only when changed and idle; points off = shown off and disabled, nothing to save; failure keeps the draft; success takes the server view |
| `xidach-api.test.ts` | Reads the view, rejects a malformed one; error code; network failure; signed out; PUT body is `{ enabled }` only; unreadable 2xx re-reads |
| `XidachSection.test.tsx` | Heading names the form; switch label and hint; points off = unchecked, disabled, linked hint and link; tables: one, several, a disabled one, only disabled, none; event note only while on; saving, saved, error |
| `GamingSettingsPage.test.tsx` | Admin sees no Xì dách section (development, production, test); Manager and User make no request |

## Approach
1. Check on `main`: `XIDACH_TABLE_KEY` in `src/lib/sprites/xidach.ts` and the `xidach_settings` columns. If the merged names differ, use the merged ones.
2. **Table limit.** One line after the arena line in `checkGridSpritesRotations` covers the route, the save under the room lock and the editor. Then the other code lists and the copy: "A room can have only one xì dách table."
3. **Lib and validator** (pure, R1). The validator returns `{ ok: true, enabled } | { ok: false }`.
4. **Server**, after `src/server/pet-battle/settings.ts`, every query through `orgQuery` (R6):
   - `listXidachTables`: as `listArenas` (32-44) with `XIDACH_TABLE_KEY`, including `visibleRoomSql` so Users never see disabled rooms.
   - View: one `readPointsSettings` call gives `enabled` and `eventRankingOn`.
   - Save, in one `withTx`: advisory lock `simap.xidach_settings:<org>`; read the stored value; same value returns ok; turning on checks `available`, then points; upsert; `writeAudit` with action `xidach.settings_update`, entity `xidach_settings`, `entityId: null`, `meta: { changed: { enabled: { old, new } } }`.
5. **Route**, after the pet battle one without the settle calls. 401 and 403 come only from `withAuth` (R7). It never passes `available`.
6. **UI**, after the four pet battle files, without number fields:
   - `XidachSection`: `Card`, `h2`, lead, tables block (as `Arenas`), event note, then the form with `Switch`, a `role="status"` line and Save. Do not repeat the title as a `Group` legend.
   - The event note is a plain paragraph above the form, and its id is added to the switch's `describedBy` (it takes several ids). It shows whether the switch is on or off.
   - Points off: unchecked and disabled, described by the hint, link to `POINTS_PATH`.
7. **Copy** (`xidachSettingsCopy`; "xì dách" stays Vietnamese, D255):
   - Title "Xì dách"; lead "Vietnamese blackjack at a table on the map. The member who opens a round is the banker and sets the bet range. There is no maximum bet."
   - Switch "Turn xì dách on"; hint "Turning this off stops new rounds and bets. A round that already has a bet finishes and pays out."
   - Tables: "Tables"; "Table in C302" / "Tables in C302, C401"; "Closed, room disabled: C210"; "No xì dách table is placed. Nobody can play until you place one in a room's layout."; "Every room with a table is disabled, so nobody can play."
   - Event: "The event ranking is on. No new round can open until it is turned off."
   - "Loading Xì dách settings…", "Xì dách settings saved."; the rest from `gamingCopy` (retry, save, saving, pointsOff, roomsLink).
8. **Dev pages.** `GamingDemo` renders `XidachSection` directly with fixtures, so the constant does not affect it. Parameters: `points=off` (shared), `tables=none|closed`, `event=on`. `/dev/arena-limit` shows both pairs of messages.
9. **Screenshots** (`next dev`, no sign-in or database, Playwright, 1280 and 390 px at 2x, cropped to the Xì dách card):
   `on`, `points-off`, `no-table`, `closed`, `event`, and `table-limit` from `/dev/arena-limit`. The PR body says that
   these come from the dev page, that production shows no section until SIM-288, and that the editor itself was not opened.
10. Run the Checks from `loop.config.md`, `pnpm test:db`, and `pnpm check:dev-bundle` after the build.

**What SIM-288 changes:** `XIDACH_AVAILABLE` to `true`; the "not available" DB test passes `false` explicitly; the
`GamingSettingsPage` test expects the section. Its ticket lists area `ui` only, so its plan must include this.

## Specialist input used
`consult-api-platform-engineer.md`
- **Adopted:** endpoints, tiers, flat view, refusal order, advisory lock, audit shape, single constant with a parameter for tests, 409 `not_allowed`, tier-aware tables, the four limit sites, the two-tables room test.
- **Changed:** the UI does not show the section for `view.enabled` while the constant is false (see *Decision*).
- **Left for SIM-283:** the overdue resolver in these routes, also after a PUT that turns the game off.

`SIM-280/consult-software-architect.md`: refuse enabling on the server; `xidach_table_limit` belongs here.

## Assumptions
- "Each change writes one audit row": saving the same value writes none, as for pet battles.
- A room that got two tables between SIM-280 and this ticket still opens; its next save is refused until one is removed.
- The limit counts per saved layout. No index: a save replaces all fixtures of the locked room.
- A stored "on" with cookies off cannot be changed on the page (the switch is disabled, as GAM-01); the game is stopped then anyway, and the API still accepts "off".
- **Hotspots:** SIM-283 also edits `src/lib/api/error.ts` and `src/ui/copy/api.ts`, and adds files in `src/server/xidach/`; it depends on this ticket. SIM-280 edits `compile.test.ts` and creates `src/server/xidach/`; it merges first. SIM-285 and SIM-286 will add to `src/ui/copy/xidach.ts`.

## Blocking questions
None.

## Split proposal
None required. Estimate: about 450 production lines and 500 test lines, over the 400-line guide, but nearly all of it
mirrors SIM-263 (which was larger and one ticket), with no migration and no High path. If a smaller diff is wanted:
(a) steps 2 to 5 (table limit, server, route), which is all SIM-283 needs; (b) steps 6 to 9 (UI), needed before SIM-288.
