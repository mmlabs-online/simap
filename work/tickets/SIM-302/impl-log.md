# Implementation log — SIM-302

## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261229140000_map_items_xidach_large.sql` (new), `db/migrations/README.md` | Size check, seed (106 rows), backfill, rollback notes (AC1, AC7). Name sorts last on `origin/main` (newest there: `20261229130000`) |
| `src/lib/sprites/xidach.ts`, `keys.json`, `walk-path.ts`, `resolve-layout.ts` | Table facts, registry entry, open floor inside the set, a stored rug under the set is dropped (AC2) |
| `src/lib/validate/layout.ts`, `src/lib/layout-ai/brief.ts` | One table per room of either kind, nothing else on the set, never AI-placed (AC2, AC3) |
| `src/lib/map-items/library.ts`, `art.ts` | Fixed size, no custom art (choice 3) |
| `src/lib/layout-editor/palette.ts`, `reachability.ts` | Retired table not offered; banker warning (AC4, AC5) |
| `src/lib/xidach/settings.ts`, `table-art.ts` | `small` flag; where the cards lie on the set (AC4, AC6) |
| `src/server/layout/save.ts`, `pet-battle/arena.ts`, `xidach/{store,read,settle,settings}.ts` | Both keys on the server (AC3, AC4, AC6) |
| `src/ui/roomlayout/{EditorWarnings,LayoutEditor,XidachCards,RoomMap}.tsx` | Warning, cards on the set |
| `src/ui/gaming/{XidachSection.tsx,xidach-api.ts}`, `src/ui/mapItems/MapItemEditor{Details,Appearance}.tsx`, `src/ui/copy/{roomlayout,xidach,mapItems}.ts` | Hint, size 7 and 5, no picture controls, copy |
| `scripts/sprites/placeholders.mjs`, `public/sprites/office.png`, `office.json` | Placeholder frame, packed with `--keep-atlas` |
| `scripts/schema-check.mjs`, `scripts/sprites/fixtures/atlas-before-sim-302.json` | Row counts, size cases; old frames unchanged |
| `src/app/dev/xidach/map/XidachMapDemo.tsx` | `?table=large` for screenshots |
| `docs/spec-v1.md` | The two sentences of plan Approach 9 and one changelog row |

### Deviations from the plan
- `xidachTableRect` now returns `key`, so the one existing assertion in `xidach.test.ts` gained that field.
- Golden snapshots (editor G1/G3, placement, layout) list every library key: regenerated. The diff is additions only (no line removed). `draftWarnings` snapshots did not change.
- `map-items.db.test.ts` SIM-135 backfill counts went from 87/105 to 88/106; `settings.db.test.ts` expected rows gained `small`.
- No 390 px screenshot of the editor: its two-column layout predates this ticket and leaves the map a narrow strip at that width.
- `XidachCards.tsx` has no new behaviour test for the old table beyond the existing one, which gained the `line` prop.

### Out-of-plan files
- `src/ui/announcements/officeScene.ts`: the repack moved five header props and changed the atlas version (its test fails otherwise).
- `src/app/dev/gaming/GamingDemo.tsx`, `src/app/dev/roommap-busy/BusyRoomDemo.tsx`: typecheck (new `small` field and `line` prop).
- `src/test/db/xidach.ts`: `enlargeTable` helper.

### Tests added / changed
- Unit: `xidach`, `walk-path`, `layout`, `resolve-layout`, `reachability`, `EditorWarnings`, `palette` (both values), `library`, `item-spec`, `art`, `map-items/edit`, `image`, `MapItemEditor{Details,Appearance}`, `map-item-form`, `sql-sync`, `brief`, `table-art`, `XidachCards`, `RoomMap`, `xidach-api`, `XidachSection` (both values), `placeholders`, `committed-atlas`.
- DB: `map-items.db` (new org, backfill, name clash, hidden old table, 23514 cases), `layout.db` (both values of the constant; swap during a round with a bet), `rounds.db` (reach 2 ok, 3 refused), `play.db` (full round at the set on the real services; swap out of reach), `read.db`, `settle.db`, `settings.db`.

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: 2965 files, no violations
- format:check: exit 0
- test: 1162 files passed, 1 skipped; 12826 tests passed, 7 skipped
- build (after typecheck): exit 0
- test:db (local Postgres): 117 files, 2091 tests passed
- schema:check: exit 0, "schema check ok"

### Screenshots (`screenshots/`, deviceScaleFactor 2, looked at)
- `editor-warning.png`, `editor-row-free.png` (set on row 0 warns, on row 1 does not), taken from a temporary dev page that was removed.
- `large-round.png`, `large-round-390.png`, `large-betting.png`, `old-table.png`, `old-table-390.png`.

### Not checked
- The previous image was not run; its behaviour is covered by a lookup that does not know the key, and by reading code.
- The hint in the flipped state and the Map items editor were tested as markup only, not seen in a browser.
- The production pre-check query (name clash) was not run against production.
- The merge with SIM-298 (not on `main` yet). A trial merge with `origin/main` including SIM-295 reported no conflicts; the merged tree was not tested.

### Follow-ups (noticed, not done)
- SIM-304 must set `OFFERED_XIDACH_TABLE` to `XIDACH_LARGE_KEY` and update the shipped-state tests.
- On the placeholder set at 390 px, name tags of people on the open tiles can cover cards (SIM-302.1 places cards and names).
- A side or lower chair can be cut off in a bottom corner without a warning (plan Assumptions).

### Scope self-check
- Could the diff be smaller? No: product code is what the plan lists; the rest is tests, snapshots and the repacked atlas.
- Diff size: see `git diff --stat` (76 tracked files; product code +363 / -146 across 34 files, plus one new migration and one new fixture).
