Status: READY

> Precondition (sequencing, not a question for Ming): SIM-214 must be merged into `main` and `ticket/SIM-218` rebased
> onto it before IMPLEMENT starts. SIM-214 adds the `kiosk.lottery` catalog seed and backfill, the partial unique index
> `layout_fixtures_org_kiosk_lottery_key`, and the test exemptions that this ticket removes. Neither exists in this
> worktree yet (no `db/migrations/20261216110000_lottery_schema.sql`). If SIM-214 is not merged, the implementer stops
> and reports BLOCKED; the plan itself does not change.

# Plan — SIM-218: Layout: one SiLoteri kiosk per org (LAY-07)

## Scope summary
Sources: `docs/spec-v1.md` LAY-07 *SiLoteri kiosk* (765-772), GAM-04 *Fixture* (3226-3228), OQ-270 (4542-4548);
`work/decisions.md` D210 (8); ticket `work/tickets/SIM-218/ticket.md`; SIM-214 plan A6
(`/home/user/wt-SIM-214/work/tickets/SIM-214/plan.md:344-350`).

- LAY-07 (765-772): "`kiosk.lottery` is a new library key seeded as a fixture row per org (like `jukebox`, not an
  Admin-created kind): shown in palette, group "games", 1 × 1 footprint (art may overhang up to 32 px upward), blocking,
  not directional, not sittable, fixed size (not resizable, so the code-drawn LED stays legible). At most **one per
  org**, not per room: a layout save that would leave two placed kiosks anywhere in the org is refused (422
  `kiosk_limit`), checked in the save transaction and backed by a DB uniqueness rule (OQ-270). To move it to another
  room the Admin removes it from the first room first. The LAY-08 AI generator never places it."
- GAM-04 (3227-3228): "`kiosk.lottery`, one per org (LAY-07 *SiLoteri kiosk*, 422 `kiosk_limit`). Art drawn by Claude
  … a square placeholder until it exists."
- OQ-270 (4542-4547): "… backed by a DB partial unique index on placed kiosk fixtures per org, so two Admins saving two
  rooms at once cannot both win … The AI layout generator (LAY-08) never places one; hiding the item in the palette
  follows the usual LAY-07 rule (a placed kiosk keeps working)."
- D210 (8): "one kiosk per org, not per room: a new LAY-07 library item `kiosk.lottery` placed by an Admin in a room
  layout, a second anywhere in the org refused (422)".
- Ticket scope: "Validator rule and 422 `kiosk_limit` (per room in the validator, org-wide via the unique index mapped
  from 23505 in `save.ts`); compile-gate and save-error copy; AI layout generation never places a kiosk. Palette group
  "games" with placeholder art until SIM-220."
- SIM-214 A6: "SIM-218 adds the registry/palette entry (group `games`, `FIXTURE_GROUPS`, `library.test.ts` counts), the
  `kiosk_limit` validator and the 23505 → 422 mapping in `save.ts`, and **removes** the exemptions added here
  (`sql-sync.test.ts`, the `SEEDED_AHEAD`/`+1` counts in `map-items.db.test.ts`, `layout.db.test.ts:570`,
  `custom-items.db.test.ts:451`) and adds `kiosk.lottery` to the `later` set in `sql-sync.test.ts:98`."

Out of scope (ticket): real kiosk art and the LED (SIM-220). No migration (SIM-214 owns all lottery schema).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `kiosk.lottery` is a library item: fixture, group `games`, name `kiosk lottery`, 1×1, blocking, not directional, fixed size, not sittable; it is in `LIBRARY_ITEMS` (85 rows, 61 fixtures) and in `paletteEntries()` under group `games`. | `library.test.ts › kiosk.lottery is a fixed-size 1 x 1 non-directional blocking fixture in group games (SIM-218)`; updated counts; `palette.test.ts › the games group lists kiosk.lottery`; `sit-spots` unchanged (`SIT_RULES` keys still `chair.public`, `sofa`). |
| 2 | The committed atlas has a `kiosk.lottery` placeholder frame (32×48, anchor `[0,-16]`, palette colours, outlined); every earlier frame is byte-identical. | `placeholders.test.ts` new row; `committed-atlas.test.ts` green (counts + `SIM_218_KEYS`, "pack --keep-atlas … reproduces office.png and office.json byte for byte", all "pre-X frames unchanged" tests). |
| 3 | SIM-214 exemptions removed: the latest `map_items_seed` equals `LIBRARY_ITEMS` with no exemption; the SIM-214 backfill row equals the `kiosk.lottery` `LIBRARY_ITEMS` row; raw `map_items` counts equal `LIBRARY_ITEMS.length` again (no `SEEDED_AHEAD`, no `+1`/`-1`). | `sql-sync.test.ts` (no `kiosk.lottery` exemption left; `grep -rn "SEEDED_AHEAD\|seeded ahead" src` empty); `pnpm test:db` green for `map-items.db.test.ts`, `layout.db.test.ts`, `custom-items.db.test.ts`. |
| 4 | A layout with two kiosks in one room is refused 422 `kiosk_limit` by the validator (route, before `saveRoomLayout`), and the editor's place tool refuses a second kiosk in the room with the message "An organization can have only one SiLoteri kiosk." | `validate/layout.test.ts › kiosk limit (SIM-218)`; `route.test.ts › PUT with two kiosks gives 422 kiosk_limit, saveRoomLayout not called`; `place-tool.test.ts › kiosk placement (SIM-218)`. |
| 5 | Placing a kiosk in a second room while another room of the org has one is refused 422 `kiosk_limit` (23505 on `layout_fixtures_org_kiosk_lottery_key` mapped in `save.ts`); the transaction rolls back (room version, fixtures, seats and audit unchanged); any other DB error is rethrown unchanged. | `save.test.ts › kiosk_limit (SIM-218)` (fake client) and `layout.db.test.ts › one kiosk per org (db)`. |
| 6 | Two concurrent saves placing a kiosk in two rooms of one org: exactly one succeeds, the other gets 422 `kiosk_limit`. | `layout.db.test.ts › one kiosk per org (db) › a save waiting on another room's uncommitted kiosk gets 422 kiosk_limit after it commits` (held transaction + `waitForLockWait`). |
| 7 | Moving the kiosk within its room works; removing it from room A then placing it in room B works; another org places its own kiosk independently. | `layout.db.test.ts › one kiosk per org (db)` cases; `place-tool.test.ts` move case. |
| 8 | The editor shows a clear message for a refused save: `saveErrorKind("kiosk_limit") === "invalid"` and the banner text is `apiCopy.errors.kiosk_limit`. | `save-errors.test.ts › kiosk_limit is invalid`; typecheck (`apiCopy.errors` forces a text for every `API_ERROR_CODES` entry; `copy.refused[...]` forces one for every `LayoutRuleCode`). |
| 9 | LAY-08: the AI brief never offers `kiosk.lottery`, the plan schema never lists it, and a plan that names it compiles with no kiosk fixture. `kiosk_limit` maps to compile code `limit`. | `brief.test.ts › kiosk.lottery is never offered (SIM-218)`; `compile.test.ts › a plan naming kiosk.lottery places no kiosk (SIM-218)`; `compile-gate` mapping covered by a `ruleCode` assertion in `compile.test.ts`. |
| 10 | The constant `KIOSK_KEY` and the index name used in `save.ts` equal the SIM-214 migration text. | `sql-sync.test.ts › the kiosk unique index in the SIM-214 migration matches KIOSK_KEY and KIOSK_UNIQUE_INDEX`. |
| 11 | All checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`. | Run them; paste results in impl-log. |

## Ming verification after merge
- After deploy (SIM-214's migration must already be live): as an Admin open a room's layout editor. The palette shows a
  "games" group with `kiosk lottery` as a placeholder box; place it and save. Open a second room, place a kiosk and
  save: the banner reads the `kiosk_limit` message and the layout is not saved. Remove the kiosk from the first room,
  save, then place it in the second room and save: it works.
- On the Map items page the kiosk shows "fixed size" (size fields disabled).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/kiosk.ts` | **New.** `/** The library key of the SiLoteri kiosk (LAY-07, GAM-04, OQ-270: at most one per org). */ export const KIOSK_KEY = "kiosk.lottery";` (mirrors `src/lib/sprites/jukebox.ts`). | One key for validator, brief and tests. | No |
| `src/lib/sprites/keys.json` | Insert `"kiosk.lottery": { "group": "games", "dir": null, "layer": "furniture", "tiles": [1, 1], "blocks": true, "shadow": true }` between `"jukebox"` (3183-3190) and `"label.sign"` (3191). | AC 1 (registry → `LIBRARY_ITEMS`, palette, walk grid). | No |
| `src/lib/sprites/item-spec.ts` | Add `"games"` to `FIXTURE_GROUPS` (41-67) between `"door"` (49) and `"label"` (50). | AC 1 (`kindOf` → fixture; library and palette pick fixture groups from this list). | No |
| `src/lib/map-items/library.ts` | `FIXED_SIZE_FIXTURES` (18) becomes `["chair.public", KIOSK_KEY]` (import from `@/lib/sprites/kiosk`); update the doc comment ("… *Sittable items*, *SiLoteri kiosk*"). | AC 1 (fixed size; `src/server/map-items/edit.ts:177` refuses resizing it). | No |
| `src/lib/validate/layout.ts` | Import `KIOSK_KEY`; add `"kiosk_limit"` to `LayoutRuleCode` (36-44); in `checkGridSpritesRotations` after the jukebox rule (170-171): `if (layout.fixtures.filter((f) => f.sprite === KIOSK_KEY).length > 1) return fail("kiosk_limit");`. | AC 4 (per-room rule; also runs in the route parse, the editor place tool and the AI final gate). | No |
| `src/lib/api/error.ts` | Add `"kiosk_limit"` after `"jukebox_limit"` (31). | AC 4, 5. | No |
| `src/ui/copy/api.ts` | `kiosk_limit: "An organization can have only one SiLoteri kiosk. To move it, remove it from its current room first."` after `jukebox_limit` (33). | AC 8; typecheck. | No |
| `src/ui/copy/roomlayout.ts` | `refused.kiosk_limit: "An organization can have only one SiLoteri kiosk."` after `jukebox_limit` (120). | AC 4 (place-tool notice, `EditorViews.tsx:150`); typecheck. | No |
| `src/lib/layout-editor/save-errors.ts` | Add `"kiosk_limit"` to `INVALID` (4-15) after `"jukebox_limit"`. | AC 8 (banner shows no Retry for a rule refusal). | No |
| `src/lib/layout-ai/compile-gate.ts` | `RULE_CODE` (63-71): add `kiosk_limit: "limit"`. | AC 9 (`ruleCode` must never return `undefined`). | No |
| `src/lib/layout-ai/brief.ts` | Import `KIOSK_KEY`; in `itemRole` (25-34), inside the `spec.libraryKey !== null` branch, first line: `if (key === KIOSK_KEY) return null; // LAY-07: the AI generator never places the kiosk`. Update the function's doc comment ("… seat and chair kinds, the SiLoteri kiosk, no kind"). | AC 9 (not in brief → not in schema enum (`schema.ts:61-63`) → not in `visible` (`compile-gate.ts:153`)). | No |
| `src/server/layout/pg-error.ts` | **New.** `import "server-only"; export const KIOSK_UNIQUE_INDEX = "layout_fixtures_org_kiosk_lottery_key"; export function kioskConflict(err: unknown): boolean` → `code === "23505" && constraint === KIOSK_UNIQUE_INDEX` (pattern of `src/server/map-items/pg-error.ts`). | AC 5. | No |
| `src/server/layout/save.ts` | In `inTx` (37-47) catch: after the `Abort` branch, `if (kioskConflict(err)) return { ok: false, status: 422, code: "kiosk_limit" };`, then rethrow. Update the `saveRoomLayout` doc comment (49-54): "LAY-07 *SiLoteri kiosk*: a second placed kiosk in the org fails the fixture insert with 23505 on the partial unique index; the transaction is rolled back and the save answers 422 `kiosk_limit` (domain refusal, R7)." `SaveRefusal` needs no change (`LayoutRuleCode` now includes `kiosk_limit`). | AC 5, 6. | No (not `src/server/http/**` or `auth*`) |
| `scripts/sprites/placeholders.mjs` | Add `"games"` to `TALL` (11-24); add a `games` drawer to `DRAW` (after `music`, 286-296): a kiosk cabinet (body, a dark LED panel near the top with three digit slots, a coloured marquee strip, a ticket slot), using only colours already in the file. | AC 2 (`drawPlaceholder` throws for an unknown group, 613-614). | No |
| `scripts/sprites/placeholders.test.ts` | Add `["kiosk.lottery", 32, 48, [0, -16]]` to `frames` (17-26); rename the describe to "SIM-178 and SIM-218 drawers". | AC 2. | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerate with `pnpm sprites:pack --keep-atlas`: adds the one `kiosk.lottery` frame, every other frame unchanged. | `REQUIRED_FRAME_KEYS` now includes `kiosk.lottery`. | No |
| `scripts/sprites/committed-atlas.test.ts` | Add `// SIM-218 adds the SiLoteri kiosk placeholder frame (SIM-220 replaces the art).` `const SIM_218_KEYS = ["kiosk.lottery"];` after `SIM_167_KEYS` (43-52). Every whole-atlas length assertion adds `SIM_218_KEYS.length` (257-265, 289-296, 330-332, 360, 387); every "new keys must be …" filter also allows `SIM_218_KEYS` (297-306, 333-336, and any equivalent filter after 360/387). | AC 2. | No |
| `src/lib/map-items/library.test.ts` | 84→85 (27-29, 106); fixtures 60→61 (38); new case "kiosk.lottery is a fixed-size 1 x 1 non-directional blocking fixture in group games (SIM-218)" (full `toEqual` like 13-25, plus `REGISTRY["kiosk.lottery"]!.blocks === true`). The `keys.slice(-5)` assertion (31-37) is unaffected. | AC 1. | No |
| `src/lib/sprites/item-spec.test.ts` | 56-57: 84→85. | Count. | No |
| `src/lib/sprites/placement.golden.test.ts` + `__snapshots__/placement.golden.test.ts.snap` | 93-94: 84→85; regenerate with `-u`; the diff only adds `kiosk.lottery` lines. | Count / golden. | No |
| `src/lib/validate/layout.golden.test.ts` + `__snapshots__/layout.golden.test.ts.snap` | 141-142: 84→85; regenerate with `-u`; diff only adds `kiosk.lottery` lines (and `kiosk_limit` lines if the golden pairs every fixture twice). | Count / golden. | No |
| `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap` | Regenerate only if `pnpm test` shows a diff; the diff only adds `kiosk.lottery` lines. | Golden. | No |
| `src/lib/validate/layout.test.ts` | New `describe("kiosk limit (SIM-218)")` after "jukebox limit (SIM-156)" (837-849). | AC 4. | No |
| `src/lib/layout-editor/place-tool.test.ts` | New `describe("kiosk placement (SIM-218)")` after "jukebox placement (SIM-156)" (237+). | AC 4, 7. | No |
| `src/lib/layout-editor/palette.test.ts` | New `describe("kiosk in the palette (SIM-218)")` after 244-…, like the jukebox case. | AC 1. | No |
| `src/lib/layout-editor/save-errors.test.ts` | New case "kiosk_limit is invalid" after 44-47. | AC 8. | No |
| `src/lib/layout-ai/brief.test.ts` | New case in `describe("buildBrief")`. | AC 9. | No |
| `src/lib/layout-ai/compile.test.ts` | New `describe("kiosk (SIM-218)")`. | AC 9. | No |
| `src/app/api/rooms/[id]/layout/route.test.ts` | Two cases after the jukebox case (209-215). | AC 4, 5. | No |
| `src/server/layout/save.test.ts` | `fake()` (45-101) gains `insertError?: unknown` (thrown by the `insert into layout_fixtures` query); new `describe("kiosk_limit (SIM-218)")`. | AC 5. | No |
| `src/server/layout/layout.db.test.ts` | Remove SIM-214's exemption at 568-570 (back to `.toBe(LIBRARY_ITEMS.length)`, comment removed); new `describe("one kiosk per org (db)")` after "saveRoomLayout stops the jukebox (db)" (1529-…). | AC 3, 5, 6, 7. | No |
| `src/server/layout/custom-items.db.test.ts` | Remove SIM-214's exemption at ~451 (back to `toHaveLength(total)`, comment removed). | AC 3. | No |
| `src/server/map-items/map-items.db.test.ts` | Delete `SEEDED_AHEAD` and its comment; every `LIBRARY_ITEMS.length + SEEDED_AHEAD` back to `LIBRARY_ITEMS.length` (48, 54, 132, 133; 156 back to `LIBRARY_ITEMS.length + 1`); the SIM-135 backfill literals (393-394) stay at the real raw counts SIM-214 set (67 / 85) as plain literals with no exemption comment. New case after the SIM-153 jukebox case (233-245): "SIM-218: a new org lists kiosk.lottery (name kiosk lottery, group games, 1x1, not hidden, fixture, not directional, fixed size)". | AC 1, 3. | No |
| `src/server/map-items/sql-sync.test.ts` | Remove the SIM-214 exemption from the latest-seed test (back to `expect(seedRows(latestSeed)).toEqual(libraryRows)`, test title restored to "… equals LIBRARY_ITEMS"); add `"kiosk.lottery"` to `later` (98) and "SIM-214" to that test title; replace SIM-214's frozen `KIOSK_ROW` test with "the SIM-214 backfill row equals the kiosk.lottery LIBRARY_ITEMS row" (pattern of 117-121, `libraryRows.filter((r) => r.builtinKey === KIOSK_KEY)`); delete `KIOSK_ROW`. New test for AC 10. | AC 3, 10. | No |

No other file. Not touched: `db/migrations/**`, `scripts/schema-check.mjs` (SIM-214 already counts 85 rows and checks
the index), `src/app/api/rooms/[id]/layout/route.ts` (passes `r.status`/`r.code` through unchanged, 37-39),
`docs/art/style-guide.md` (art is SIM-220), `src/lib/sprites/sit-spots.ts` (kiosk is not sittable).
If `pnpm test` shows another test that only counts `LIBRARY_ITEMS` rows or enumerates palette keys/groups, make the
mechanical 84→85 / `+kiosk.lottery` update and list it in impl-log; change no other assertion.

## Data model / migration
None. SIM-214 owns the schema: `map_items_seed` row and backfill `('kiosk.lottery', 'kiosk lottery', 'games', 1, 1)`
and `create unique index layout_fixtures_org_kiosk_lottery_key on layout_fixtures (org_id) where sprite_key =
'kiosk.lottery';` (SIM-214 plan, Data model steps 7-8).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/{id}/layout` | unchanged (`LayoutSaveValue`) | unchanged | **new** 422 `kiosk_limit`: (a) two `kiosk.lottery` fixtures in the body (validator, before any DB call); (b) the org already has a placed kiosk in another room (23505 on `layout_fixtures_org_kiosk_lottery_key` inside the save transaction, rolled back). All other codes unchanged. | Admin (unchanged) |

R7: `kiosk_limit` is a domain refusal (422), never 401/403; case (b) happens after writes inside the transaction, but
the rollback undoes them and nothing outside the transaction ran (audit is in the same transaction; `stopJukebox` runs
only on `result.ok`, `save.ts:272`).

## Tests to write
Unit (`pnpm test`):
| Test (file › name) | Covers |
|---|---|
| `src/lib/map-items/library.test.ts` › "kiosk.lottery is a fixed-size 1 x 1 non-directional blocking fixture in group games (SIM-218)" | `libraryItem("kiosk.lottery")` equals `{ builtinKey: "kiosk.lottery", name: "kiosk lottery", group: "games", w: 1, h: 1, kind: "fixture", directional: false, fixedSize: true }`; registry `blocks` true. AC 1. |
| `library.test.ts` existing counts (85 / 61 / 85) | AC 1. |
| `src/lib/layout-editor/palette.test.ts` › "the games group lists kiosk.lottery" | AC 1. |
| `src/lib/validate/layout.test.ts` › `kiosk limit (SIM-218)` › "one kiosk is ok; two give kiosk_limit (rules and save); a kiosk and a jukebox together are ok" | AC 4 (per-room rule; `rules(...)` and `code(save(...))` helpers as in 837-849). |
| › "the kiosk rotates only to 0 (layout_bad_rotation at 90)" | Not directional. |
| `src/lib/layout-editor/place-tool.test.ts` › `kiosk placement (SIM-218)` › "placing a second kiosk is refused kiosk_limit; placing after removing the first works" | AC 4, 7 (editor). |
| › "moving the placed kiosk to another tile in the room works" | AC 7. |
| `src/lib/layout-editor/save-errors.test.ts` › "kiosk_limit is invalid" | AC 8. |
| `src/lib/layout-ai/brief.test.ts` › "kiosk.lottery is never offered, even when shown in the palette (SIM-218)" | `buildBrief({ items: [...CATALOG, row("kiosk.lottery", "kiosk lottery", "games", 1, 1, { fixedSize: true })], seatSets: SEAT_SETS })` has no item with key `kiosk.lottery`; `itemRole("kiosk.lottery", spec)` is null; `briefText` has no `kiosk.lottery` line. AC 9. |
| `src/lib/layout-ai/compile.test.ts` › `kiosk (SIM-218)` › "a plan naming kiosk.lottery in furniture or decor places no kiosk" | `testCtx(12, 10, { items: [...COMPILE_CATALOG, kioskRow] })` + `testPlan({ furniture: [{ id: "k", item: "kiosk.lottery", x: 3, y: 3, facing: "s" }] })` (and the same in `decor`): compiled `result.fixtures` has no `kiosk.lottery`, and the item's ref is reported as an error (assert the code the compiler gives an off-palette item, expected `not_in_palette`). AC 9. |
| › "ruleCode maps kiosk_limit to limit" | `ruleCode({ ok: false, code: "kiosk_limit" })` = `"limit"` (import from `./compile-gate`). AC 9. |
| `src/app/api/rooms/[id]/layout/route.test.ts` › "PUT with two kiosks gives 422 kiosk_limit, saveRoomLayout not called" | AC 4. |
| › "PUT where saveRoomLayout answers kiosk_limit gives 422 kiosk_limit" | AC 5 (pass-through). |
| `src/server/layout/save.test.ts` › `kiosk_limit (SIM-218)` › "23505 on layout_fixtures_org_kiosk_lottery_key at the fixture insert gives 422 kiosk_limit; sequence ends fixture insert, rollback; no room update, no audit, no re-read" | AC 5 (`insertError: Object.assign(new Error("dup"), { code: "23505", constraint: "layout_fixtures_org_kiosk_lottery_key" })`). |
| › "a 23505 on another constraint and a non-pg error are rethrown (rollback, rejects with the same error)" | AC 5 (no over-broad mapping). |
| `src/server/map-items/sql-sync.test.ts` › "the first migration seed lists the original rows and the latest map_items_seed equals LIBRARY_ITEMS" (restored) | AC 3. |
| › "the SIM-042 backfill rows equal LIBRARY_ITEMS minus … and minus the SIM-135, SIM-178, GAME-026, SIM-153 and SIM-214 keys" (`later` + `kiosk.lottery`) | AC 3. |
| › "the SIM-214 backfill row equals the kiosk.lottery LIBRARY_ITEMS row" | AC 3. |
| › "the kiosk unique index in the SIM-214 migration matches KIOSK_KEY and KIOSK_UNIQUE_INDEX" | Read `20261216110000_lottery_schema.sql` (or the file name SIM-214 finally used); `toContain(\`create unique index ${KIOSK_UNIQUE_INDEX} on layout_fixtures (org_id) where sprite_key = '${KIOSK_KEY}'\`)`. `KIOSK_UNIQUE_INDEX` imported from `@/server/layout/pg-error` (test file under `src/server`, so R1 allows it; mock `server-only` as `save.test.ts:3` does). AC 10. |
| `scripts/sprites/placeholders.test.ts` › "kiosk.lottery is non-empty with canvas 32x48 and anchor [0,-16]" | AC 2. |
| `scripts/sprites/committed-atlas.test.ts` (updated) | AC 2. |
| `item-spec.test.ts`, `placement.golden.test.ts`, `layout.golden.test.ts`, `editor.golden.test.ts` (counts / snapshots) | Mechanical. |

DB (`pnpm test:db`):
| Test (file › name) | Covers |
|---|---|
| `src/server/layout/layout.db.test.ts` › `one kiosk per org (db)` › "a kiosk in room A saves; a kiosk in room B of the same org gives 422 kiosk_limit, and room B's version, fixtures and audit rows are unchanged" | AC 5. |
| › "two kiosks in one room give 422 kiosk_limit with no write" | AC 4 at the save (catalog-spec rules). |
| › "moving the kiosk within room A (save with a new tile) works; one kiosk fixture in the org" | AC 7. |
| › "removing the kiosk from room A, then placing it in room B works" | AC 7. |
| › "another org places its own kiosk while this org has one" | R6 / per-org index. |
| › "a save waiting on another room's uncommitted kiosk gets 422 kiosk_limit after it commits" | AC 6: a held client `begin` + `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key) values ($1, $roomA, null, 1, 1, 0, 'kiosk.lottery')`; start `saveRoomLayout` for room B with a kiosk (not awaited); `expect(await waitForLockWait(pool, 5000)).toBe(true)`; `commit` the held client; the save resolves `{ ok: false, status: 422, code: "kiosk_limit" }`; one kiosk row in the org. |
| › "a hidden kiosk stays placed and saves; placing it anew in another room is refused" (optional, one case) | OQ-270 "hiding follows the usual LAY-07 rule"; existing `refuseNewHidden` applies (expect `layout_item_hidden` when hidden and new, before the index is reached). |
| `src/server/map-items/map-items.db.test.ts` › "SIM-218: a new org lists kiosk.lottery (name kiosk lottery, group games, 1x1, not hidden, fixture, not directional, fixed size)" | AC 1, 3. |
| Existing `map-items.db.test.ts`, `layout.db.test.ts:563-573`, `custom-items.db.test.ts:~446-454` with exemptions removed | AC 3. |

## Approach
1. Confirm SIM-214 is in `main`; rebase `ticket/SIM-218`; locate the exact exemption sites with
   `grep -rn "SEEDED_AHEAD\|seeded ahead\|SIM-218" src scripts`.
2. Registry: `keys.json` entry, `"games"` in `FIXTURE_GROUPS`, `src/lib/sprites/kiosk.ts`, `FIXED_SIZE_FIXTURES`.
3. Placeholder: `games` in `TALL` and a `games` drawer in `placeholders.mjs`; `pnpm sprites:pack --keep-atlas`;
   update `placeholders.test.ts` and `committed-atlas.test.ts`. Commit the sprite change as its own commit
   (`SIM-218: add kiosk.lottery placeholder frame`), as SIM-153 did.
4. Error code + copy: `error.ts`, `api.ts`, `roomlayout.ts`, `save-errors.ts`, `compile-gate.ts`; validator rule in
   `validate/layout.ts`. `pnpm typecheck` shows any other exhaustive map that needs `kiosk_limit`.
5. `brief.ts` exclusion.
6. `pg-error.ts` + `save.ts` mapping.
7. Remove the SIM-214 exemptions; restore/extend `sql-sync.test.ts`.
8. Tests above; `pnpm test -u` only for the three golden snapshot files, and check that the diff adds only
   `kiosk.lottery` lines.
9. Local DB (`docker compose -f compose.dev.yml up -d`, `pnpm migrate`), `pnpm test:db`; then `pnpm format`, all checks.

Rules: **R1** `brief.ts`, `validate/layout.ts`, `library.ts` (lib) import only `@/lib/sprites/kiosk`; `pg-error.ts` is
server with `import "server-only"`; `save.ts` imports it within server; `pnpm check:layers`. **R2** no schema change.
**R6** no new query; the index is per `org_id`; DB test covers another org. **R7** `kiosk_limit` is 422, mapped only
from a constraint error inside the rolled-back transaction; no 401/403 path changes. **R3** no config. **R4** only the
files listed. **R5** tests above. UI copy in `src/ui/copy/*` (D36).

## Specialist input used
None (fast lane: Size S, Gate none). SIM-214's plan (A6, Files table rows for `sql-sync.test.ts`,
`map-items.db.test.ts`, `layout.db.test.ts`, `custom-items.db.test.ts`) and SIM-153's plan (registry + placeholder +
`--keep-atlas` repack pattern) are the precedents used.

## Assumptions
- **A1 Per-room rule in the validator, org-wide rule only by the index.** The save does not pre-read other rooms'
  kiosks: the partial unique index fails the fixture insert, the transaction rolls back and the 23505 is mapped to 422
  (ticket scope). This also covers the race (AC 6). A pre-read would only duplicate the index and add a query.
- **A2 Placeholder canvas.** `games` joins `TALL` (32×48, 16 px headroom), like `music`. LAY-07 allows up to 32 px
  overhang; if SIM-220's real art needs more than 16 px, SIM-220 re-cuts the frame and updates the atlas fixtures.
- **A3 Copy.** Save banner: "An organization can have only one SiLoteri kiosk. To move it, remove it from its current
  room first." Place-tool notice: "An organization can have only one SiLoteri kiosk." English (D36). The editor cannot
  know about other rooms, so the cross-room case is reported only at save (AC 1 of the ticket: "refused with 422
  `kiosk_limit` and a clear message in the editor").
- **A4 AI exclusion by key.** `itemRole` returns null for `KIOSK_KEY` before group checks, so the kiosk never reaches
  the brief, the plan schema enum or the compiler's `visible` set even if an Admin regroups it. The existing final gate
  (`compile-gate.ts:153-155`) is the second guard.
- **A5 Not sittable, no LED, no click.** No `SIT_RULES` entry; LED, panel and click behaviour are SIM-220 and later.
- **A6 Hotspots.** SIM-214 (not yet implemented) edits `sql-sync.test.ts`, `map-items.db.test.ts`,
  `layout.db.test.ts`, `custom-items.db.test.ts` — this ticket edits the same lines after SIM-214 merges (dependency).
  Other GAM tickets (SIM-215..SIM-221) may touch `src/lib/api/error.ts` and `src/ui/copy/api.ts` (new codes such as
  `no_kiosk`); expect a trivial rebase there. SIM-220 will touch `placeholders.mjs`/atlas files after this ticket.
- **A7** The SIM-214 migration file name is `20261216110000_lottery_schema.sql` per its plan; if SIM-214 renamed it,
  use the merged name in `sql-sync.test.ts`.

## Blocking questions
None.

## Split proposal
None. About 200 hand-written lines (half tests) plus the regenerated atlas and golden snapshots; one cycle.
