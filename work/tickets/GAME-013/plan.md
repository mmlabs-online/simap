Status: READY

# Plan — GAME-013: Character options model and seed

Track: GAME (D142). Branch `ticket/GAME-013` from `origin/feature/change-game-ui`; diff base
`origin/feature/change-game-ui`; one PR into `feature/change-game-ui`.
**Gate: plan-approval.** The ticket touches a High path (`db/migrations/**`, `**/*.sql`), so Ming approves this plan
before implementation starts. Assumptions A1–A7 below are the choices Ming confirms when he approves.

## Scope summary
- Spec VIS-06 (docs/spec-v1.md:1356-1358): "**Colours.** Four lists: skin, hair, shirt, pants and shoes. The Admin adds a
  colour (name at most 40 characters, unique within the list, case- and space-insensitive; colour input: OQ-97), renames,
  reorders, hides or shows it."
- VIS-06 (1359-1360): "**Hair styles.** The built-in styles (VIS-03). The Admin chooses which are offered (hide/show),
  their names and order. Hair styles are not uploaded."
- VIS-06 (1365-1367): "**Seed.** An expand-only migration seeds, per org, one option per entry of today's ramps (skin 4,
  hair 6, shirt 7), the built-in hair styles, a starter pants and shoes list and the bundled items (visibility: OQ-100).
  Existing stored looks map to the seeded rows; nothing changes on any map and no Admin action is needed."
  (The bundled items are GAME-016/017, out of scope here.)
- VIS-06 (1368-1370): "**Hidden, never deleted** (as D107). ... Hiding the last visible option of a colour list or of
  hair styles is refused (409 `last_option`)." (The 409 is enforced by the GAME-014 API, not by the DB.)
- VIS-06 (1372-1379), as amended by D143: "The reference form lives in a new nullable column `members.pixel_look_v2`
  (jsonb) ... `members.pixel_look` (index form) and its check stay untouched, so the previous image keeps reading and
  writing it (R2 expand). Reads use `pixel_look_v2` when set, else map the index form to the seeded rows. ... a
  reference to a hidden row still draws; an unknown reference draws the base layer."
- VIS-03 (1318-1320): "At least 6 built-in hair styles (today 3) (D136). Stored styles 1–3 map to three of them, so
  existing looks keep a style." and "Pants and shoes are their own layer from the start (D136)."
- POR-06 (814-816): the member picks "skin, hair colour, hair style, shirt colour, pants and shoes colour, ..."
  (one pants-and-shoes colour per member).
- OQ-100 / D143: "every seeded option and bundled item starts visible (Admins hide what they do not want)".
- OQ-96 / D143: the derived look picks from the org's visible options at draw time (GAME-018; this ticket only has to
  give it the rows).
- D136: "Options are hidden, never deleted (as D107), so stored looks keep rendering."
- D142: GAME track on `feature/change-game-ui`.
- CLAUDE.md R2 (forward-only, expand then contract, previous image keeps working) and R6 (every org table has
  `org_id`; queries scoped by the token's org).
- `db/migrations/README.md:15`: "every org table has `org_id NOT NULL`, and every unique key and foreign key includes
  `org_id`"; `:27`: "Ids are `uuid default gen_random_uuid()` ... Enums are `text` plus a named check."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Migration is forward-only and the previous image keeps working. | Diff review: the new file only creates tables, functions, triggers, one nullable column and one check; no drop/rename/retype/default, `pixel_look` and `members_pixel_look_check` untouched. `pnpm migrate` + `pnpm migrate:smoke` on a local DB exit 0. `pnpm schema:check` stage 13 (unchanged) still passes, plus stage 21 "previous-image member insert (old columns only) succeeds and seeds the org". `pnpm test:db` › character-options › "a member insert with only the old columns succeeds and seeds". |
| 2 | Every existing and new org gets the seed. | `pnpm schema:check` stage 21: every org in `members ∪ rooms ∪ seats ∪ devices ∪ groups ∪ device_type_catalogs ∪ map_item_catalogs` has a marker row and exactly 4 skin / 6 hair / 7 shirt / 6 pants rows and 7 styles, all visible, with the expected keys, names, hex and sort; includes `oldRoomOrg` (an org with only a room, created before this migration) and an org created after it by a member insert. `pnpm test:db` › "seeds a new org on its first member". |
| 3 | Index looks map to the seeded rows one-to-one. | `pnpm test` › `src/lib/character-options/seed.test.ts` (every index value maps to a distinct builtin key; pants → `pants.0`). `pnpm test` › `scripts/sprites/character-options-seed.test.ts` (SQL literals equal `SKIN_RAMP`/`HAIR_RAMP`/`SHIRT_RAMP`, pants starter list, styles equal `HAIR_STYLE_IDS`). `pnpm test:db` › "every index look resolves to exactly one seeded row in its org". |
| 4 | `pnpm schema:check` and `pnpm test:db` cover seed, hide and org scope. | Stage 21 checks (listed under Tests) and `src/server/character-options/character-options.db.test.ts` (seed, idempotent re-seed, hide survives re-seed, org scope, constraint refusals). Both commands exit 0 locally (Postgres 16 via docker); CI runs `pnpm test:db`. |
| 5 | Manual (ticket test plan): migrate a dev DB with existing looks. | Implementer records in impl-log: on a local DB at the previous migration, `pnpm seed:dev`, set a few `pixel_look` values, then `pnpm migrate`; the looks are unchanged and every seeded org has its options. |

## Ming verification after merge
None for the merge into `feature/change-game-ui` (that branch is not deployed). The migration runs in production
only when Ming merges the track into `main` and releases (his step); see A8 about the timestamp at that time.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261204180000_character_options.sql` (timestamp checked in step 1) | Create: 3 tables, `members.pixel_look_v2` + check, seed function, members trigger, backfill (see Data model). | AC 1-3, R2, R6 | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `src/lib/character-options/seed.ts` | Create (pure, lib): `COLOUR_KINDS`, `PANTS_STARTER`, `BUILTIN_HAIR_STYLES`, `SEED_COLOURS`, `SEED_HAIR_STYLES`, `DEFAULT_PANTS_KEY`, `indexLookKeys(look: PixelLook)`. Imports `@/lib/sprites/avatar` and the `PixelLook` type from `@/lib/sprites/pixel-look` only. | AC 3 (mapping table, ticket test plan "Unit"); GAME-014/018 read it. | No |
| `src/lib/character-options/seed.test.ts` | Create: mapping unit tests. | AC 3, R5 | No |
| `scripts/sprites/character-options-seed.test.ts` | Create: drift test SQL literals ↔ ramps / pants list / `HAIR_STYLE_IDS` (`scripts/sprites/metrocity.mjs`). Lives in `scripts/` so `src/lib` never imports `scripts/`. | AC 3; consult risk "drift" | No |
| `src/server/character-options/character-options.db.test.ts` | Create: DB integration tests (template: `src/server/seat-sets/seat-sets.db.test.ts:1-40`, fixtures `src/test/db/fixtures.ts`). Test file only; GAME-014 adds the server module next to it. | AC 2-4 | No (test file; matches `src/server/**` but not an `auth*` path) |
| `scripts/schema-check.mjs` | Modify: new stage `// 21 character options (GAME-013)` inserted after stage 20 (ends at line 1872, before `// extras` at 1874). | AC 1-4 | No |
| `db/migrations/README.md` | Modify: one "Character options (GAME-013, ...)" bullet at the end of `## Schema (v1)` (after line 137). | Repo convention: every migration is documented there. | No (`.md`, not `.sql`) |

No other file changes. `members_pixel_look_check`, `src/lib/sprites/avatar.ts`, `src/lib/sprites/pixel-look.ts`
and the seeder are not touched.

## Data model / migration
File `db/migrations/20261204180000_character_options.sql`. One transaction (the runner adds it; no `begin`/`commit`,
`db/migrations/README.md:8`). Header comment: ticket, spec, "expand-only", rollback note. First statement
`set local lock_timeout = '5s';` (as `20261203120000_seat_sets.sql:3`).

### Table `character_option_catalogs` (seed-once marker, as `map_item_catalogs`)
| Column | Type | Null | Default |
|---|---|---|---|
| `org_id` | uuid | not null | — (primary key `character_option_catalogs_pkey`) |
| `seeded_at` | timestamptz | not null | `now()` |

### Table `character_colours` (the four colour lists)
| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | not null | `gen_random_uuid()` | `character_colours_pkey primary key (id)` |
| `org_id` | uuid | not null | — | R6; no FK (orgs live in Identity) |
| `kind` | text | not null | — | `skin`, `hair`, `shirt`, `pants` (`pants` = the "pants and shoes" list, A1) |
| `builtin_key` | text | null | — | `<kind>.<n>` for seeded rows; null for Admin-added rows (GAME-014) |
| `name` | text | not null | — | |
| `hex` | text | not null | — | `#rrggbb`, lowercase (OQ-97) |
| `hidden` | boolean | not null | `false` | |
| `sort` | integer | not null | — | not unique (reorders need no deferred constraint); readers order by `sort, name, id` |
| `created_at` | timestamptz | not null | `now()` | |
| `updated_at` | timestamptz | not null | `now()` | |

Constraints and indexes:
- `character_colours_org_id_key unique (org_id, id)` (org-scoped FK target for later tickets, README:23-25).
- `character_colours_kind_check check (kind in ('skin', 'hair', 'shirt', 'pants'))`.
- `character_colours_name_check check (btrim(name) <> '' and char_length(name) <= 40)` (VIS-06: 40).
- `character_colours_hex_check check (hex ~ '^#[0-9a-f]{6}$')`.
- `character_colours_builtin_key_check check (builtin_key is null or builtin_key ~ ('^' || kind || '\.(0|[1-9][0-9]*)$'))`.
- `create unique index character_colours_org_kind_name_key on character_colours (org_id, kind, device_type_key(name));`
  (VIS-06 "unique within the list, case- and space-insensitive", same function as `seat_sets_org_name_key`; the same
  name is allowed in different lists and different orgs).
- `create unique index character_colours_org_builtin_key on character_colours (org_id, builtin_key) where builtin_key is not null;`

### Table `character_hair_styles`
| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | not null | `gen_random_uuid()` | `character_hair_styles_pkey primary key (id)` |
| `org_id` | uuid | not null | — | R6 |
| `style_key` | smallint | not null | — | the art id (`avatar.hair.<style_key>.*`) |
| `name` | text | not null | — | |
| `hidden` | boolean | not null | `false` | |
| `sort` | integer | not null | — | not unique |
| `created_at` | timestamptz | not null | `now()` | |
| `updated_at` | timestamptz | not null | `now()` | |

Constraints:
- `character_hair_styles_org_id_key unique (org_id, id)`.
- `character_hair_styles_org_style_key unique (org_id, style_key)`.
- `character_hair_styles_style_key_check check (style_key >= 1)` (A6: no upper bound, so new built-in art does not need
  a migration to widen a check; an unknown style draws the base layer per VIS-06).
- `character_hair_styles_name_check check (btrim(name) <> '' and char_length(name) <= 40)`.
- No name-uniqueness index for styles: VIS-06 states uniqueness only for colour lists (not invented here).

### Column on `members`
- `alter table members add column pixel_look_v2 jsonb null;` (no default: metadata-only).
- `alter table members add constraint members_pixel_look_v2_check check (pixel_look_v2 is null or jsonb_typeof(pixel_look_v2) = 'object');`
  Light object check only (A7). The keys are validated by the GAME-014/018 API (422 `not_allowed`).
  Every existing row is null, so the validating scan is trivial.

### Seed values (literal in the SQL; `sort` = 0-based position; all `hidden = false` per OQ-100)
| kind | builtin_key | name | hex | source |
|---|---|---|---|---|
| skin | skin.0 … skin.3 | Skin 1 … Skin 4 | `#f6d0b1` `#e8b48f` `#c98e66` `#8d5a3b` | `SKIN_RAMP`, `src/lib/sprites/avatar.ts:6` |
| hair | hair.0 … hair.5 | Hair 1 … Hair 6 | `#2b2118` `#5a3a22` `#b07a3a` `#1f2a44` `#a33b3b` `#3b2b4a` | `HAIR_RAMP`, avatar.ts:7-14 |
| shirt | shirt.0 … shirt.6 | Shirt 1 … Shirt 7 | `#e05d5d` `#3a7bd5` `#2fa36b` `#8e5bd6` `#f0a03c` `#3fb5b0` `#5a6b8c` | `SHIRT_RAMP`, avatar.ts:15-23 |
| pants | pants.0 | Pants 1 | `#247cc6` | today's MetroCity jeans mid tone (`JEANS[1]`, `scripts/sprites/metrocity.mjs:75`; style guide §5 "jeans ... of the default outfit"); **default for index looks** |
| pants | pants.1 | Pants 2 | `#353b45` | style guide §3 "PC" (charcoal) |
| pants | pants.2 | Pants 3 | `#8b95a7` | style guide §3 "Wall top" (grey) |
| pants | pants.3 | Pants 4 | `#c9a27a` | style guide §3 "Wood furniture" (khaki) |
| pants | pants.4 | Pants 5 | `#a5805c` | style guide §3 "Wood furniture dark" (brown) |
| pants | pants.5 | Pants 6 | `#236e6b` | style guide §3 "Chair dark" (dark teal) |

Hair styles: `style_key` 1 … 7, name `Style 1` … `Style 7`, `sort` 0 … 6, all visible (OQ-100; art for 1-7 exists in
`assets/art/sprite-map.json`, `HAIR_STYLE_IDS` in `scripts/sprites/metrocity.mjs`).

Per org: 23 colour rows + 7 style rows + 1 marker row.

### Seed function, trigger, backfill
```sql
create function character_options_seed(p_org uuid) returns void language plpgsql as $$
begin
  insert into character_option_catalogs (org_id) values (p_org) on conflict (org_id) do nothing;
  if found then
    insert into character_colours (org_id, kind, builtin_key, name, hex, sort) values
      (p_org, 'skin', 'skin.0', 'Skin 1', '#f6d0b1', 0),
      ... -- all 23 rows from the table above, one per line, in this exact tuple shape
    on conflict do nothing;
    insert into character_hair_styles (org_id, style_key, name, sort) values
      (p_org, 1, 'Style 1', 0), ... (p_org, 7, 'Style 7', 6)
    on conflict do nothing;
  end if;
end $$;

create function members_seed_character_options() returns trigger language plpgsql as $$
begin
  perform character_options_seed(new.org_id);
  return null;
end $$;
create trigger members_seed_character_options_trg after insert on members
  for each row execute function members_seed_character_options();

-- Backfill after the trigger exists, so member inserts from the previous image during the rollout are covered.
select character_options_seed(o.org_id)
  from (select org_id from members
        union select org_id from rooms
        union select org_id from seats
        union select org_id from devices
        union select org_id from groups
        union select org_id from device_type_catalogs
        union select org_id from map_item_catalogs) o;
```
- **The trigger never fails a member insert**, by construction: the marker insert and both row inserts are
  `on conflict do nothing` (no conflict target, so every unique index is covered), there is no `raise`, no lookup that
  can miss, no dependency on the other seed triggers (`members_seed_map_items_trg`, `members_seed_seat_sets_trg`), and
  every literal row satisfies every check (proved by stage 21 and the db test seeding real orgs). Two concurrent first
  members of one org serialise on the marker's primary key; the second sees the marker and does nothing.
  No `exception when others` handler (A9): it would hide a broken seed and leave an org without options silently.
- Seed-once marker semantics as `map_items_seed`: a second call never re-inserts or unhides anything.
  `character_options_seed` is callable later as a safety net (as the layout save calls `map_items_seed`).
- Locks: `alter table members` takes ACCESS EXCLUSIVE briefly; `create trigger` SHARE ROW EXCLUSIVE; covered by
  `lock_timeout = '5s'` (a timeout fails the migration cleanly; re-run).

### Downgrade / rollback
Forward-only, no down file (R2). Rollback = the previous image: it never reads the new tables or `pixel_look_v2`; its
member inserts fire the new trigger and get seeded (intended). A later contract migration (GAME-020) copies index looks
into `pixel_look_v2` and drops `pixel_look`.

### Index look → seeded row mapping (`src/lib/character-options/seed.ts`)
`indexLookKeys({ skin, hair, style, shirt })` returns
`{ skin: "skin." + skin, hair: "hair." + hair, shirt: "shirt." + shirt, pants: "pants.0", style }`
(colours resolve by `(org_id, builtin_key)`, the style by `(org_id, style_key)`). The mapping ignores `hidden`: a
hidden row still draws (VIS-06). Whether the map draws a pants layer for index looks is the reader's call
(GAME-016/018); today the jeans are part of the shirt layer, so `pants.0` uses the jeans colour and nothing changes.

## API contract
None (API is GAME-014).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/character-options/seed.test.ts` › "SEED_COLOURS has 4 skin, 6 hair, 7 shirt, 6 pants rows in ramp order with keys `<kind>.<i>`, names `<Kind> <i+1>`, sort i, lowercase #rrggbb" | AC 2-3 |
| › "skin/hair/shirt hex equal SKIN_RAMP/HAIR_RAMP/SHIRT_RAMP; names ≤ 40 chars and unique per kind" | AC 3 |
| › "SEED_HAIR_STYLES is 1..7, names Style 1..7, sort 0..6" | AC 2 |
| › "indexLookKeys maps every valid index look (all 4×6×3×7 combinations) to keys present in SEED_COLOURS / SEED_HAIR_STYLES; distinct indices give distinct keys; pants is `pants.0` (DEFAULT_PANTS_KEY)" | AC 3 |
| `scripts/sprites/character-options-seed.test.ts` › "the migration's colour tuples equal SEED_COLOURS" (reads the `.sql`, extracts `(p_org, '<kind>', '<key>', '<name>', '<hex>', <sort>)` tuples) | drift guard |
| › "the migration's hair style tuples equal SEED_HAIR_STYLES and BUILTIN_HAIR_STYLES equals HAIR_STYLE_IDS" | drift guard |
| `src/server/character-options/character-options.db.test.ts` › "seeds a new org on its first member: 23 colours, 7 styles, all visible" | AC 2 |
| › "a member insert with only the old columns succeeds and seeds" (plain `insert into members (org_id, sub, email, display_name)`) | AC 1 |
| › "re-seeding is a no-op: counts unchanged; a hidden, renamed and resorted row stays as the Admin left it" | AC 4 seed, hide |
| › "hide keeps the row (update hidden = true); it is still found by its builtin_key" | AC 4 hide |
| › "org scope: org A's query (`where org_id = $1`) returns only A's rows; the same name in two orgs and in two lists is allowed" | AC 4, R6 |
| › "every index look resolves to exactly one seeded row in its org" (for each `indexLookKeys` value, one row per org) | AC 3 |
| › "refusals: duplicate name case/space-insensitive in one list (23505 `character_colours_org_kind_name_key`), bad kind (23514 `character_colours_kind_check`), `#FFFFFF` / `#fff` (23514 `character_colours_hex_check`), blank and 41-char name (23514 `character_colours_name_check`), duplicate builtin_key (23505 `character_colours_org_builtin_key`), style 0 (23514 `character_hair_styles_style_key_check`), duplicate style (23505 `character_hair_styles_org_style_key`)" | AC 4 |
| › "pixel_look_v2 accepts null and an object, refuses `[]` and `\"x\"` (23514 `members_pixel_look_v2_check`); pixel_look untouched" | AC 1 |
| `scripts/schema-check.mjs` stage 21 › "21 every pre-existing org (union of org tables) and oldRoomOrg / stage2Org have a marker and the full seed (counts, keys, names, hex, sort, visible)" | AC 2 (backfill) |
| › "21 an org created after the migration by a member insert gets the seed; previous-image member insert succeeds" | AC 1-2 |
| › "21 seed is idempotent; a hidden row stays hidden after a second `character_options_seed`" | AC 4 |
| › "21 constraint refusals" (same list as the db test, SQLSTATE + constraint name via `refused`) | AC 4 |
| › "21 pixel_look_v2 null/object accepted, array/string refused; members_pixel_look_check unchanged (style 4 still refused)" | AC 1 |
| › "21 catalogue: both tables have `org_id not null` and `unique (org_id, id)`" (stage 2's generic R6 check also covers the new indexes) | R6 |

## Approach
1. **Timestamp.** `git fetch origin`, then `git ls-tree --name-only origin/main db/migrations` and
   `git ls-tree --name-only origin/feature/change-game-ui db/migrations`. In this checkout the newest is
   `20261203150000_notifications.sql`. Use `20261204180000_character_options.sql` if it sorts after the newest file on
   both branches; otherwise take the next whole hour after the newest one and use that name everywhere in this plan.
   Record both listings in impl-log. (The migrator refuses a pending migration older than the newest applied one,
   `db/migrator.js:73-76`.)
2. Write `src/lib/character-options/seed.ts` and its unit test (lib → lib only, R1).
3. Write the migration exactly as in Data model (colour tuples in the table order, one per line, so the drift test
   can parse them). R2: additive only; R6: `org_id not null` on both tables, every unique key starts with `org_id`.
4. Write `scripts/sprites/character-options-seed.test.ts`.
5. Add stage 21 to `scripts/schema-check.mjs` using the existing helpers (`rows`, `tx`, `q`, `refused`, `check`,
   `oldRoomOrg`, `stage2Org`, `A`, `B`, `m1`), modelled on stage 19 (lines 1698-1808).
6. Write the db test (pattern of `seat-sets.db.test.ts`: `testPool`, `assertTestDb`, `newOrg`, `addMember`, local
   `refusedWith`).
7. Add the README bullet (tables, seed-once marker, trigger, backfill union, `pixel_look_v2` object check, rollback
   note, "the 409 `last_option` rule is app code (GAME-014)").
8. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; with the local
   Postgres: `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check`, `pnpm test:db`; then the manual migrate of a
   seeded dev DB with existing looks (AC 5).

Rules: R1 (lib module is pure and imports only lib), R2 (expand-only, forward-only), R6 (`org_id` everywhere, keys
start with `org_id`, no cross-org FK possible), R3/R7 not affected (no config, no route), R4 (no API/UI/items), R5
(unit + DB tests).

## Specialist input used
`consult-database-optimizer.md`:
- Adopted: marker table + `if found` seed + `members` after-insert trigger + backfill after the trigger (§2); separate
  trigger, `map_items_seed` and `seat_sets_seed` untouched; `lock_timeout`; uuid `id` + `unique (org_id, id)` for
  colours; `device_type_key(name)` uniqueness per `(org_id, kind)`; 40-char name; lowercase hex check; `builtin_key`
  `<kind>.<n>`; non-unique `sort` with `sort, name, id` tiebreak; drift test against the ramps; light object check on
  `pixel_look_v2` (§5); stage 21 and the db test list (§6); no RLS/grants (§7, repo uses neither).
- Adapted: hair styles also get a uuid `id` (consult offered `(org_id, style_key)` pk) — repo id convention and uniform
  references in `pixel_look_v2` (A5). `style_key` check is `>= 1`, not `between 1 and 7` (A6). Backfill union also
  includes `devices`, `groups`, `device_type_catalogs` (as `map_items` step 1), so no org is missed.
- Adopted as out of scope: `last_option` refusal is GAME-014 (DB cannot enforce it without a trigger).
- Open questions 1-6 → A1-A8 below.

## Assumptions
For Ming to confirm when he approves the plan:
- **A1 Pants and shoes are one list** (`kind = 'pants'`). The spec answers it: VIS-06 "Four lists: skin, hair, shirt,
  pants and shoes" and POR-06 "pants and shoes colour" (one choice). "Their own layer" (VIS-03, D136) is about the art
  layer, not a separate colour list.
- **A2 Pants starter list** (6 rows, table above): `pants.0` = today's jeans `#247cc6`, then charcoal `#353b45`, grey
  `#8b95a7`, khaki `#c9a27a`, brown `#a5805c`, dark teal `#236e6b` from style guide §3.
- **A3 Neutral seeded names**: `Skin 1-4`, `Hair 1-6`, `Shirt 1-7`, `Pants 1-6`, `Style 1-7` (no names for skin tones;
  Admins rename in GAME-015).
- **A4 Default pants row for index looks is `pants.0`** (the jeans colour drawn today), so a later pants layer looks the
  same. The derived look (OQ-96, D143) picks from visible options at draw time in GAME-018.
- **A5 uuid ids** for both tables (`id uuid` + `unique (org_id, id)`), natural keys as extra unique keys
  (`(org_id, builtin_key)`, `(org_id, style_key)`).
- **A6 Hair styles 1-7 all seeded visible** (OQ-100); `style_key >= 1` without an upper bound. Index styles 1-3 map to
  style_key 1-3 (VIS-03); 4-7 become reachable only through `pixel_look_v2`.
- **A7 Light object check** on `pixel_look_v2` (`null` or a JSON object); key validation is the API's job.
- **A8 Timestamp across branches**: chosen per Approach step 1. If `main` gets a newer migration before the track is
  merged, the GAME migration files are renamed at track-merge time (they are applied nowhere but local dev databases,
  since `feature/change-game-ui` is not deployed); that is a track-merge task, not this ticket.
- **A9** The seed trigger has no `exception` handler (safety is by construction and tests; see Data model).
- Hotspots: no other GAME ticket is IN_PROGRESS/REVIEW/DONE. On `main`, SIM-093.6 (PLANNING, "members.tier snapshot")
  will add a migration and probably a schema-check stage and README bullet; expect a conflict in
  `scripts/schema-check.mjs` and `db/migrations/README.md` when the track merges into `main`, and possibly A8.
- Hex values are stored lowercase; the GAME-014 API lowercases `#RRGGBB` input before insert.

## Blocking questions
None.

## Split proposal
None. About 250 non-test lines (migration ~110, lib ~60, README ~10, schema-check stage ~150 of check code) plus
~200 lines of tests; one implement/review cycle, Size M as ticketed.
