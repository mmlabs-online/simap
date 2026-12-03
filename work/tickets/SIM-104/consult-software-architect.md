# Consult — software-architect (SIM-104)

## SIM-104 consult (software architect): seat set model and the default "Standard" set

### Findings
1. **New orgs can only get Standard through `map_items_seed`.** That function is the single hook for new orgs: the `members` insert trigger calls it, and so does the layout save in `src/server/layout/save.ts:84`. Its inserts run only inside `if found` on the `map_item_catalogs` marker, so they happen once per org. Existing orgs never run that branch again, which means the migration has to backfill them from `map_item_catalogs` (the pattern `20261126120000_map_items_new_builtin.sql` used). The Standard row has a foreign key to `map_items` (`desk.single`, `chair.office`), so it has to be inserted after those rows, in the same function.
2. **A trigger on the marker table would fail.** A trigger on `map_item_catalogs` fires before the `map_items` rows exist, so the foreign key would fail. Redefining `map_items_seed` with `create or replace` is the only simple, ordered option.
3. **`src/server/map-items/sql-sync.test.ts:11-16,47` constrains that redefinition.** The test takes the latest migration that contains `function map_items_seed` and requires its `(p_org, '…', '…', '…', n, n)` rows to equal `LIBRARY_ITEMS`. The new migration must therefore repeat all 59 rows exactly, in order. A seat set insert written as `(p_org, 'Standard', 'desk_chair', 'desk.single', 'chair.office')` does not match that regex, so the test stays valid.
4. **Seats created after the migration would have no set.** `src/server/seats/seats.ts:381` inserts with `(org_id, room_id, seq, code)`. So do the previous image, `db/seeder.js:108`, `src/test/db/fixtures.ts:55` and `scripts/schema-check.mjs`. With only a nullable column, every seat created after the migration gets `seat_set_id = null`. This breaks spec §4 "Every seat stores its set", and the later NOT NULL step would need another backfill.
5. **Small race during the migration.** The migration runs in one transaction (`db/migrations/README.md:8`). If the previous image seeds a new org while it runs, that org's marker may not be visible to the backfill, and the org commits with the old function body and no Standard.
6. **A new, unguarded reference to `desk.single`.** `src/server/map-items/edit.ts:113-121` refuses a resize only when fixtures or seats use the key. Once Standard references `desk.single`, an Admin in an org with no placed seats can still resize it away from 2 × 1. That breaks the set rule (OQ-82) through a path this ticket opens. Hiding the catalog item has the same question.
7. **The desk/chair group cannot be a DB check.** `map_items.group_name` is Admin-editable, so "group `desk`/`chair`" must mean the library group in `LIBRARY_ITEMS`, checked in app code (SIM-106). The DB can only enforce the mode/key rule, which matches AC 4.
8. **`seats.sprite_key` and `seats.seat_set_id` both point at the desk.** They agree for Standard. Nothing should read `seat_set_id` for drawing in this ticket (no visible change).

### Recommendations
- **R1, `seat_sets` table (AC 2, 3, 4; R6):**
  - Key: `id uuid default gen_random_uuid()`, `org_id`, `unique (org_id, id)` as the composite foreign key target.
  - `mode text check (mode in ('desk_chair','desk','chair'))`.
  - Mode/key check:
    ```sql
    (mode = 'chair') = (desk_key is null) and (mode = 'desk') = (chair_key is null)
    ```
    This is strict both ways (no stray chair on a desk-only set), so readers have one meaning.
  - Name: `btrim(name) <> '' and char_length(name) <= 60`, plus a unique index on `(org_id, device_type_key(name))`, as `map_items` does.
  - `check (not (is_default and hidden))`.
  - Partial unique index on `(org_id) where is_default`, so there is exactly one default per org.
  - Foreign keys `(org_id, desk_key)` and `(org_id, chair_key)` to `map_items` with `on delete restrict`.
  - `created_at` and `updated_at`.
- **R2, seat link (AC 3):** `seats.seat_set_id uuid null` with a foreign key `(org_id, seat_set_id)` to `seat_sets (org_id, id)` with `on delete restrict`, plus an index on `(org_id, seat_set_id)` (later in-use counts need it).
- **R3, seeding new orgs (AC 5):** in a new migration, `create or replace function map_items_seed` with the same signature, the exact 59 rows, and a Standard insert after them inside `if found`. A small `seat_sets_seed(p_org)` (idempotent, `on conflict (org_id) where is_default do nothing`) keeps the backfill and the function on one code path.
- **R4, migration order (AC 1, 6):**
  1. `lock table map_item_catalogs in share row exclusive mode` (closes the race in Finding 5).
  2. DDL.
  3. Redefine the function.
  4. `select seat_sets_seed(org_id) from map_item_catalogs`.
  5. `update seats s set seat_set_id = d.id from seat_sets d where d.org_id = s.org_id and d.is_default`.
  - Step 1 of `20261125200000_map_items.sql` already gave every org with seats a catalog, so this covers all existing seats.
- **R5, keep new seats on Standard (AC 3, previous image). Two options:**
  - **(a) Recommended:** a `before insert` trigger on `seats` that sets `seat_set_id` to the org's default set when it is null. It covers the previous image, the seeder and the fixtures, and makes a later NOT NULL contract step safe. Trade-off: a hidden DB default that SIM-105 must know about.
  - **(b)** Set the column only in `seats.ts`. This is explicit, but seats from the previous image and test helpers stay null, so a re-backfill is needed before NOT NULL.
  - Either way, NOT NULL is a later contract migration, not part of this ticket.
- **R6, read helper (R1, R6):** `src/server/seat-sets/seat-sets.ts` with `import "server-only"`, `listSeatSets(c, scope)` via `orgQuery` (`where org_id = $1`), and a DTO type in `src/lib/seat-sets/`. Leave it unwired.
- **R7, tests (R5):**
  - `pnpm test:db`:
    - one Standard per org after a `members` insert;
    - backfill on an org that existed before the migration;
    - cross-org `seat_set_id` refused (23503);
    - mode check cases refused (23514);
    - a second default refused (23505);
    - default + hidden refused;
    - a seat inserted without a set gets Standard (if R5a).
  - Extend `scripts/schema-check.mjs` with the new table, constraints and column (AC 1).
  - Keep `sql-sync.test.ts` green.

### Risks
- **High:** a mistyped copy of the 59-row seed. The sql-sync test catches row drift, but not the `found` guard or a different order of the Standard insert. Review the function diff line by line against `20261126120000`.
- **Medium:** Finding 6. A resize or hide of `desk.single` or `chair.office` while only a set references it.
- **Low:** `layout.db.test.ts:99` (`select *` snapshots) and other `select *` tests now include `seat_set_id`. Before/after comparisons still match. Check for any fixed-column assertions.

### Open questions
1. **Seats created after the migration:** DB trigger (R5a) or app-only (R5b)? This decides whether the AC "every seat references Standard" still holds after the migration.
2. **Finding 6:** should this ticket extend the `item_in_use` resize check in `edit.ts:113` to count set references? That is outside the ticket's file list (R4). If not, it needs a follow-up before SIM-106. A set is not a room, so the 409 message ("how many rooms") also needs wording for this case.
3. **Per-set art (spec LAY-07 "Per-set art"):** should its storage go in now, as `map_items` did with its art columns, or in a later migration (I suggest a separate `seat_set_art` table there)? My recommendation: later, because it is outside R4 scope.

Files referenced: work/tickets/SIM-104/ticket.md, db/migrations/20261125200000_map_items.sql, db/migrations/20261126120000_map_items_new_builtin.sql, db/migrations/20261120150000_init.sql (seats, lines 79-107), src/server/map-items/sql-sync.test.ts, src/server/map-items/edit.ts (lines 104-127), src/server/seats/seats.ts (line 381), src/server/layout/save.ts (line 84), scripts/schema-check.mjs, docs/spec-v1.md (lines 143, 618-647, 1406-1449), work/decisions.md (line 114, D107).
