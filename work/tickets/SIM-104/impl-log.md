
## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261203120000_seat_sets.sql` | Table, seat column/FK/index, `seat_sets_seed`, members and seats triggers, backfill (AC 1-6). High path. |
| `db/migrations/README.md` | Migration bullet with rollback note. |
| `src/lib/seat-sets/types.ts` | Modes, limits, DTO. |
| `src/server/seat-sets/seat-sets.ts` | Org-scoped `listSeatSets` (unwired). |
| `src/server/seat-sets/seat-sets.test.ts` | Unit tests and SQL/TS sync. |
| `src/server/seat-sets/seat-sets.db.test.ts` | DB tests (seed, checks, FK scoping, triggers, helper). |
| `scripts/schema-check.mjs` | `seat_sets` in counts, "1 later run applies seat_sets", section 19. |

### Tests added / changed
- seat-sets.test.ts: listSeatSets SQL/binding, row mapping, migration/TS sync.
- seat-sets.db.test.ts: 11 cases per plan (seed once, reseed idempotent, one default, keys check, mode/name/default-hidden checks, name uniqueness incl. Vietnamese, map_items FK, seat default set, cross-org FK, explicit set kept, no-default org keeps null, listSeatSets).
- schema-check: 9 new "19" / "1" checks.

### Checks (actual output summary)
- typecheck: green (`pnpm typecheck && pnpm check:layers`: "1269 files, no violations")
- format:check: "All matched files use the correct format."
- test: 4865 passed | 7 skipped
- test:db: 482 passed (482) (first run had 1 failure in my new test: unknown-mode row also tripped keys_check; fixed the test input)
- build: exit 0
- migrate (inline DATABASE_URL): applied 20261203120000_seat_sets; migrate:smoke: "migrate smoke ok"
- schema:check: "schema check ok" (185 pass lines)
- Manual (seed:dev + dev room view) not run; nothing reads seat_set_id.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SIM-106: refuse hiding a map item a visible set uses; count set references in `item_in_use`.
- Later contract migration: `seats.seat_set_id` NOT NULL after the previous image is retired.
- Record the two design decisions (separate seed function; before-insert seats trigger) in `work/decisions.md`.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +640 / -0 lines (new files and tests included).
