## Consult: GAME-017 wardrobe items table (database-optimizer, read-only)

Everything below mirrors GAME-013 (`db/migrations/20261204180000_character_options.sql`). I ran no SQL.

### Findings
- **Precedent to copy:** the GAME-013 migration has these parts:
  - A seed-once marker table (`character_option_catalogs`, pk `org_id`).
  - Per-org tables with `unique (org_id, id)`, `builtin_key`, `hidden`, `sort` and `created_at`/`updated_at`.
  - `character_options_seed(p_org)`, which does `insert into the marker ... on conflict do nothing; if found then insert ... on conflict do nothing`.
  - A `members` AFTER INSERT trigger that calls it.
  - A backfill `select seed(o.org_id) from (union of org tables)`.
  - Reviewed PASS with no issues.
- **Starter items to seed:** `src/lib/sprites/wardrobe.ts` `BUNDLED_ITEMS` has 7 items: outfit `uniform-red`, `uniform-orange` (not recolourable) and `casual` (recolourable); headwear `peaked-cap` and `baseball-cap` (hairMode `trim`); face `glasses` and `sunglasses`. There are no seeded `top`-slot items yet. `item.id` is the permanent slug and the art key segment: `avatar.top.<id>` for top and outfit, `avatar.headwear.<id>`, `avatar.face.<id>`.
- **Hair mode type:** `HairMode = "full" | "trim" | "hidden"` (`src/lib/sprites/character.ts:23`). It applies to headwear only.
- **Look shape:** `CharacterLook` stores `top: {item: string|null, colour}`, `headwear: {item, hairMode}` and `face: string|null`. `item` is the bundled slug today.
- **`pixel_look_v2`:** it is a jsonb object with only a light check. The GAME-013 security review requires the API to validate every reference against the token's org (follow-ups 1 and 2).
- **Seeding gaps:**
  - GAME-013's backfill union misses orgs that have only projects, invitations or audit rows. The review suggested calling the seed on first read.
  - Use the same union plus `character_option_catalogs`.
  - A new `members` trigger also fires in name order with the others, so there is no deadlock risk as long as the marker locks are taken in a consistent order.

### Recommendations

**1. Migration.** Use a new file with a timestamp later than `20261204180000`. Re-check the newest timestamp on `origin/main` and on the track branch before choosing it. Put `set local lock_timeout = '5s';` at the top and add a header with the rollback note. The file is expand-only: new table, new marker, new function, new trigger and a backfill. Drop nothing and edit no applied migration (R2).

**2. Marker.** Create a separate `wardrobe_item_catalogs (org_id pk, seeded_at)`. Do not reuse `character_option_catalogs`: it is already filled for existing orgs, so `found` would be false and nothing would seed. A separate marker also lets Admins add items later without re-seeding.

**3. Table `wardrobe_items`:**
```
id uuid pk default gen_random_uuid()
org_id uuid not null
slot text not null            -- check in ('top','outfit','headwear','face')
builtin_key text null         -- bundled slug, e.g. 'casual'
art_ref text null             -- reserved for GAME-022 uploaded art
name text not null            -- check btrim(name)<>'' and char_length(name)<=40
hair_mode text null           -- check in ('full','trim','hidden')
recolourable boolean not null default false
hidden boolean not null default false
sort integer not null
created_at, updated_at timestamptz not null default now()
```
Constraints:
- `unique (org_id, id)`. This is needed for composite foreign keys later (GAME-018).
- Source check: exactly one of builtin or uploaded: `(builtin_key is not null)::int + (art_ref is not null)::int = 1`.
- Hair mode: `(slot = 'headwear') = (hair_mode is not null)`. Headwear always has a mode and no other slot has one.
- Recolour (OQ-98): `recolourable = false or slot in ('top','outfit')`.
- `builtin_key` format check: `^[a-z0-9]+(-[a-z0-9]+)*$`.

Decision for GAME-022: I would store the art reference as one nullable `art_ref` column now (or leave it for GAME-022 to add with `add column`, which is still expand-only). If you keep `art_ref` now, leave its format unconstrained beyond a length cap so GAME-022 does not need to change a check.

Indexes:
- Partial unique `(org_id, builtin_key) where builtin_key is not null`.
- Name unique per org: `unique (org_id, slot, device_type_key(name))`, the same helper the colours table uses (case and space insensitive). Per slot is my reading of "name uniqueness", since VIS-06 only states per-list for colours. Cross-slot would also be defensible; confirm (see Open questions).
- Read-path index `(org_id, slot, sort)`. The table is tiny per org (about 7 to a few dozen rows), so you could skip it, but it is cheap and matches the pattern. Any lookup by `id` must also filter `org_id` (R6).

**4. Seed.** `wardrobe_items_seed(p_org)` has the same shape as `character_options_seed`: marker insert, `if found`, inserts with `on conflict do nothing` and no target. Use literal tuples for the 7 items, all visible (OQ-100), with `sort` 0.. within each slot (or global order; pick one and test it). Add a members AFTER INSERT trigger `members_seed_wardrobe_items`, then run the backfill after the trigger exists. Mirror the data in a `src/lib/` seed module or reuse `BUNDLED_ITEMS`, and add a drift test (SQL tuples vs `BUNDLED_ITEMS`) as GAME-013 did. If you add hex literals no token guard is needed, since items have no colours.

**5. Referencing items from looks (GAME-018, no break to `pixel_look_v2`).**
- Keep the stored reference as the stable slug, not the row uuid: `{"top":{"item":"casual"}, "headwear":{"item":"peaked-cap"}, "face":"glasses"}`. That already matches `CharacterLook` and `builtin_key`.
- For uploaded items (GAME-022), the reference would be the row id as a string. The API resolves the reference to a row with `where org_id = $org and (builtin_key = $ref or id::text = $ref)`. Do not use a foreign key from the jsonb; it cannot have one.
- Do not add a column to `members` in this ticket. Adding new keys to the jsonb needs no migration, and the DB check stays `jsonb_typeof = 'object'`.
- Hiding never deletes (D107), so a worn item keeps resolving. An unknown reference draws the base layer.
- The API (GAME-018) must validate that a reference belongs to the token's org and is visible, or is already worn (422 otherwise).

**6. API (src/server/wardrobe, src/app/api/wardrobe-items).** Follow GAME-013's edit layer in `src/server/character-options/edit.ts` and its db test. Treat these as the checklist:
- Read: any member, scoped `where org_id = $org`, hidden rows included with a flag; the picker filters them out. Admin write: auth wrapper first (R7), then validation and domain refusals as 409/422.
- Audit rows per change (`wardrobe_item.update` / `.reorder`), once per real change. A repeated hide or show is a no-op with no audit (as `character_colour`).
- Rename, hide or show and reorder only. Slot, builtin key, hair mode and recolourable are immutable in this ticket, so there is no create endpoint until GAME-022.
- Hiding the last visible item of a slot: not required by VIS-06 (items are optional, the base layer always exists), so allow it. Confirm.

**7. Tests.**
- `pnpm test:db`: seed, hide, re-seed does not unhide or rename, org scope (another org's rows never returned), a previous-image member insert seeds, each constraint refusal with its SQLSTATE and constraint name.
- `scripts/schema-check.mjs`: a new stage like stage 21: backfill of every pre-existing org, idempotence, a hidden row surviving re-seed, constraint refusals, and an `org_id`-first unique key catalogue check. Stage 2's generic check requires every unique key to start with `org_id`.
- Unit tests for the validators, with the lib seed drift test.

### Risks
- **High path.** The migration is the gate, so Ming approves the plan.
- **Marker reuse.** Reusing the GAME-013 marker would silently seed nothing. Use a separate marker.
- **Timestamp ordering at track merge.** Re-check ordering when the track merges into `main` (A8 from GAME-013).
- **Name uniqueness scope.** The scope chosen constrains later uploads (GAME-022); a clash on an uploaded name must give 409, not a 500 from a raw 23505. Reuse `src/server/character-options/pg-error.ts` to map constraint names.
- **Cross-org references.** If the API does not check items against the org, one org's member can reference another org's uploaded item (security-review follow-up 1). Also, `id` alone must never be a lookup key (R6).
- **Metadata drift.** Items live in three places (SQL seed, `BUNDLED_ITEMS`, the sprite atlas). Without the drift test they diverge; also add a test that every seeded builtin key has atlas frames (`itemKeys`).
- **Late 401/403.** Because `apiFetch` re-sends once on 401/403, any auth refusal after a write would repeat the write (R7). Keep all auth checks in the wrapper.
- **Recolour semantics.** `recolourable` is the seeded flag; the real colour comes from the member's look (shirt colour for top and outfit, and pants colour for the outfit's pants part, OQ-98). No colour is stored on the item.

### Open questions
1. Name uniqueness: per slot (my recommendation) or across the org?
2. Is an `outfit` seed item with `recolourable = true` (`casual`) meant to take both shirt and pants colours? OQ-98 says yes. Confirm that the item row needs no separate "pants recolourable" flag.
3. Should `art_ref` be added now, or left for GAME-022 as a later `add column`? I prefer later (smaller migration), unless you want the source check enforced from day one.
4. Is it acceptable for an Admin to hide every item in a slot (no `last_option` rule)?
5. `sort`: per slot or global across the org? I recommend per slot, matching the "list per kind" colours pattern.

Files:
- /home/user/simap/work/tickets/GAME-017/ticket.md
- /home/user/simap/db/migrations/20261204180000_character_options.sql
- /home/user/simap/src/lib/sprites/wardrobe.ts
- /home/user/simap/src/lib/sprites/character.ts
- /home/user/simap/src/lib/character-options/seed.ts
- /home/user/simap/src/server/character-options/ (edit.ts, pg-error.ts, db tests)
- /home/user/simap/scripts/schema-check.mjs (stage 21, lines ~1874-2052)
- /home/user/simap/work/tickets/GAME-013/{plan,review,security-review}.md
- /home/user/simap/docs/spec-v1.md (VIS-06 at line 1352, OQ-98 at 1754, OQ-100 at 1762)
