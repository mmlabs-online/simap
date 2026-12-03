# Consult — database-optimizer (SIM-104)

**Findings**

- **Migration conventions** (`db/migrations/README.md`):
  - File name is `YYYYMMDDHHMMSS_snake.sql`, forward-only, one transaction per file. No `begin`/`commit`, no `create index concurrently`, no `grant`.
  - Every table has `org_id uuid not null`. Every FK target has `unique (org_id, id)`, and every FK is composite `(org_id, x)`.
  - Constraints and indexes get explicit names (`<table>_<cols>_key|_fkey|_check|_idx`). Enums are `text` plus a named check. Ids are `uuid default gen_random_uuid()`.
  - `end $$;` closes `do` blocks.
  - Each migration adds a README bullet under "Schema (v1)", including a rollback note.
- **`seats`** (init.sql:79-106) has `seats_org_id_key unique (org_id, id)` and FKs to rooms, members, groups and projects. It also has `sprite_key` and `seats_map_item_fkey (org_id, sprite_key) -> map_items (org_id, builtin_key)`.
- **`map_items`** has primary key `(org_id, builtin_key)`, which is the composite FK target for `desk_key` and `chair_key`. Its `builtin_key` regex is `^[a-z0-9]+(\.[a-z0-9]+)*$`. `desk.single` is group `desk`, 2x1. `chair.office` is group `chair`, 1x1. Both are in the seed.
- **How orgs and map items are seeded.** Seeding is entirely SQL, with no TS seeding code under `src/server/map-items`.
  - `map_items_seed(p_org)` is idempotent through `map_item_catalogs`. It is last redefined in `20261126120000_map_items_new_builtin.sql`.
  - The `members` AFTER INSERT trigger `members_seed_map_items_trg` calls it. `src/server/layout/save.ts:84` also calls it as a safety net. The tests call it directly (`layout.db.test.ts:34`).
  - The dev seeder inserts members, so the trigger fires.
  - Pre-existing orgs were found from `members ∪ rooms ∪ seats ∪ devices ∪ groups ∪ device_type_catalogs`. `map_item_catalogs` is the authoritative list of seeded orgs.
- **Trap in `src/server/map-items/sql-sync.test.ts`.** It takes the newest migration containing `function map_items_seed`, regex-parses its `(p_org, 'key', 'name', 'group', w, h)` rows, and requires them to equal `LIBRARY_ITEMS`.
  - If SIM-104 redefines `map_items_seed`, it must repeat all 59 rows, or this test fails.
  - Better not to redefine it (see Recommendations).
- **D107 (1)-(2).**
  - Standard is `desk.single` + `chair.office`. It is the default and cannot be hidden. Sets are hidden, never deleted.
  - Modes are desk+chair, desk only and chair only.
  - Desk is group `desk` and 2x1 only. Chair is group `chair` and 1x1.
  - The ticket's `item_in_use` and art-per-direction rules (D107 (6), (2)) are later tickets.
- **`pnpm schema:check`** (`scripts/schema-check.mjs`):
  - It runs the catalogue checks automatically: every table has `org_id not null`, every FK includes `org_id` on both sides, and every unique key leads with `org_id`. `seat_sets` must pass these.
  - It has a `counts()` list of tables (about line 216) that is compared across two seed runs. Add `seat_sets` to it.
  - Its stage-1 "old data" fixture (about lines 77-117) creates orgs and seats before the later migrations run. This is the natural place to assert that the backfill sets every old seat's `seat_set_id`.
  - Its "1 later run applies X" checks name specific migrations.
- **`pnpm test:db`** runs `*.db.test.ts` files (for example `map-items.db.test.ts`, `layout.db.test.ts`) against a throwaway DB.

**Recommendations**

1. Write `db/migrations/<ts>_seat_sets.sql` (the `<ts>` must be later than 20261202160000). It has these parts:
   - **Table.** `create table seat_sets (org_id uuid not null, id uuid default gen_random_uuid(), name text, mode text, desk_key text null, chair_key text null, hidden boolean default false, is_default boolean default false, created_at, updated_at)`. Constraints:
     - `seat_sets_pkey (id)`.
     - `seat_sets_org_id_key unique (org_id, id)`.
     - A name check like map_items (`btrim(name) <> ''`, length ≤ 60).
     - A name unique per org: `unique index (org_id, device_type_key(name))`, consistent with map_items.
     - A mode check, `mode in ('desk_chair','desk','chair')`.
     - `seat_sets_keys_check`: desk_chair requires both keys. desk requires desk_key and null chair_key. chair requires chair_key and null desk_key. Alternatively, desk and chair only require their own key and allow the other to stay set, but the strict form is cleaner.
     - `seat_sets_default_not_hidden_check check (not (is_default and hidden))`, from D107 "Standard cannot be hidden".
   - **Default-set uniqueness.** `create unique index seat_sets_org_default_key on seat_sets (org_id) where is_default`. This gives "exactly one default per org".
   - **Composite FKs.** `seat_sets_desk_fkey (org_id, desk_key) -> map_items (org_id, builtin_key)` and `seat_sets_chair_fkey` likewise, both `on delete restrict`. With MATCH SIMPLE, a null key skips the FK, which is correct for single-mode sets.
   - **Seat column.** `alter table seats add column seat_set_id uuid null`, and `seats_seat_set_fkey foreign key (org_id, seat_set_id) references seat_sets (org_id, id) on delete restrict`. Add the index `seats_org_seat_set_idx on seats (org_id, seat_set_id)`. The FK has no index otherwise, and SIM-106 needs the in-use count.
   - **Seed function.** `seat_sets_seed(p_org uuid)`:
     - It calls `map_items_seed(p_org)` first. This is idempotent and guarantees the FK targets exist.
     - It then does `insert into seat_sets (org_id, name, mode, desk_key, chair_key, is_default) values (p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office', true) on conflict do nothing`. Because of the default-set partial unique index, this is safe on a rerun. The `on conflict` also needs to tolerate a clash on the name index.
   - **Trigger.** Add a new trigger on `members` AFTER INSERT, named so it sorts after `members_seed_map_items_trg` (triggers fire alphabetically), for example `members_seed_seat_sets_trg`. Do not redefine `map_items_seed`, which keeps `sql-sync.test.ts` green and the migration small.
   - **Backfill step 1.** `select seat_sets_seed(org_id) from map_item_catalogs`. Also cover the orgs in `seats`, which are normally already in the catalog, by using the same union as the earlier migration.
   - **Backfill step 2.** `update seats s set seat_set_id = ss.id from seat_sets ss where ss.org_id = s.org_id and ss.is_default and s.seat_set_id is null`.
     - It runs in one transaction. Expect a table-wide row lock on `seats`; it is fine at this size.
     - Row count is unknown. The migration is a single transaction, and an updated seat fires `seats_occupant_room_enabled` (SIM-087 trigger). If that trigger is `before insert or update of occupant_id`, it is not fired; verify this.
   - Add a README "Schema (v1)" bullet with a rollback note: the previous image ignores the table and column, and new seats it inserts have a null `seat_set_id`.
2. **Orgs seeded only via the layout-save safety net** (no members yet) will not get Standard from the members trigger. The nullable `seats.seat_set_id` tolerates this. For completeness, have `seat_sets_seed` run wherever `map_items_seed` is called outside the trigger (`src/server/layout/save.ts:84` and the `layout.db.test.ts` helper). Alternatively, let the server read helper call `select seat_sets_seed($1)` lazily (idempotent). Pick one and record it in the plan. A change in `save.ts` is a small scope extension; flag it under R4.
3. **Server helper** `src/server/seat-sets/seat-sets.ts` (`import "server-only"`). `listSeatSets(db, orgId)` selects explicit columns `where org_id = $1 order by is_default desc, device_type_key(name)`, and maps rows to a DTO type in `src/lib`.
   - The `org` comes from the verified token, per R6.
   - It lives under `src/server`, so there is no API yet.
   - Add a unit test with a fake pg client, in the style of `map-items/edit.test.ts` that asserts SQL shape.
4. **Tests.**
   - **New `src/server/seat-sets/seat-sets.db.test.ts`** (modelled on `map-items.db.test.ts`):
     - Standard exists exactly once per org after a member insert.
     - The default partial unique index refuses a second default.
     - desk-only with a null `desk_key` is refused (`23514`, `seat_sets_keys_check`), and chair-only with a null `chair_key` likewise.
     - A seat cannot reference another org's set (`23503`, `seats_seat_set_fkey`).
     - A set cannot reference a `desk_key` that is missing from the org's `map_items` (`23503`).
     - Deleting a seed item such as `desk.single` while a set uses it is restricted.
     - Reseeding does not duplicate or restore.
   - **`scripts/schema-check.mjs`:**
     - Add `seat_sets` to `counts()`.
     - In the old-data fixture, assert that old seats have `seat_set_id` equal to the org's default after the migration, and that every org with members has one default.
     - Assert `seat_sets_keys_check` through `refused(...)`.
     - Assert that the previous-image compatibility `insert into seats` without `seat_set_id` still succeeds.
   - Keep `sql-sync.test.ts` unchanged. Optionally add a sync test that `desk.single`/`chair.office` in the seed match `LIBRARY_ITEMS` group and size.
5. Run `pnpm migrate:smoke`, `pnpm schema:check` and `pnpm test:db`. Also `pnpm test`, `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`.

**Risks**

- High path (migration), so the plan needs Ming's approval.
- The `seats` backfill update is one transaction on every seat. Triggers on `seats` (devices primary owner, SIM-087 disabled-room trigger) could misfire on the update. Confirm that the trigger definitions are limited to `occupant_id` or a different column list.
- Redefining `map_items_seed` would couple this migration to `sql-sync.test.ts`; the recommended separate function avoids that.
- A new org seeded only through the layout-save safety net has no Standard set until `seat_sets_seed` is called there or lazily from the read helper. Because `seat_set_id` stays nullable, nothing breaks in the meantime.
- Name collision: an org whose admin already renamed an item or created a set named "Standard" is not possible yet, since sets are new. The name unique index can still clash only on reseeding, which `on conflict do nothing` covers.
- Contract phase (`seat_set_id not null`) is deliberately deferred to a later release, after the previous image is retired.

**Open questions**

1. Mode enum spelling: `desk_chair` / `desk` / `chair`, or `desk+chair`? Needs agreement with SIM-106/107; the DTO in `src/lib` must match.
2. Should the lazy-seed or `save.ts` hook for orgs without members be in this ticket? The recommendation is yes, in the minimal form.
3. Per-set art columns (D107 (2): "per-set art per direction with fallback to item art") are not in this ticket's scope list. Confirm they are left for a later migration, as `map_items` was designed with its art columns up front.
4. Does the product need a name uniqueness rule per org (case-insensitive, like map_items)? Assumed yes.

Files read: `work/tickets/SIM-104/ticket.md`, `work/decisions.md` (line 114), `db/migrations/README.md`, `db/migrations/20261125200000_map_items.sql`, `db/migrations/20261126120000_map_items_new_builtin.sql`, `db/migrations/20261120150000_init.sql` (seats), `scripts/schema-check.mjs`, `src/server/map-items/sql-sync.test.ts`.
