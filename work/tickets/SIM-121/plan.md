Status: READY

# Plan — SIM-121: Seat sets DB hardening: the default set cannot be deleted or un-defaulted, and the seed never re-creates it

## Scope summary
- `docs/spec-v1.md` LAY-07 phase 2 (line 742-743): "Standard is the default and cannot be hidden. Sets are never
  deleted, only hidden".
- `docs/spec-v1.md` §4 SeatSet row (line 144): "the seeded "Standard" set (`desk.single` + `chair.office`) is the
  default and cannot be hidden. Every seat stores its set. Never deleted."
- D107 (seat sets approved, OQ-79 to OQ-88 defaults; OQ-80: "Sets are never deleted, only hidden ... the default set
  cannot be hidden").
- `work/tickets/SIM-104/security-review.md` finding 2 (lines 21-29): `on conflict do nothing` without a target (a) would
  quietly re-create "Standard" if an org ever lost its default, and (b) swallows a clash on `seat_sets_org_name_key`, so
  no default is created. Fix: "Make the default set impossible to delete or un-default in the DB ... Document the
  expected behaviour in the migrations README." Follow-ups (line 65): "Enforce in the DB that the default set cannot be
  deleted or un-defaulted, and decide whether a missing default should be re-seeded".
- Ticket scope: guard migration (refuse delete of an `is_default` set, refuse `is_default` true → false); seed inserts
  Standard only when the org never had a default, with an explicit conflict target; schema-check, DB tests, README note
  with rollback note.
- Out of scope (ticket): changing which set is the default; pinning `search_path`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Deleting the default seat set, or setting its `is_default` to false, is refused by the database. | `pnpm test:db` › `seat-sets.db.test.ts` › "deleting the default set is refused (55000 seat_sets_default_kept)", "un-defaulting the default set is refused", "moving the default set to another org is refused"; `pnpm schema:check` section 30 lines for the same three cases plus "trigger exists". |
| 2 | A member insert in an org that already has (or had) a default set does not insert another "Standard". | `seat-sets.db.test.ts` › existing "a new member seeds exactly one Standard default set" and "a reseed adds no set and does not change it" (still green), new "a member insert after the default was renamed adds no Standard"; schema-check 30 "member insert in an org with a renamed default adds no set". "Had" = "has" because the guard (AC1) makes a default undeletable (see Approach 3). |
| 3 | A non-default set named "Standard" does not make the seed skip silently. | `seat-sets.db.test.ts` › "seed in an org with a non-default "Standard" and no default raises 23505 seat_sets_org_name_key" (both the direct `seat_sets_seed` call and a member insert); schema-check 30 same case. Migration pre-check: one-off scripted check recorded in impl-log (Tests, last row). |
| 4 | The previous image keeps working (expand only). | Reading the migration: only `create or replace function` (same signature `seat_sets_seed(uuid) returns void`), a new function, a new trigger, a read-only `do` pre-check; no table/column/constraint change. schema-check 30: "previous-image member insert succeeds", "previous-image edit of the default (name, hidden=false) succeeds", "non-default set delete/rename still works". Existing `seat-sets-edit.db.test.ts` and `layout.db.test.ts` stay green under `pnpm test:db`. |

## Ming verification after merge
- Before the release is deployed: confirm the pre-check finds no bad org in the shared DB (see Blocking question Q3).
  If it does, the `migrate` container fails with the SIM-121 message and nothing is changed (one transaction).
- None otherwise.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261208120000_seat_sets_harden.sql` | New: lock_timeout, pre-check `do` block, guard function + trigger, `create or replace` of `seat_sets_seed` | AC1, AC2, AC3, AC4 | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Append a "Seat sets hardening (SIM-121)" bullet after the last bullet (line 197); one sentence added to the SIM-104 bullet is NOT done (never edit history; the new bullet refers back) | Ticket scope (README note with rollback note); finding 2 "document the expected behaviour" | Yes (under `db/migrations/**`) |
| `scripts/schema-check.mjs` | New section `// 30 seat sets hardening (SIM-121)` after section 29 (ends line 2815), before `// extras` (line 2817) | Ticket scope (schema-check checks) | No |
| `src/server/seat-sets/seat-sets.db.test.ts` | New `describe("seat sets hardening (db)")` block after line 231, reusing `insertSet`, `refusedWith`, `standardId`, `one` | Ticket scope (DB tests), R5 | No |

No `src/server/**` non-test file changes: no app code deletes a set or touches `is_default` (`src/server/seat-sets/edit.ts:188` updates only name, mode, keys, hidden, updated_at).

## Data model / migration
File `db/migrations/20261208120000_seat_sets_harden.sql` (one transaction, run by the migrator; no `begin`/`commit`):

1. Header comment: `-- SIM-121 (LAY-07 phase 2, D107, SIM-104 security review finding 2): ...` and `set local lock_timeout = '5s';`
2. Pre-check (fails the deploy before any change, Q3):
   ```sql
   do $$
   begin
     if exists (
       select 1 from (select org_id from seat_sets union select org_id from members) o
        where not exists (select 1 from seat_sets d where d.org_id = o.org_id and d.is_default)
     ) then
       raise exception 'SIM-121: an org has members or seat sets but no default seat set; fix the data first'
         using errcode = '55000';
     end if;
   end $$;
   ```
   Since SIM-104 the backfill seeded every org with a member/catalog/seat and the members trigger seeds every new org,
   so this set is empty unless a default was deleted/un-defaulted by hand or a non-default "Standard" blocked the seed.
   No org id in the message (it is not needed to fix and keeps logs small).
3. Guard:
   ```sql
   create function seat_sets_guard_default() returns trigger language plpgsql as $$
   begin
     if tg_op = 'DELETE' then
       if old.is_default then
         raise exception 'the default seat set cannot be deleted'
           using errcode = '55000', constraint = 'seat_sets_default_kept';
       end if;
       return old;
     end if;
     if old.is_default and (not new.is_default or new.org_id is distinct from old.org_id) then
       raise exception 'the default seat set cannot lose its default flag'
         using errcode = '55000', constraint = 'seat_sets_default_kept';
     end if;
     return new;
   end
   $$;

   create trigger seat_sets_guard_default_trg before delete or update of is_default, org_id on seat_sets
     for each row execute function seat_sets_guard_default();
   ```
   `update of is_default, org_id` keeps the trigger off the hot edit path (`edit.ts:188` sets neither column).
   `org_id` is included because moving the default row to another org also takes the default away from its org (same
   rule, one extra condition). No truncate trigger (Q1).
4. Seed (signature unchanged, so the members trigger and the previous image call it as before):
   ```sql
   create or replace function seat_sets_seed(p_org uuid) returns void language plpgsql as $$
   begin
     perform map_items_seed(p_org);
     insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default)
       select p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office', true
        where not exists (select 1 from seat_sets where org_id = p_org and is_default)
       on conflict (org_id) where is_default do nothing;
   end
   $$;
   ```
   - The `not exists` probe uses `seat_sets_org_default_key` (partial unique index), so the hot member-insert path stays
     one index lookup.
   - `on conflict (org_id) where is_default` names only the partial default index: two concurrent first-member inserts
     both passing `not exists` end with one row, the second a no-op.
   - A clash on `seat_sets_org_name_key` (non-default "Standard", no default) is no longer absorbed: it raises 23505
     with that constraint, and the member insert that fired the trigger fails with it (Q2).
   - No new unqualified references beyond those already in the function (search_path pinning stays out of scope).
5. No table, column, index or constraint change; no data change; no table rewrite.

Downgrade / rollback note (README): the migrator is forward-only, so a rollback is a new migration: `drop trigger
seat_sets_guard_default_trg on seat_sets; drop function seat_sets_guard_default();` and restore the old seed body
(`values (...) on conflict do nothing`) from `20261203120000_seat_sets.sql` lines 39-46. Rolling the app back to the
previous image needs nothing: it never deletes or un-defaults a set and only calls the seed through the trigger.
Escape hatch for a future org purge or cleanup that must delete a default: that ticket drops or disables the trigger in
its own migration (noted only, not built, R4).

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/seat-sets/seat-sets.db.test.ts` › "seat sets hardening (db)" › "deleting the default set is refused (55000 seat_sets_default_kept)" — `seeded()` org, `delete from seat_sets where org_id = $1 and is_default`; `refusedWith(..., "55000", "seat_sets_default_kept")`; the row is still there | AC1 |
| … › "un-defaulting the default set is refused" — `update seat_sets set is_default = false where org_id = $1 and is_default` → 55000 `seat_sets_default_kept` | AC1 |
| … › "moving the default set to another org is refused" — `update seat_sets set org_id = $2 where id = <standardId>` → 55000 `seat_sets_default_kept` | AC1 (org_id branch) |
| … › "a non-default set can still be deleted and renamed; the default can still be renamed and edited" — `insertSet(... "Desks" ...)` then rename and delete it (succeeds); `update seat_sets set name = 'Main', hidden = false, updated_at = now()` on the default succeeds; `update seat_sets set is_default = true` on the default (true → true) succeeds | AC1 boundaries, AC4 |
| … › "a member insert after the default was renamed adds no Standard" — rename the default to "Main", `addMember` again, count = 1 and no row named Standard | AC2 |
| … › "seed in an org with a non-default \"Standard\" and no default raises 23505 seat_sets_org_name_key" — `newOrg()` (no member), `select map_items_seed($1)`, `insertSet(org, "Standard", "desk", "desk.single", null)` (not default), then `refusedWith(pool.query("select seat_sets_seed($1)"), "23505", "seat_sets_org_name_key")` and `refusedWith(addMember(pool, org), "23505", "seat_sets_org_name_key")`; afterwards the org still has 0 default sets and 0 members | AC3 |
| … › "the seed still creates Standard in a new org with only non-clashing sets" — `newOrg()`, `map_items_seed`, `insertSet(org, "Desks", ...)`, `seat_sets_seed` → exactly one default named Standard | AC2/AC3 boundary (`not exists` is about the default, not about any set) |
| Existing tests kept green: `seat-sets.db.test.ts:49-76` (one Standard, reseed no-op), `seat-sets-edit.db.test.ts`, `layout.db.test.ts:1251` (calls the seed), `seats.db.test.ts` | AC2, AC4 |
| `scripts/schema-check.mjs` › section 30: "30 seat_sets_guard_default_trg exists" (`pg_trigger` join `pg_class` where `relname = 'seat_sets'`, not internal); "30 default set delete refused (55000 seat_sets_default_kept)"; "30 default set un-default refused (55000 seat_sets_default_kept)"; "30 default set org move refused (55000 seat_sets_default_kept)"; "30 previous-image edit of the default (name, hidden=false) succeeds" (inside `tx(..., false)`); "30 non-default set delete succeeds" (insert + delete inside `tx(..., false)`); "30 member insert in an org with a renamed default adds no set" (org `newOrg30` via member insert, rename default, second member insert, count 1); "30 non-default Standard with no default: seed raises 23505 seat_sets_org_name_key" (fresh uuid org: `select map_items_seed($1)`, insert non-default Standard, `select seat_sets_seed($1)` inside one `tx`, so it rolls back); "30 previous-image member insert succeeds". Use the existing `tx`, `q`, `refused`, `rows` helpers (lines 320-351) and `A.org` where an org with a default is enough | AC1-AC4 |
| One-off scripted check (impl-log only, not committed): on the local compose DB, apply migrations up to `20261207150000`, create an org with a non-default "Standard" and no default (direct inserts after `map_items_seed`), run `pnpm migrate` → fails with "SIM-121: an org has members or seat sets but no default seat set", `seat_sets_seed` body unchanged, trigger absent; delete the fixture rows, re-run → applies | Migration pre-check (Q3), AC3 |

Edge cases from Domain focus: "Standard" variants are caught by the name index through `device_type_key` (the existing test `seat-sets.db.test.ts:139-143` shows "standard" clashes); empty/null: the guard compares `org_id` with `is distinct from`.

## Approach
1. Write the migration exactly as in *Data model / migration* (order: lock_timeout, pre-check, guard function,
   trigger, seed replace). R2: forward-only, expand-only, new file, `20261203120000_seat_sets.sql` untouched.
   README rules: close `do` with `end $$;`; no transaction-control statements.
2. Add the DB tests to `seat-sets.db.test.ts` (new `describe` after line 231). They need `pnpm test:db` with the local
   compose Postgres (`docker compose -f compose.dev.yml up -d`).
3. Document "had = has": with the guard, a default row can never disappear or move, so "the org has a default" equals
   "the org has had one" from this migration on; the pre-check proves it held before. No tombstone/marker column.
4. Add schema-check section 30 before `// extras` (line 2817). The section-1 check "later run applies seat_sets"
   (line 237) still holds (the new file name also contains `seat_sets`).
5. README bullet (append after line 197): "Seat sets hardening (SIM-121, `20261208120000_seat_sets_harden.sql`,
   LAY-07 phase 2, D107)": guard trigger and its error (55000, constraint `seat_sets_default_kept`); seed now inserts
   Standard only when the org has no default, conflict target = the partial default index, a name clash raises 23505
   `seat_sets_org_name_key` and fails the member insert; "has = had" argument; pre-check; no truncate guard; future
   purge must drop/disable the trigger; Forward-only, expand-only; Rollback note as in *Data model*.
6. Run Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, plus
   `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db` against the local DB (loop.config Prepare: tickets that
   change `db/migrations` run `pnpm schema:check`).

Rules: R2 (forward-only, expand then contract) — met, no contract step. R6 — unchanged; the guard and seed act per row
and per `p_org`, no cross-org read. R7 — no route change; 55000 is never reachable from an API path today (no delete or
default-change API). R1/R3 — not touched. R4 — no escape hatch, no truncate guard, no search_path pinning, no error
mapping in `pg-error.ts` (no app path can hit the new errors). R5 — tests above.

## Specialist input used
`consult-database-optimizer.md`:
- Adopted rec 1 (new forward-only migration, lock_timeout, `create or replace`, no rewrite).
- Adopted rec 2 (row-level guard, SQLSTATE 55000 like `audit_log`, constraint name in the error); extended to
  `org_id` changes of the default (same rule, one condition). Truncate trigger skipped (rec 2 "optional"; Q1).
- Adopted rec 3 in full (`not exists` + `on conflict (org_id) where is_default`, name index left out, "has = had", race
  note).
- Adopted rec 4 (pre-check `do` block), widened from "non-default Standard and no default" to "any org with members or
  sets and no default", because an org whose default was removed by hand would otherwise get Standard re-created, which
  the ticket title forbids.
- Adopted rec 5 (expand-only argument), rec 6 (test list), rec 7 (schema-check section + README + rollback note); the
  section goes after 29 rather than near line 1860, so it runs after every migration and does not shift sections 19-29.
- Risks: escape hatch noted only (R4); confirmed no DB test helper or schema-check step deletes seat sets
  (`src/test/db` only drops the whole database; schema-check section 29 deletes `map_items` of an org with no sets).

## Assumptions
- Migration timestamp `20261208120000` is later than the newest file (`20261207150000_map_items_chair_public.sql`). If
  another ticket in batch 2026-12-08-1 merges a migration first with a later timestamp, rename this file before merge
  (it is not applied anywhere yet).
- Hotspots: `scripts/schema-check.mjs` and `db/migrations/README.md` are appended to by every DB ticket; none of the
  open PLANNING tickets on the board (GAME-034, GAME-035, SIM-111.2, SIM-111.3) is a DB ticket, but SIM-111.3 (`api`)
  could add a schema-check section; expect a trivial rebase on the section number/end of file if so.
- No app code needs to change: no path deletes a seat set, changes `is_default` or `org_id` of a set (grep of `src/`).
- Size stays well under ~400 changed lines (migration ~50, tests ~110, schema-check ~110, README ~12).

## Blocking questions
Non-blocking for this batch: the plan is READY on the defaults below; Ming may override in the approval round.
- **Q1 Truncate.** Should `truncate seat_sets` also be refused (statement trigger, parity with `audit_log`)?
  Default: **no** — the ticket asks for delete and un-default; truncate already fails while any seat or seat set art
  references a set (FKs), and nothing in simap truncates. Can be a follow-up.
- **Q2 Clash behaviour.** When an org has a non-default "Standard" and no default, should the seed raise (the member
  insert, i.e. a first login or invitation, fails with a 500) or only skip with a notice? Default: **raise** (AC3 says
  not silent; the pre-check plus the guard make this state impossible to reach after the migration except by direct SQL).
- **Q3 Shared DB state.** The migration refuses to apply if any org has members or seat sets but no default set. Is
  Ming fine with the deploy failing loudly in that case (default: **yes**), and can Ming confirm before release that
  `select o.org_id from (select org_id from seat_sets union select org_id from members) o where not exists (select 1
  from seat_sets d where d.org_id = o.org_id and d.is_default)` returns no rows in the shared DB? (Agents never touch
  the shared Postgres.)

## Split proposal
None.
