# Consult: database-optimizer (GAME-013, 2026-12-04)

## Findings

Read-only consult for GAME-013. I did not run anything. I read the migrations, `scripts/schema-check.mjs` (grep only), `src/lib/sprites/avatar.ts`, `palette.ts`, and the VIS-06, POR-06 and OQ-100 spec text.

**Existing patterns to copy**
- `db/migrations/20261125200000_map_items.sql` is the seed pattern. It has a `map_item_catalogs(org_id pk, seeded_at)` marker table, and `map_items_seed(p_org)` inserts the marker `on conflict do nothing`, then `if found` inserts the rows.
  - The trigger is `after insert on members for each row`, calling `perform seed(new.org_id)`.
  - The backfill is `select seed(o.org_id) from (union of org_id from members, rooms, seats, devices, groups, ...)`.
  - The pk is `(org_id, builtin_key)`, with check constraints and a `device_type_key(name)` unique index on `(org_id, ...)`.
- `20261203120000_seat_sets.sql` is the most recent and closest model.
  - It sets `set local lock_timeout='5s'` and uses a surrogate `id uuid` plus `unique (org_id, id)` so that composite FKs can target it.
  - `hidden boolean not null default false` and `seat_sets_org_name_key` give hide and a unique name per org.
  - Its seed function calls `map_items_seed` first and then inserts with `on conflict do nothing`.
  - It adds a members insert trigger. The backfill runs after the triggers exist, so inserts from the previous image during rollout are covered. Its union includes `map_item_catalogs`.
- `20261126140000_members_pixel_look.sql`: `pixel_look jsonb null` with `members_pixel_look_check`.
  - The check requires an object with exactly the keys skin, hair, style and shirt, all numbers.
  - skin matches `^[0-3]$`, hair `^[0-5]$`, style `^[1-3]$`, shirt `^[0-6]$`.
  - Ramps are in `src/lib/sprites/avatar.ts`: `SKIN_RAMP` (4 hex values), `HAIR_RAMP` (6), `SHIRT_RAMP` (7), and `HAIR_STYLES = [1,2,3]`. They are append-only.
  - `palette.ts` has no option lists, only the grey `INDEX_COLOURS` and `rampFor(hex)`.
- There is no `orgs` table. `org_id` is a bare uuid everywhere (`map_items` and `seat_sets` have no FK on it). "FK from org" therefore means a composite FK between the new tables, plus a per-org marker table. Do not invent an org FK.
- There is no RLS, no `grant` and no `create policy` anywhere in `db/`. Isolation is by `org_id` scoping in queries (R6).
- `scripts/schema-check.mjs` is numbered stages: "11" covers map_items constraints (`refused(await tx(...), "23514", "name")`), "13" covers pixel_look, and "19" covers seat sets (every seeded org has exactly one default).
- DB tests use `src/test/db/fixtures` (`testPool`, `newOrg`, `addMember`, `assertTestDb`) and a `refusedWith(promise, code, constraint)` helper. `src/server/seat-sets/seat-sets.db.test.ts` is the template. `src/server/members/pixel-look.db.test.ts` exists.

## Recommendations

**1. Table design**
Create one migration, for example `2026120x_character_options.sql`. Start with `set local lock_timeout='5s'`.

- `character_colours`
  - Columns: `id uuid default gen_random_uuid()`, `org_id uuid not null`, `kind text not null`, `builtin_key text null`, `name text not null`, `hex text not null`, `hidden boolean not null default false`, `sort integer not null`, `created_at`, `updated_at`.
  - Keys and checks: `primary key (id)`, `unique (org_id, id)`, and `kind in ('skin','hair','shirt','pants')`.
  - Name and colour checks: the name check `btrim(name)<>'' and char_length<=40` (spec says 40, not map_items' 60), and `hex ~ '^#[0-9a-f]{6}$'`. Store lowercase hex so the check can stay case-sensitive.
  - Unique indexes: `unique (org_id, kind, device_type_key(name))`, which covers the VIS-06 rule "unique within the list, case- and space-insensitive". Also `unique (org_id, kind, builtin_key) where builtin_key is not null`.
  - Folding "pants and shoes" into one kind `pants` follows spec ("four lists: skin, hair, shirt, pants and shoes"). Confirm shoes does not need a separate list.
- `character_hair_styles`
  - Columns: `id uuid`, `org_id`, `style_key smallint not null` (the art id 1..7), `name`, `hidden`, `sort`, plus timestamps.
  - Keys and checks: `unique (org_id, id)`, `unique (org_id, style_key)`, and `style_key between 1 and 7`.
  - Alternatively make the pk `(org_id, style_key)` as `map_items` does. Style has no uniqueness need beyond that, so the composite natural pk is simpler. Use the surrogate uuid only where later tickets need composite FK targets (members refs in v2 are jsonb, so there is no FK either way).
- `character_option_catalogs(org_id pk, seeded_at)`: the once-per-org marker, mirroring `map_item_catalogs`.
- No FK on `org_id` (matches the repo). The only FKs are internal (none needed in this ticket).
- `sort`: make it `integer not null`, with no unique constraint, because reorders would otherwise need deferred constraints. Seed with 10, 20, 30 gaps, or 0-based per list in ramp order. Use a stable tiebreak (`order by sort, name, id`) in readers.
- Stable ids versus an index mapping
  - Use stable ids (`builtin_key`) rather than relying on ramp position. Admins reorder and add rows, so the position changes.
  - Seed `builtin_key` as `skin.0..3`, `hair.0..5`, `shirt.0..6`, `pants.0..N`. This also lets the index form map to rows and keeps the seed idempotent.
  - Seed rows must be built from today's hex arrays, copied literally into the SQL (the migration cannot import TS). Add a unit test that compares the SQL literals with `SKIN_RAMP`, `HAIR_RAMP` and `SHIRT_RAMP`, so the two cannot drift.
  - Do not put shoes colours into the index mapping, because index looks have no pants layer.
- The pants and shoes starter list has no existing ramp, so the product needs to choose one. A neutral starter is about 6 to 8 entries (e.g. navy, grey, black, khaki...). Flag this in Open questions.

**2. Seed, trigger, backfill (idempotent)**
- `character_options_seed(p_org uuid)`
  - Insert into the catalogs marker `on conflict do nothing`, then `if found` insert the colours and the 7 hair styles, all `hidden=false` (OQ-100), each with `on conflict do nothing`.
  - The marker alone does not make it idempotent if an Admin deletes rows. Hidden-never-deleted covers that, so the marker pattern is fine.
- Trigger: `after insert on members for each row execute members_seed_character_options()`.
  - Do not edit `members_seed_map_items`. Add a separate trigger, as seat_sets did.
- Backfill: `select character_options_seed(o.org_id) from (select org_id from map_item_catalogs union select org_id from members union select org_id from seats ...) o;`
  - Run it after the trigger is created.
  - Include `members` and `map_item_catalogs`, and optionally `rooms`, to match the "every existing org" criterion. Test org coverage against every table that has org_id.
- Trigger firing order: Postgres fires triggers in name order, and all are `after insert`, so independence is what matters. Do not make the new seed depend on the other seeds.

**3. One-to-one mapping of index looks to rows**
- The mapping is deterministic: skin i → `builtin_key = 'skin.'||i`, hair i → `hair.i`, shirt i → `shirt.i`, style s → `style_key = s`. Styles 1 to 3 map to styles 1 to 3.
- Hair styles 4 to 7 have art only. They are seeded visible per OQ-100 and VIS-03 (6 or more styles). They are not reachable by the current `^[1-3]$` check until `pixel_look_v2` is used.
- `pants` has no index source. Index looks map to a default pants row, for example `pants.0`. Pin which row in the spec or the mapping table, so GAME-014's reader and the avatar agree.
- Deliver the mapping as a pure `src/lib/...` function with a Vitest unit test, as the ticket test plan says. The DB test asserts every index value 0..N resolves to exactly one seeded row per org.

**4. Expand-only safety**
- New tables, functions, triggers, and one nullable column. There are no drops, renames, retypes or defaults, and no table rewrite. `alter table members add column pixel_look_v2 jsonb null` is metadata-only, but it takes an ACCESS EXCLUSIVE lock briefly, so keep `lock_timeout`.
- The previous image never touches the new objects. Its inserts into `members` fire the new trigger, which is the intended safety net. The new trigger must therefore never fail an insert: `insert ... on conflict do nothing` only, no raise.
- Do not touch `members_pixel_look_check`, and do not widen the index ramps.
- The file should be additive and transactional (the migrator wraps one file in one transaction).
- The ticket has to mention that the High path gate requires Ming to approve the plan.

**5. `pixel_look_v2` jsonb**
- Add the nullable column and leave the shape unconstrained in the DB, or add only a light check: `pixel_look_v2 is null or jsonb_typeof(pixel_look_v2) = 'object'`.
- A detailed key check is not recommended. The shape will gain keys across GAME-014/017 (top, outfit, headwear, face). A strict check would force further migrations, and the spec says "an unknown reference draws the base layer" and "a reference to a hidden row still draws". References to option rows cannot be FKs inside jsonb anyway. The app validates in GAME-014, which is the real gate (422 `not_allowed`).
- A light object check is cheap and rejects arrays or scalars. It is safe to add later, but loosening one later needs another migration, while adding one is also a migration. So pick the object check now.

**6. Tests**
- `pnpm schema:check` (new stage, e.g. "20"):
  - Every seeded org has 4 skin, 6 hair, 7 shirt, N pants rows, 7 styles, all visible, with names matching the ramps and hex values equal to the arrays.
  - The seed is idempotent: run it twice and the counts do not change.
  - Rows an Admin changed (hidden, renamed, resorted) survive a second seed call.
  - A new member in a new org triggers the seed.
  - A backfilled org that existed before the migration is seeded. Reuse the staged-migrate approach used for stage 2 and stage 11 (apply the migrations up to the previous one, create the org, then apply this one).
  - Constraint refusals with SQLSTATE and constraint name: bad `kind`, bad hex, blank and 41-character name, duplicate name case- and space-insensitively within a kind (but allowed across kinds and across orgs), `style_key` 0 and 8, duplicate `builtin_key`.
  - `pixel_look_v2` accepts null and an object and refuses an array or a string. `pixel_look` is untouched, and the old check still refuses bad indexes.
- `*.db.test.ts` (e.g. `src/server/character-options/character-options.db.test.ts`, using `newOrg` / `addMember` / `testPool`):
  - seed on first member insert
  - hide keeps the row (update `hidden=true`) and re-seeding does not unhide it
  - org scope: org A's rows are absent from org B's queries, and the same name in two orgs is allowed
  - index looks map one-to-one per org (every index resolves to exactly one row in that org)
  - the previous image path: insert a member with only the old columns and confirm the seed fired
- The "last_option" refusal and the 422 rules belong to GAME-014 (the API) and are out of scope here. The DB cannot easily enforce "last visible option" without a trigger. Leave it to the API under a lock, and say so in the plan.

**7. RLS and grants**
- They do not apply. The repo uses neither, the app connects as a single `simap` role, and R6 isolation is by `org_id` in each query. New tables inherit the role's default privileges as the existing tables do. Do not add RLS here. Flag it only as a possible future hardening that would need its own decision. The `pnpm check:layers` guard and the `org_id` scoping in GAME-014 are what enforce isolation.

## Risks
- Drift between the SQL seed literals and `avatar.ts` ramps, mitigated by the unit test above.
- Seed trigger ordering and failure: a trigger error would break every member insert, including inserts from the previous image. Keep the function trivially safe.
- Reordering: with a non-unique `sort`, two rows can tie. Readers need a deterministic tiebreak.
- A large backfill cost is not a worry: about 25 rows per org.
- If `kind='pants'` merges shoes, a later split would need a migration. Decide now.
- Names: seeded names (e.g. "Skin 1" or "Light") are user-visible. They are seed data that Admins can rename, but they appear in the unique index, so a seeded name that collides with an Admin's pre-existing name cannot happen, since the seed runs before any Admin action.

## Open questions
1. Pants and shoes: one list, `pants`, or two? The spec says "pants and shoes colour" as a single list, but VIS-03 says "pants and shoes are their own layer". What are the starter entries and their hex values?
2. Seeded display names: use neutral names ("Skin 1", "Hair 3") or descriptive ones ("Brown")? Ming or the product owner should choose.
3. Which pants row do index looks map to (the default)? And should the derived look (`avatarFor(members.id)`) pick pants, i.e. OQ-96 (answered as default)?
4. Hair styles 4 to 7: confirm the exact built-in count (6 or 7) and names. The ticket text says "built-in hair styles", but the art is 1 to 7.
5. Surrogate uuid or natural key pk for the colour and style tables? I recommend a uuid `id` plus `unique (org_id, id)` for colours (renamable, extensible) and `(org_id, style_key)` for styles. If GAME-014 wants uniform references in `pixel_look_v2`, use ids for both.
6. The migration filename timestamp must sort after `20261203150000_notifications.sql`. Also check that `feature/change-game-ui` has no newer migration that would clash.
