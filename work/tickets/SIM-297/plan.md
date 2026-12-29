Status: READY

# Plan — SIM-297: Tết corner scene item for the room map (LAY-07)

## Choices for Ming (gate: plan-approval)
High path: one new SQL migration. Approving the plan accepts the defaults.

| # | Choice | Default | Alternative |
|---|---|---|---|
| G1 | Migration `20261229120000_map_items_scene_tet.sql`: replaces the seed function and adds one catalog row per org. No table change, no ledger change, no existing row changed | Approve | - |
| G2 | What counts for "one scene per room" | Every scene kind together, so a later scene cannot join the Tết corner in one room (spec: "one scene per room") | Count `scene.tet` only |
| G3 | The front row of the art | Completely empty: no mat, no pots. The room floor shows and three people fit | A drawn mat or side pots |
| G4 | BUG-046 (a seated person behind a tall item is painted over it) also shows behind this backdrop | Do not wait: build now, show it in the screenshots, fix BUG-046 before Admins place the scene | Fix BUG-046 first |
| G5 | Size: item, limit and art together exceed the 400-line guide | One PR, so a placeholder drawing never reaches Admins | Two PRs, see *Split proposal* |

Ming also approves the art review sheet in the PR, before merge (OQ-391).

## Scope summary
`docs/spec-v1.md:918-926` (LAY-07 *Scene items: Tết corner*):
> `scene.tet` is a new library key seeded as a fixture row per org by an expand-only migration (R2, High path; like
> `decor.tet.mai`): default name "Tết corner", shown in palette, group "decor", 3 × 2, blocking, not directional (it
> always faces the viewer), not sittable, fixed size. The tall backdrop stands on the back row and overhangs upward; the
> front row is open floor with three **standing spots** [...] At most **one scene per room**, lobbies included: a layout
> save that places a second is refused (422 `scene_limit`); an org may have many. Independent of the season switch, and
> never placed by the LAY-08 AI generator. Custom art follows the LAY-07 image rules and never changes the spots.

`docs/spec-v1.md:2698-2699` (PRE-17, drawing):
> Characters and pets are drawn in front of the backdrop; a character behind the scene is hidden by it.

OQ-391 (`:6222`): "a tall backdrop with a tiled roof, mai and đào, lanterns and lì xì envelopes; three standing spots; default
name "Tết corner", which an Admin can rename [...] Original code-drawn art; Ming approves the review sheet before merge".
OQ-392 (`:6226`): "any room or lobby, at most one scene per room, no limit per org". Both accepted in D262
(`work/decisions.md:269`). Target: on `main` by about 2027-01-22 (D229, PRE-17 *Status*).

Not here: standing spots and their library property (SIM-298), the picture (SIM-299). Until SIM-298 the whole 3 × 2
footprint only blocks, like any decor.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Expand-only migration seeds `scene.tet` ("Tết corner", decor, 3 × 2, blocking, not directional, fixed size) for every existing and new org | Read the SQL (only `create or replace function` and an `insert`). `sql-sync.test.ts`, `library.test.ts`, `item-spec.test.ts`; `pnpm test:db` (new org, backfill twice, name clash); `pnpm schema:check` |
| 2 | Shows in the layout palette with its preview; can be placed in rooms and lobbies | `palette.test.ts`, `layout.test.ts`; `layout.db.test.ts` saves it in a room and in a lobby; editor screenshot if a local sign-in and DB are available, otherwise the dev page and a reason in the PR |
| 3 | A second scene is refused with 422 `scene_limit`; the editor says so before saving | `route.test.ts` (422, save not called), `layout.db.test.ts` (nothing changed), `place-tool.test.ts` (refused when placing); message on `/dev/arena-limit` |
| 4 | Tiled roof, mai and đào, lanterns, lì xì envelopes, open front row for three; Ming approves the sheet in the PR | `tet-scene.test.ts` (96 × 128, y 96-127 transparent), `committed-atlas.test.ts`; look at the sheet and `/dev/tet-scene`. Approval is Ming's, in the PR |
| 5 | The LAY-08 AI generator never places it | `brief.test.ts`, `compile.test.ts` |

## Ming verification after merge
- Before the production deploy: run the name-clash query from the migration header; it must return no row.
- Place the scene only after the new image is live everywhere: an older image drops it on read and deletes it at that room's next save.
- In production: place it in one room and one lobby and look at it at normal zoom.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261229120000_map_items_scene_tet.sql` | New, see *Data model*. It must still sort last; re-check before the PR | AC1 | **Yes** |
| `db/migrations/README.md` | Entry after `:644-653`: 104 rows, clash query, rollout and rollback | Migration convention | No |
| `src/lib/sprites/scene.ts` | New: `SCENE_TET_KEY = "scene.tet"`, `SCENE_KEYS`, `isSceneKey(key)`. The word "photo" may not appear, comments included | AC3, shared with SIM-298 | No |
| `src/lib/sprites/keys.json` | `scene.tet` after `decor.xmas.tree` (`:4069`): group `decor`, dir null, layer `furniture`, tiles [3,2], blocks true, **shadow false**, headroom 64 | Drives library, specs, packer, palette | No |
| `src/lib/map-items/library.ts` | Name override map `{ [SCENE_TET_KEY]: "Tết corner" }` used at `:50`; key added to `FIXED_SIZE_FIXTURES` (`:22`) and its comment. `mapItemName` unchanged | AC1; the derived name would be "scene tet" | No |
| `src/server/map-items/edit.ts` | `:275` `next.name = lib.name`; drop the unused `mapItemName` import | Reset must restore "Tết corner" | No |
| `src/lib/validate/layout.ts` | `scene_limit` in `LayoutRuleCode` (`:41-53`); after `:186` refuse more than one fixture with `isSceneKey` | AC3; the editor runs the same rules | No |
| `src/lib/api/error.ts` (`:36`), `src/lib/layout-editor/save-errors.ts` (`:20`), `src/lib/layout-ai/compile-gate.ts` (`:73`, value `"limit"`) | Add `scene_limit` after `tug_machine_limit` | AC3 | No |
| `src/ui/copy/api.ts` (`:39`), `src/ui/copy/roomlayout.ts` (`:124`) | `scene_limit: "A room can have only one scene."` | AC3 | No |
| `src/lib/layout-ai/brief.ts` | `"scene."` in `AI_EXCLUDED_PREFIXES` (`:23`); comments at `:26`, `:36` | AC5 | No |
| `scripts/sprites/tet-scene.mjs` | New: `drawTetScene()`, review sheet to `.cache/sprites/`, `--export` | AC4 | No |
| `scripts/sprites/tet.mjs` | Only if `C`, `OUTLINE` or a helper needs `export`; no pixel or `TET_KEYS` change | Same Tết palette | No |
| `package.json` | `"sprites:tet-scene": "node scripts/sprites/tet-scene.mjs"` after `:26` | Art command | No |
| `assets/art/export/scene.tet.png` | Generated by `pnpm sprites:tet-scene --export` | Packer source | No |
| `scripts/sprites/placeholders.mjs` | `decor` drawer (`:453`): a backdrop branch for `scene.tet`, front row empty | Every registry key has a placeholder | No |
| `public/sprites/office.png`, `office.json` | `pnpm sprites:pack --keep-atlas` | AC2, AC4 | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` (`:8`) and any moved `SCENE_PROPS` x/y (`:27-31`) | Its test fails after a re-pack | No |
| `scripts/sprites/fixtures/atlas-before-sim-297.json` | New: `frameDigest` of every frame, taken **before** `keys.json` changes | Proves other art is unchanged | No |
| `src/app/dev/tet-scene/{page.tsx,TetSceneDemo.tsx,page.test.tsx}` | New dev-only page, modelled on `dev/tet-decor` | PR screenshots, AC4 | No |
| `src/app/dev/arena-limit/page.tsx` | Notice and banner for `scene_limit` | Screenshot of the message | No |
| `docs/art/style-guide.md` | §7 row after `:180`; §8 headroom and export sentences (`:207-208`) | Art inventory | No |
| `CLAUDE.md` | Commands: `sprites:tet-scene`, worded like `sprites:tet` | Command list | No |
| `scripts/schema-check.mjs` | 103 → 104 and 102 → 103 (`:1712-1744`); key in `newKeys` (`:1767`) and in the exclusion list (`:7269`); check that an older org has the row named "Tết corner" | `pnpm schema:check` | No |
| Test files and snapshots in *Tests to write* | New cases, counts, goldens | R5 | No |
| `work/tickets/SIM-297/screenshots/*.png` | Review sheet, dev page, limit message, editor if possible | UI PR rule, AC4 | No |

## Data model / migration
No table, column, constraint or index change. The new file:
1. Header in the style of `20261229110000_tug.sql:1-23`: expand-only (R2); the previous image ignores the unknown key, and
   drops a placed scene on read and deletes it at that room's next save; pre-check query (below); rollback.
2. `set local lock_timeout = '5s';`
3. `-- 1.` `create or replace function map_items_seed(p_org uuid)`: exact copy of `20261229110000_tug.sql:124-234` plus
   `(p_org, 'scene.tet', 'Tết corner', 'decor', 3, 2)` between `decor.xmas.tree` and `door` (104 rows, `LIBRARY_ITEMS` order).
4. `-- 2.` Backfill: copy of `:239-249` with the single row `('scene.tet', 'Tết corner', 'decor', 3, 2)`, keeping the
   `(built-in)` fallback and `on conflict (org_id, builtin_key) do nothing`.

Do not copy the tug tables, triggers or ledger parts. "ế" is one precomposed character (NFC) in both SQL and TypeScript.

Pre-check (production, must return no row; two clashes in one org raise 23505 and abort the migration):
```sql
select org_id, count(*) from map_items
 where device_type_key(name) in ('tết corner', 'tết corner (built-in)')
 group by org_id having count(*) > 1;
```
Downgrade: forward-only. A later migration restores the then-current seed without the row, deletes placed `scene.tet`
fixtures, then the catalog rows (`layout_fixtures` references `map_items` on delete restrict).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/[id]/layout` | unchanged | unchanged | new 422 `scene_limit` | unchanged |

The 422 comes from the shared layout rules before any write (R7).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/scene.test.ts` › `isSceneKey` accepts `scene.tet`, refuses decor keys; every `SCENE_KEYS` entry is in the registry | AC3 |
| `library.test.ts` › `scene.tet` is "Tết corner", decor, 3 × 2, fixed size, not directional, between `decor.xmas.tree` and `door`; counts 103 → 104 (`:83-85`, `:274`), fixtures 77 → 78 (`:94`) | AC1 |
| `item-spec.test.ts` › specs of `scene.tet`: blocking, no shadow; count `:56-57` | AC1 |
| `sql-sync.test.ts` › the SIM-297 backfill row equals the library row; key added to `later` (`:151`) | AC1 |
| `map-items.db.test.ts` › new org; backfill twice adds one row; an existing " TẾT  Corner " gives "Tết corner (built-in)"; counts 85 → 86, 103 → 104 (`:740-741`) | AC1, diacritics |
| `map-items-edit.db.test.ts` › rename to "Góc Tết" changes and audits org A only; reset restores "Tết corner"; resize refused | AC1, OQ-391, R6 |
| `palette.test.ts` › the decor group lists `scene.tet` | AC2 |
| `layout.test.ts` › one saves; two give `scene_limit` (rules and save); overlap on any of its six tiles; out of bounds at the last columns and row | AC2, AC3 |
| `place-tool.test.ts` › a second scene is refused; allowed after removing the first | AC3 |
| `save-errors.test.ts` › `scene_limit` is invalid | AC3 |
| layout `route.test.ts` › two scenes give 422, `saveRoomLayout` not called | AC3 |
| `layout.db.test.ts` (near `:848`) › two scenes refused with version, fixtures and audit unchanged; one per room saves in two rooms and in a lobby | AC2, AC3 |
| `brief.test.ts` › never offered, even when shown; `compile.test.ts` › a plan naming it places none, `scene_limit` maps to `limit` | AC5 |
| `placement.test.ts` › at (3,4) draws 96 × 128 from y 4*32-64, no shadow op, occluder line 6*32 | AC4, PRE-17 drawing |
| `scripts/sprites/tet-scene.test.ts` › 96 × 128; y 96-127 fully transparent; the back row has pixels in all three columns; palette and outline rules as in `tet.test.ts` | AC4 |
| `committed-atlas.test.ts` › earlier frames unchanged; `scene.tet` is an export frame, anchor [0,-64], equal to the script; `SIM_297_KEYS` in `LATER_KEYS` (`:118`) and in the filters at `:984`, `:1291`, `:1320`, `:1353`, `:1402`, `:1432` | AC4 |
| `registry.test.ts` › headroom list (`:143`) and inventory; `placeholders.test.ts` › 96 × 128, [0,-64] | AC4 |
| `placement.golden.test.ts:93`, `layout.golden.test.ts:141` counts; placement, layout and editor snapshots: additions only | Goldens iterate the library |
| `dev/tet-scene/page.test.tsx` › not found in production and test, renders in development | Dev page stays out of production |

## Approach
1. Rebase on `origin/main`. Write `atlas-before-sim-297.json` from the committed atlas first.
2. Pure logic (R1, lib only): `scene.ts`, `keys.json`, `library.ts`, layout rule, error code, copy, AI prefix, unit tests.
3. Migration, README, reset fix in `edit.ts`, sql-sync, DB tests, `schema-check.mjs`.
4. Art, canvas 96 × 128: roof and overhang at y 0-63, back row y 64-95, **y 96-127 transparent**. A person standing in
   front covers about y 80-127, so keep lanterns, envelopes and blossoms mostly above y 80 and the wall behind the heads
   calm. Draw any ground shade inside the back row. No readable characters on the envelopes.
5. Export, `pnpm sprites:pack --keep-atlas`, update `officeScene.ts`, atlas tests, goldens (`-u`, then check the diff only adds).
6. Dev page: a walled room and an open lobby-style room, three standing characters drawn on the front row (dev drawing
   only) and people one and two rows behind. The seated-behind case shows BUG-046 as it is.
7. All Checks, plus `pnpm test:db` and `pnpm schema:check` on the local database. Screenshots and the review sheet go in the PR.

Rules: R2 (new forward-only file, no applied migration edited), R6 (rows scoped by `org_id`, no new query), R7 (domain 422),
R4 (nothing for SIM-298 or SIM-299).

## Specialist input used
- `consult-database-optimizer.md`: adopted the migration shape, pre-check, name override, reset fix, limit without a DB index
  and the test list. Its `scene.` prefix match for the limit became an explicit `SCENE_KEYS` list: same G2 result, and a
  later `scene.*` helper frame is not counted by accident.
- `consult-frontend-developer.md`: adopted headroom 64, shadow false, the empty front row, the separate art script, the dev
  page and the atlas update list. Its SIM-298 depth notes (pets on an equal line, static pets) are left to SIM-298.

## Assumptions
- Custom art uploaded by an Admin keeps the existing 32 px overhang limit, so it can be shorter than the built-in backdrop.
- On the top two rows of a room the roof overhangs above the room edge, as the mai, đào and Christmas tree do.
- Hotspots: a parallel ticket that re-packs the atlas (`office.png/json`, `officeScene.ts`, `committed-atlas.test.ts`) or
  replaces `map_items_seed` forces a rebase: regenerate the atlas, never hand-merge; copy the newest seed. SIM-286, SIM-287,
  SIM-288 and SIM-294 are in PLANNING and share the copy and error files at most. BUG-046 edits `placement.ts`, which this
  ticket does not change.

## Blocking questions
None. G1 to G5 have defaults and are confirmed by the plan approval.

## Split proposal
Rough estimate: 800 to 1,000 changed lines without generated files, over the 400-line guide. About 160 are a verbatim copy of
the seed and about half of the rest is tests. The plan still covers the whole ticket (G5), because the art is part of its
acceptance criteria. If Ming prefers two PRs:
1. SIM-297: art script, review sheet and dev page, with no registry key, so nothing reaches Admins.
2. SIM-297.1: registry key, atlas, migration, limit and AI exclusion.
