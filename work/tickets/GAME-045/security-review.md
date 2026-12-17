# Security review — GAME-045

## Attempt 1

**Verdict: no 🔴 blockers and no 🟡 should-fix findings.** Every item on the checklist passes.

**Limitation:** I had no shell, so I could not run `git diff origin/main...HEAD` or any checks. I read the working-tree files and compared them with the GAME-037 migration (`20261216120000_wardrobe_pets.sql`), the GAME-017 migration (`20261204200000_wardrobe_items.sql`), `seedIfMissing`, and the GAME-037 security review. The reviewer's own check run has to confirm R5 (green checks).

### Findings

**🟢 1. R6 org scoping is correct in all three write paths.**
- **Seed function:** `wardrobe_pets_seed` (`db/migrations/20261217140000_wardrobe_pets_more.sql:9-26`) writes only to `p_org`. The marker update is `where org_id = p_org`, and all 7 rows carry `p_org`. The 4 starter rows are the same as `20261216120000_wardrobe_pets.sql:27-30`.
- **Backfill of orgs GAME-037 already marked** (`:28-33`): each inserted row takes its `org_id` from its own `character_option_catalogs` row (`k.org_id`). The cross join is only with the 3-row constant list, so no row can cross orgs. Orgs without the marker are skipped.
- **Unmarked orgs** (`:36-46`): the same org union as GAME-017 and GAME-037, with one call per org.
- **Unchanged callers:** `seedIfMissing` (`src/server/character-options/character-options.ts:72-83`) still binds `$1` from the verified scope through `orgQuery`. The members trigger still uses `new.org_id`.
- **Tests:**
  - DB test (`src/server/wardrobe/pets.db.test.ts:264-287`): after the backfill, org B cannot list A's new pet, cannot PATCH it (404), and cannot reorder with A's ids (422). A's edited snake survives.
  - DB test at `:289-313`: B's unlock of A's pet also returns 404.
  - `scripts/schema-check.mjs:6978-6985` asserts that no `(org_id, builtin_key)` pair is duplicated.

**🟢 2. Admin edits cannot be overwritten, and the migration is safe to re-run.**
- Both inserts use `on conflict do nothing` with no target, which covers the partial unique index `wardrobe_items_org_builtin_key (org_id, builtin_key)` (`20261204200000:40-41`).
- Neither the function nor the backfill has an `update` on `wardrobe_items`, so renamed, hidden, repriced or reordered rows stay as they are. Tests: `pets.db.test.ts:218-262` and `schema-check.mjs:6956-6976`.
- App code never deletes `wardrobe_items` rows (only tests do), so the backfill cannot bring back a pet an Admin removed. No delete path exists.

**🟢 3. The defaults match what Ming approved.**
- Price is 500, `hidden` defaults to false, and `recolourable = false`. This is D218 ("Pet có sẵn", 500 cookies).
- 500 is inside `wardrobe_items_price_check` (1..10000).
- The keys `butterfly`, `snake` and `snowman` match the widened `builtin_key` regex. `hair_mode` is null, which `slot_hair_mode_check` requires for a non-headwear slot.
- The art is in place: `src/lib/sprites/keys.json` has `pet.butterfly.*` and `pet.snowman.*` (snake, per `PET_IDS`), and `src/lib/sprites/wardrobe.ts:60-67`. So members cannot spend 500 cookies on a pet that draws nothing, apart from the previous-image rollout window the plan already accepts.

**🟢 4. No SECURITY DEFINER or search_path risk.**
- `wardrobe_pets_seed` is still a plain SECURITY INVOKER plpgsql function (`:9`). It runs with the `simap` role's own rights, the same as GAME-037, so the missing `set search_path` opens no privilege path.
- No grants or ownership change.
- The default PUBLIC EXECUTE grant is unchanged; it only matters if more database roles are added (see follow-ups).

**🟢 5. No secrets or credentials.**
- The migration, `src/lib/wardrobe/seed.ts`, the test and the schema-check stage contain only fixed names, keys and prices.
- Test emails use `@simap.example`. No env values.

**🟢 6. The trigger path still cannot raise on a member insert.** All 7 rows pass every check, and conflicts are swallowed. Lock order is unchanged: catalog marker row first, then `wardrobe_items`.

**💭 7. Nit: possible test flake in `src/server/wardrobe/pets.db.test.ts:54` (`runMigration`).** It runs the whole migration file, which backfills every org in the test database, not only the test's own org.
- Within this file the tests run in order, so it is fine.
- If `pnpm test:db` ever runs DB test files in parallel, a test in another file that resets `pets_seeded_at` or deletes pets mid-test could see 7 pets reappear at an unexpected moment.
- This is about test isolation only, not security. Optional fix: run the backfill `insert ... select` filtered to the test's org.

**💭 8. Nit: schema-check 46b only counts the new rows** (`scripts/schema-check.mjs:6963-6964`). For petMoreOrg it checks that there are 3 new rows, not their values. Optional: also check that the new rows have price 500, hidden false and recolourable false. The DB test at `pets.db.test.ts:232-233` already covers this.

### Follow-ups (out of scope)
- If simap ever adds more database roles, a later migration should revoke PUBLIC EXECUTE on `wardrobe_pets_seed`, `wardrobe_items_seed` and `character_options_seed`. This repeats the GAME-037 follow-up.

### Files reviewed
- /home/user/simap/db/migrations/20261217140000_wardrobe_pets_more.sql
- /home/user/simap/src/lib/wardrobe/seed.ts
- /home/user/simap/src/server/wardrobe/pets.db.test.ts
- /home/user/simap/scripts/schema-check.mjs (stage 10 at :445-482, checks at :6812-6985)
- /home/user/simap/db/migrations/README.md:460-468
- /home/user/simap/src/server/character-options/character-options.ts:72-83
