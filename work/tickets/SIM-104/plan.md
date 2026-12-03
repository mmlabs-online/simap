Status: READY

# Plan — SIM-104: Seat set model and default "Standard" set per org

## Scope summary
- `docs/spec-v1.md` LAY-07 Phase 2 (lines 623-626), *Several sets per org*: "An expand-only migration seeds one
  "Standard" set per org (`desk.single` + `chair.office`, desk + chair) and points every existing seat at it; no map
  changes (OQ-87). Standard is the default and cannot be hidden. Sets are never deleted, only hidden".
- LAY-07 Phase 2 (lines 627-630), *A set*: "a name (unique in the org, case- and space-insensitive, at most 60
  characters), a mode — **desk and chair**, **desk only** or **chair only** — a desk item (catalog item of library group
  `desk` with the 2 × 1 footprint; required unless chair only) and a chair item (catalog item of group `chair`, 1 × 1;
  required unless desk only)".
- §4 SeatSet row (line 143): "org, name (unique, case- and space-insensitive), mode (...), desk item, chair item, art per
  direction ..., hidden (yes/no), default (yes/no) ... Every seat stores its set. Never deleted."
- OQ-79 (line 1410): "first slice = model + default set with no visible change". OQ-87 (line 1442): "nothing changes on
  any map; no Admin action needed". D107 (`work/decisions.md` line 114): Ming accepted every default of OQ-79 to OQ-88.
- CLAUDE.md R2 (forward-only, expand then contract, previous image keeps working), R6 (org_id on every table, every
  query scoped by the token's org).
- Not in this ticket: per-set art storage (SIM-111 is the db ticket for it), the desk group/size rule (app code,
  SIM-106), any API/UI/drawing (SIM-105 to SIM-108).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Migration applies forward-only on a DB with existing orgs and seats; `pnpm schema:check` passes. | `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap pnpm schema:check` is green, including the new checks "1 later run applies seat_sets" and the section 19 checks; the stage-1 old-data org (`oldRoomOrg`, seats made before the map items migration) is backfilled. `pnpm migrate:smoke` green. |
| 2 | Every org has exactly one default set named "Standard", mode desk + chair, `desk.single`, `chair.office`. | `seat-sets.db.test.ts` › "a new member seeds exactly one Standard default set"; schema-check "19 every seeded org has exactly one default Standard set (desk_chair, desk.single, chair.office)"; "19 a second default set refused (23505 seat_sets_org_default_key)". |
| 3 | Every existing seat references its org's Standard set; a seat can never reference another org's set (FK). | schema-check "19 seats made before the migration reference their org's Standard set" (old fixture seats + dev-seed seats); `seat-sets.db.test.ts` › "a seat cannot reference another org's set (23503 seats_seat_set_fkey)" and › "a seat inserted without a set gets its org's Standard set". |
| 4 | A desk-only set without a desk, or a chair-only set without a chair, is refused by the DB check. | `seat-sets.db.test.ts` › "mode/key check refuses ..." (23514 `seat_sets_keys_check`, all four bad shapes); schema-check "19 desk-only without desk / chair-only without chair refused (23514 seat_sets_keys_check)". |
| 5 | A new org seeded after the migration gets its Standard set. | `seat-sets.db.test.ts` › "a new member seeds exactly one Standard default set" (via `getOrCreateMember`, the first-visit path) and › "a second member and a reseed add no set"; schema-check "19 an org created after the migration gets Standard". |
| 6 | The previous image keeps working against the migrated schema (expand only). | No app code path changes (this ticket only adds an unwired read helper), so the full existing `pnpm test:db` suite running against the migrated schema is the previous image's SQL; plus schema-check "19 previous-image seat insert (no seat_set_id) succeeds and gets Standard" and "19 previous-image member insert succeeds". Reviewer confirms the migration has no drop/rename/retype/not-null. |

## Ming verification after merge
- After the release migrates production: optionally run (read-only)
  `select count(*) from seats where seat_set_id is null;` → expect 0, and
  `select count(*) from map_item_catalogs c where not exists (select 1 from seat_sets s where s.org_id = c.org_id and s.is_default);` → expect 0.
- Open one real room map: it looks exactly as before (no visible change, OQ-87).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261203120000_seat_sets.sql` | Create: table, seat column, seed function, two triggers, backfill (see Data model). | AC 1-6. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Add a "Seat sets (SIM-104 ...)" bullet at the end of "Schema (v1)" (after the room disable bullet, line 118), with rollback note. | Migration convention (README line 10 + every prior bullet). | No |
| `src/lib/seat-sets/types.ts` | Create: `SEAT_SET_MODES = ["desk_chair","desk","chair"] as const`, `SeatSetMode`, `SEAT_SET_LIMITS = { name: 60, list: 200 }`, `SeatSetDto`. | Read helper DTO; shared with SIM-106/107 later (R1: DTO types in lib). | No |
| `src/server/seat-sets/seat-sets.ts` | Create: `import "server-only"`; `listSeatSets(db, scope)` via `orgQuery`. Not wired to any route. | Ticket scope "Server read helper for an org's sets (org-scoped)". | No (not `auth*`, not `http/**`) |
| `src/server/seat-sets/seat-sets.test.ts` | Create: unit tests (fake client) + SQL/TS constant sync. | R5. | No |
| `src/server/seat-sets/seat-sets.db.test.ts` | Create: DB integration tests. | Ticket test plan "DB: `pnpm test:db` cases for seed, FK scoping and the check constraint". | No |
| `scripts/schema-check.mjs` | Add `"seat_sets"` to `counts()` (line 219-234); add "1 later run applies seat_sets" after line 188; add a new section `// 19 seat sets (SIM-104)` after section 18 (after line 1691, before `// extras`). | AC 1 ("`pnpm schema:check` passes" must cover the new schema), AC 3, AC 6. | No |

Not touched (decided below): `src/server/map-items/**` (the ticket's technical notes name it for seeding; the chosen design
seeds in SQL without redefining `map_items_seed`, so no change there), `src/server/seats/seats.ts`,
`src/server/layout/save.ts`, `db/seeder.js`, `src/test/db/fixtures.ts`, `src/server/map-items/sql-sync.test.ts`.

## Data model / migration
File `db/migrations/20261203120000_seat_sets.sql` (one transaction, the runner adds it; no `begin`/`commit`). Header
comment: SIM-104 / D107 / LAY-07 phase 2, expand-only. **Do not write the text `function map_items_seed` anywhere in this
file, not even in a comment**: `src/server/map-items/sql-sync.test.ts:11-16` picks the newest file matching
`/function map_items_seed/` and compares its rows to `LIBRARY_ITEMS`. `perform map_items_seed(...)` is fine.

0. `set local lock_timeout = '5s';` (as `20261201150000_room_disable.sql:2`).

1. **Table `seat_sets`**
   | Column | Type | Null | Default |
   |---|---|---|---|
   | `id` | uuid | not null | `gen_random_uuid()` |
   | `org_id` | uuid | not null | — |
   | `name` | text | not null | — |
   | `mode` | text | not null | — |
   | `desk_key` | text | null | — |
   | `chair_key` | text | null | — |
   | `hidden` | boolean | not null | `false` |
   | `is_default` | boolean | not null | `false` |
   | `created_at` | timestamptz | not null | `now()` |
   | `updated_at` | timestamptz | not null | `now()` |

   Constraints (explicit names):
   - `seat_sets_pkey primary key (id)`; `seat_sets_org_id_key unique (org_id, id)` (composite FK target).
   - `seat_sets_name_check check (btrim(name) <> '' and char_length(name) <= 60)` (same as `map_items_name_check`).
   - `seat_sets_mode_check check (mode in ('desk_chair', 'desk', 'chair'))`.
   - `seat_sets_keys_check check ((desk_key is not null) = (mode <> 'chair') and (chair_key is not null) = (mode <> 'desk'))`
     — strict both ways: desk_chair needs both, desk needs desk and no chair, chair needs chair and no desk.
   - `seat_sets_default_not_hidden_check check (not (is_default and hidden))` (spec: Standard "cannot be hidden").
   - `seat_sets_desk_fkey foreign key (org_id, desk_key) references map_items (org_id, builtin_key) on delete restrict`;
     `seat_sets_chair_fkey` likewise on `chair_key`. MATCH SIMPLE: a null key skips the FK (single-mode sets).
   Indexes:
   - `create unique index seat_sets_org_name_key on seat_sets (org_id, device_type_key(name));` (case/space-insensitive,
     Vietnamese capitals folded, as `map_items_org_name_key`).
   - `create unique index seat_sets_org_default_key on seat_sets (org_id) where is_default;` (exactly one default per org).

2. **Seat link**
   - `alter table seats add column seat_set_id uuid null;`
   - `alter table seats add constraint seats_seat_set_fkey foreign key (org_id, seat_set_id) references seat_sets (org_id, id) on delete restrict;`
   - `create index seats_org_seat_set_idx on seats (org_id, seat_set_id);` (in-use counts in SIM-106).
   - No NOT NULL (that is a later contract migration, once the previous image is retired).

3. **Seed function** (idempotent, one code path for backfill and new orgs):
   ```sql
   create function seat_sets_seed(p_org uuid) returns void language plpgsql as $$
   begin
     perform map_items_seed(p_org);  -- FK targets exist (no-op for a seeded org)
     insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default)
       values (p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office', true)
       on conflict do nothing;
   end $$;
   ```
   `on conflict do nothing` (no target) covers the partial default index and the name index, so a rerun never
   duplicates; the speculative insert hits the conflict before any FK check.

4. **New orgs** — trigger on `members` (every path that creates a member: first visit, invitations, sync, dev seeder,
   previous image):
   ```sql
   create function members_seed_seat_sets() returns trigger language plpgsql as $$
   begin
     perform seat_sets_seed(new.org_id);
     return null;
   end $$;
   create trigger members_seed_seat_sets_trg after insert on members
     for each row execute function members_seed_seat_sets();
   ```
   (Fires after `members_seed_map_items_trg` by name order; the seed calls `map_items_seed` itself anyway.)

5. **New seats** — before-insert trigger that fills a null set with the org's default:
   ```sql
   create function seats_default_seat_set() returns trigger language plpgsql as $$
   begin
     select s.id into new.seat_set_id from seat_sets s where s.org_id = new.org_id and s.is_default;
     return new;
   end $$;
   create trigger seats_default_seat_set_trg before insert on seats
     for each row when (new.seat_set_id is null) execute function seats_default_seat_set();
   ```
   Lookup only, never seeds: an org with no default (only possible in tests that insert seats without a member) keeps
   `null`, which the nullable column allows. An explicit `seat_set_id` (SIM-105 onward) is never overwritten.

6. **Backfill** (after steps 4-5, so the `create trigger` locks on `members` and `seats` make concurrent inserts from
   the previous image wait until commit and then fire the triggers; any row committed earlier is visible to these
   read-committed statements — this closes the race in the architect's Finding 5 without locking `map_item_catalogs`):
   ```sql
   select seat_sets_seed(o.org_id)
     from (select org_id from map_item_catalogs
           union select org_id from members
           union select org_id from seats) o;
   update seats s set seat_set_id = d.id
     from seat_sets d
    where d.org_id = s.org_id and d.is_default and s.seat_set_id is null;
   ```
   The update touches only `seat_set_id`: `seats_primary_owner_trg` (`init.sql:268-271`, update of `occupant_id`) and
   `seats_occupant_room_enabled_trg` (`room_disable.sql:21-24`, update of `occupant_id, room_id`) do not fire. Verified.

**Downgrade / rollback:** forward-only (no down file). Rollback = previous image: it never reads `seat_sets` or
`seats.seat_set_id`; its seat inserts still get Standard through the before-insert trigger and its member inserts seed
Standard through the members trigger. Dropping the objects would be a later, separate migration (not planned).

README bullet (append after line 118), content: table, constraints, the two triggers, the seed function, the backfill,
"no NOT NULL yet (contract later)", "desk group / 2×1 and chair group / 1×1 are checked in app code (SIM-106), not in
the DB", the rollback note above, and "do not redefine `map_items_seed` for seat sets: `seat_sets_seed` wraps it".

## API contract
None (no endpoint; the read helper is unwired until SIM-106).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/server/seat-sets/seat-sets.db.test.ts` › a new member seeds exactly one Standard default set (desk_chair, desk.single, chair.office, not hidden) | AC 2, AC 5 (use `getOrCreateMember` as in `map-items.db.test.ts:43-54`) |
| › a second member and `select seat_sets_seed($1)` add no set and do not change it | AC 2 idempotency |
| › a second default set in the same org refused (23505 `seat_sets_org_default_key`) | AC 2 |
| › mode/key check refuses desk-only without desk, chair-only without chair, desk_chair missing either key, desk-only with a chair (23514 `seat_sets_keys_check`); valid desk-only and chair-only rows accepted | AC 4 |
| › unknown mode refused (23514 `seat_sets_mode_check`); blank and 61-char name refused (23514 `seat_sets_name_check`); default + hidden refused (23514 `seat_sets_default_not_hidden_check`) | model rules |
| › name unique case/space-insensitively, Vietnamese: "Bàn đơn" accepted, then "  BÀN   ĐƠN " refused (23505 `seat_sets_org_name_key`); "standard" refused | Domain focus (diacritics) |
| › a set with a `desk_key` not in the org's map items refused (23503 `seat_sets_desk_fkey`); deleting `desk.single` from map_items while Standard uses it refused (23503) | FK to map_items |
| › a seat inserted without a set gets its org's Standard set (`addSeat` from fixtures) | AC 3 (new seats), AC 6 |
| › a seat cannot reference another org's set (23503 `seats_seat_set_fkey`), via insert and via update | AC 3, R6 |
| › an explicit `seat_set_id` on insert is kept (a second, non-default set of the same org) | trigger only fills null |
| › a seat in an org with no default set (no member) is inserted with `seat_set_id` null, no error | trigger lookup-only |
| › `listSeatSets` returns only the caller's org sets, default first, DTO fields mapped | read helper, R6 |
| `src/server/seat-sets/seat-sets.test.ts` › listSeatSets SQL filters `org_id = $1`, binds `scope.orgId` as `$1`, orders default first, limits to `SEAT_SET_LIMITS.list` | R6, unit |
| › maps a row (`desk_key`/`chair_key` null → `deskKey`/`chairKey` null, `is_default` → `isDefault`) | unit |
| › the migration's mode list and name length equal `SEAT_SET_MODES` / `SEAT_SET_LIMITS.name` (read the file as `sql-sync.test.ts:8-9` does) | SQL/TS sync |
| `scripts/schema-check.mjs` › "1 later run applies seat_sets" | AC 1 |
| › "19 every seeded org has exactly one default Standard set (desk_chair, desk.single, chair.office)" — over all `map_item_catalogs` orgs, including stage-1 `oldRoomOrg` and stage-2 `stage2Org` | AC 1, AC 2 |
| › "19 seats made before the migration reference their org's Standard set" — `oldSeatOk`, `oldSeatGone` and all seats of `A.org`/`B.org` | AC 3 |
| › "19 desk-only without desk / chair-only without chair refused (23514 seat_sets_keys_check)" | AC 4 |
| › "19 cross-org seat_set_id refused (23503 seats_seat_set_fkey)" | AC 3 |
| › "19 an org created after the migration gets Standard" (member insert in a fresh org) | AC 5 |
| › "19 previous-image seat insert (no seat_set_id) succeeds and gets Standard" (rolled back via `tx(fn, false)`) | AC 6 |
| `counts()` gains `"seat_sets"` → the existing "5 seed is idempotent" check also covers sets | seed idempotency |
| `src/server/map-items/sql-sync.test.ts` (unchanged) stays green | guard against accidental `map_items_seed` match |

## Approach
1. Write the migration exactly as in "Data model / migration" (order: lock timeout, table, seat column/FK/index,
   `seat_sets_seed`, members trigger, seats trigger, backfill). Keep `function map_items_seed` text out of the file.
2. Apply locally: `DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap pnpm migrate` (inline env only; never
   write a `.env` file), then `pnpm migrate:smoke`.
3. Add `src/lib/seat-sets/types.ts` (pure, no imports from server). DTO:
   `{ id: string; name: string; mode: SeatSetMode; deskKey: string | null; chairKey: string | null; hidden: boolean; isDefault: boolean }`.
4. Add `src/server/seat-sets/seat-sets.ts`, modelled on `src/server/map-items/map-items.ts:66-80`: first line
   `import "server-only"`; `listSeatSets(db: Query, scope: OrgScope): Promise<{ ok: true; value: { sets: SeatSetDto[] } }>`
   with `orgQuery` and SQL
   `select id, name, mode, desk_key, chair_key, hidden, is_default from seat_sets where org_id = $1 order by is_default desc, lower(name) collate "C", id limit ${SEAT_SET_LIMITS.list}`.
   Returns hidden sets too (the map draws seats of hidden sets, LAY-07 line 625); callers filter. No route imports it.
5. Write the unit and DB tests above; extend `scripts/schema-check.mjs` (counts, "1 later run", section 19).
6. README bullet.
7. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, and with the
   inline URL `pnpm test:db` and `pnpm schema:check`. Manual: `pnpm seed:dev` then `pnpm dev`, open a seeded room —
   unchanged (nothing reads `seat_set_id`).

Rules: R1 (server helper only under `src/server`, DTO in `src/lib`, `check:layers`), R2 (expand-only: new table, new
nullable column, new FK/index/functions/triggers; nothing dropped, renamed, retyped or made NOT NULL; applied migrations
untouched), R6 (`org_id not null`, composite org-scoped FKs and unique keys, `orgQuery` with `org_id = $1`), R3 (no
config), R5 (tests above), R7 (no route handler).

## Specialist input used
**Disagreement 1 — seeding new orgs.** Decision: **separate `seat_sets_seed(p_org)` + its own `members` after-insert
trigger** (database-optimizer Rec 1 "Seed function"/"Trigger"), **not** redefining `map_items_seed` (architect R3).
Reasons:
- The architect's own reason for redefining (Finding 2: a trigger on `map_item_catalogs` fires before `map_items` rows
  exist) does not apply: the new trigger is on `members`, and `seat_sets_seed` calls `map_items_seed` first, so the FK
  targets always exist regardless of trigger order.
- Redefining would copy 59 rows by hand (architect's own "High" risk) and couple every future map item migration to
  remembering the Standard insert; a separate function keeps `sql-sync.test.ts` and SIM-042-style migrations unaffected.
- Coverage is the same in practice: every org that can call the API has a `members` row (first visit creates it), and
  existing orgs are backfilled. The layout-save safety net (`save.ts:84`) only matters for an org with seats but no
  catalog, which the backfill union already covers; so no change to `save.ts` (database-optimizer Rec 2 rejected, keeps
  R4 scope).
- The race (architect Finding 5) is closed by creating the triggers before the backfill (see migration step 6), not by
  `lock table map_item_catalogs` (architect R4.1 not needed).

**Disagreement 2 — seats created after the migration.** Decision: **before-insert trigger** (architect R5a), not
app-only. Reasons:
- Spec §4 "Every seat stores its set" and AC 3 must hold for seats created by the previous image during the rollout,
  by `db/seeder.js:108`, `src/test/db/fixtures.ts:55` and `seats.ts:381`; app-only (R5b) leaves them null and forces a
  second backfill before the NOT NULL contract step.
- It needs no change to `seats.ts` (outside this ticket's file list and touching SIM-105's area).
- The trade-off (a hidden default) is bounded: it fills only a null value, never overrides an explicit set, and is
  documented in the README bullet so SIM-105 knows. Lookup-only (no seeding in the trigger) so tests that insert seats
  into member-less orgs keep working with `null`.

Other items:
- Adopted: table shape, `unique (org_id, id)`, strict keys check, name check + `device_type_key` unique index,
  default-not-hidden check, partial default index, `on delete restrict` FKs, seat index (both consults); mode spelling
  `desk_chair`/`desk`/`chair` (both consults agree; DTO in `src/lib` fixes it for SIM-106/107); read helper in
  `src/server/seat-sets/` with DTO in `src/lib/seat-sets/` (architect R6, optimizer Rec 3); schema-check additions
  (optimizer Rec 4); verification that update triggers on `seats` are column-limited (optimizer risk) — confirmed.
- Architect Finding 6 / Open question 2 (resize or hide `desk.single` while only a set uses it): resize is already
  impossible — `desk.single` is kind `seat`, so `fixedSize` is true (`src/lib/map-items/library.ts:40,57`) and
  `edit.ts:177-179` refuses 422 `item_fixed_size`; `chair.office` cannot be hidden (`edit.ts:180-182`). Hiding
  `desk.single` while a set uses it is a SIM-106 rule; noted as a follow-up, no change here.
- Architect Open question 3 / optimizer Open question 3 (per-set art storage): deferred — SIM-111 (db, plan-approval)
  owns it; not in this ticket's scope list.
- Optimizer Open question 4 (name uniqueness): yes, spec line 627 requires it.
- Optimizer optional sync test for `desk.single`/`chair.office` group and size: not added (LIBRARY_ITEMS sync already
  covers the seed rows; the group/size rule is SIM-106).

## Assumptions
- `desk.single` and `chair.office` exist in every seeded org's `map_items`: the app has no delete path for map items
  (no `delete from map_items` in `src/server/map-items/`), and only fixtures/tests delete rows by hand. If one were
  missing, the backfill raises 23503 and the migration aborts (fail loud, as SIM-042's name clash does) rather than
  leaving an org without Standard.
- The ticket's technical note names `src/server/map-items/**` for seeding; this plan seeds entirely in SQL, so that
  folder is not touched. This is a design choice, not a scope extension.
- No other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` (board line 208 is the only active row), so no hotspot.
  `scripts/schema-check.mjs` and `db/migrations/README.md` are shared by every DB ticket; SIM-111 will follow.
- Follow-ups for the orchestrator: (a) SIM-106 must refuse hiding a map item that a visible set uses (or define the
  rule), and treat set references in its `item_in_use` counts; (b) a later contract migration makes
  `seats.seat_set_id` NOT NULL after the previous image is retired; (c) the orchestrator may record the two design
  decisions above in `work/decisions.md`.
- Migration timestamp `20261203120000` is later than the newest migration (`20261202160000_push_subscriptions.sql`);
  if another migration lands first, the implementer picks a later timestamp.

## Blocking questions
None. (Both consult disagreements are decided above; Ming reviews them at the plan-approval gate.)

## Split proposal
None (about 400 changed lines including tests: migration ~110, README ~12, lib ~25, server ~40, unit ~60, db test
~150, schema-check ~90).
