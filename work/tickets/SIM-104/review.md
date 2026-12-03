# Review — SIM-104

## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- format: `pnpm format:check`: exit 0, "All matched files use the correct format."
- lint / typecheck: `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1269 files, no violations"
- test: `pnpm test`: exit 0, "Test Files 493 passed | 1 skipped (494)", "Tests 4865 passed | 7 skipped (4872)"
- build: `pnpm build`: exit 0
- db integration: `pnpm test:db` (inline local DATABASE_URL, throwaway DB): exit 0, "Test Files 30 passed (30)", "Tests 482 passed (482)"
- `pnpm migrate:smoke`: exit 0, "migrate smoke ok"
- `pnpm schema:check`: exit 0, "schema check ok", including "1 later run applies seat_sets" and all 9 section-19 checks passing
- These results match impl-log.md Attempt 1.

### Acceptance criteria
- [x] Migration applies forward-only on a DB with existing orgs and seats; `pnpm schema:check` passes. Evidence: schema:check green; "pass: 1 later run applies seat_sets"; "pass: 19 every seeded org has exactly one default Standard set …" (includes stage-1 `oldRoomOrg` and `stage2Org`); "pass: 19 old fixture seats are set"; migrate:smoke green.
- [x] Every org has exactly one default "Standard" set, desk_chair, `desk.single`, `chair.office`. Evidence: `seat-sets.db.test.ts` › "a new member seeds exactly one Standard default set" and › "a reseed adds no set and does not change it"; › "a second default set is refused" (23505 `seat_sets_org_default_key`); schema-check 19 same checks.
- [x] Every existing seat references its org's Standard set; no cross-org reference. Evidence: schema-check "19 seats made before the migration reference their org's Standard set" (every seat in the DB, plus `oldSeatOk`/`oldSeatGone`); `seat-sets.db.test.ts` › "a seat cannot reference another org's set" (insert and update, 23503 `seats_seat_set_fkey`); schema-check "19 cross-org seat_set_id refused".
- [x] Desk-only without desk / chair-only without chair refused. Evidence: `seat-sets.db.test.ts` › "mode/key check" (5 bad shapes, 23514 `seat_sets_keys_check`; valid desk-only and chair-only accepted); schema-check "19 desk-only without desk / chair-only without chair refused".
- [x] A new org after the migration gets Standard. Evidence: `seat-sets.db.test.ts` › "a new member seeds exactly one Standard default set" (via `getOrCreateMember`); schema-check "19 an org created after the migration gets Standard".
- [x] Previous image keeps working (expand only). Evidence: migration `db/migrations/20261203120000_seat_sets.sql` has no drop/rename/retype/NOT NULL on existing objects (new table, nullable column, FK on an all-null column, index, functions, triggers, backfill only); full existing test:db suite green against the migrated schema; schema-check "19 previous-image seat insert (no seat_set_id) succeeds and gets Standard" and "19 previous-image member insert succeeds". `seat_set_id` is read nowhere outside `src/server/seat-sets/`; no app path deletes `map_items` rows (grep), so the new `on delete restrict` FKs cannot break an existing flow.

Ming verification after merge (not verified here, carry into the PR):
- After the production migration (read-only): `select count(*) from seats where seat_set_id is null;` → 0; `select count(*) from map_item_catalogs c where not exists (select 1 from seat_sets s where s.org_id = c.org_id and s.is_default);` → 0.
- Open one real room map: it looks exactly as before (OQ-87).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/server/seat-sets/seat-sets.ts:1` starts with `import "server-only"`; DTO in `src/lib/seat-sets/types.ts` (no imports); check:layers clean.
- R2: forward-only new migration, expand only; no applied migration edited; README bullet with rollback note added.
- R6: `seat_sets.org_id not null`; composite FKs `(org_id, desk_key)`, `(org_id, chair_key)`, `(org_id, seat_set_id)`; `listSeatSets` uses `orgQuery` with `where org_id = $1` (unit test checks the binding).
- R4: changed code files exactly match the plan's file list; `src/server/map-items/**` untouched as the plan decided. The `work/` changes (board, ming-todo, SIM-102.3 state) come from orchestrator commits, not the implementer's commit `e7c9061`.
- R5: new logic has unit, DB and schema-check tests.
- R3, R7: not applicable (no config, no route handler).

### Blockers from review agents
None.

### Nits (do not block)
- Manual step (seed:dev + open a room) was not run by the implementer; low risk since nothing reads `seat_set_id`, and the Ming verification covers it.
- `src/server/seat-sets/seat-sets.ts:5` types rows as `any[]` in the local `Query` type; matches the existing helper pattern, fine for now.
- Plan listed "a second member and a reseed add no set" as one test; it is split across two tests (second member check sits in the first test). Coverage is equivalent.

### Follow-ups (out of scope)
- SIM-106: refuse hiding a map item (e.g. `desk.single`) used by a visible set; count set references in `item_in_use`.
- Later contract migration: `seats.seat_set_id` NOT NULL once the previous image is retired.
- Record the two design decisions (separate `seat_sets_seed` + members trigger; before-insert seats trigger) in `work/decisions.md`.
- SIM-105 must know the seats before-insert trigger fills a null `seat_set_id` (documented in the migrations README).
