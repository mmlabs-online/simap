# Security review: GAME-013

## Attempt 1

Summary: PASS from a security view. I found no blockers and nothing that must be fixed. R6 org scoping holds in the schema. The seed function and trigger match the existing seed pattern and have no dynamic SQL and no SECURITY DEFINER. There are no secrets, and the allowlist entry covers one exact file.

How I checked: I had no Bash in this run, so I could not run `git diff origin/feature/change-game-ui...HEAD`. I read the files the brief names directly. That means I may have missed a change elsewhere in the diff. I did not run any checks.

**Findings**

🟢 **R6 org isolation** (`/home/user/simap/db/migrations/20261204180000_character_options.sql`)
- All three new tables have `org_id uuid not null`:
  - `character_option_catalogs` (line 8, primary key `org_id`, line 10)
  - `character_colours` (line 16)
  - `character_hair_styles` (line 42)
- Every key and uniqueness rule includes the org:
  - `unique (org_id, id)` at lines 26 and 50, for later composite foreign keys.
  - `(org_id, kind, device_type_key(name))` at line 36.
  - Partial `(org_id, builtin_key)` at lines 37-38.
  - `(org_id, style_key)` at line 51.
- No uniqueness is global, so the same name or key in two orgs is allowed. The DB test covers this at `/home/user/simap/src/server/character-options/character-options.db.test.ts:88-96`.
- `members.pixel_look_v2` (line 57) sits on `members`, which is already org-scoped.

🟢 **Seed function and trigger safety** (lines 63-114)
- No `EXECUTE` and no dynamic SQL. The only input is `p_org uuid`, and it is used only as a bound value.
- No `SECURITY DEFINER`, so the functions run with the caller's privileges and cannot raise anyone's privileges.
- `search_path` is not pinned. This matches the existing seed functions exactly:
  - `device_types_seed` / `members_seed_device_types` (`/home/user/simap/db/migrations/20261124160000_device_types.sql:37-58`)
  - `map_items_seed` / `members_seed_map_items` (`/home/user/simap/db/migrations/20261125200000_map_items.sql:57-126`)
  - `seat_sets_seed` (`20261203120000_seat_sets.sql:39-56`)
- Not pinning it is only a real risk for SECURITY DEFINER functions, so this is fine.
- The seed runs once per org: the catalog marker is inserted with `on conflict do nothing`, and `found` decides whether to seed. When two first members of a new org are inserted at the same time, the second one waits on the marker's unique key and then skips the seed. Nothing in the function raises, so it cannot make a member insert fail.
- The `builtin_key` check at line 31 builds a regex from `kind`. `kind` is limited to four fixed lowercase words by the check at line 27, so the regex cannot be injected.

🟢 **No secrets**
- `/home/user/simap/src/lib/character-options/seed.ts` contains only colour hex values and labels.
- The DB tests and the schema-check stage use generated UUIDs and `@simap.example` addresses. There are no credentials and nothing secret is logged.
- Schema-check stage 21 (`/home/user/simap/scripts/schema-check.mjs:1874-2052`) writes to `A.org` without a rollback (lines 1939-1943). This is harmless because the script runs against a throwaway local database it creates and drops (lines 2, 43, 2096).

🟢 **Token-guard allowlist** (`/home/user/simap/scripts/check-tokens.mjs:18-21`)
- The entry is the exact path `src/lib/character-options/seed.ts`, not a `/**` glob.
- `isAllowed` (lines 111-115) only does prefix matching for patterns ending in `/**`, so this entry exempts that one file and nothing next to it. The stated reason is accurate.

💭 **Nit: schema-check constraint test is shallow** (`/home/user/simap/scripts/schema-check.mjs:2046-2051`)
- The "catalogue" check only confirms that constraints with those names exist. It does not check that they cover `(org_id, id)`.
- Optional fix: also compare `pg_get_constraintdef(oid)` to `UNIQUE (org_id, id)`. Not a blocker; the migration itself is correct.

**Follow-ups (outside this ticket)**
1. **GAME-014, cross-org references:** `pixel_look_v2` is a free-form JSON object (lines 57-59), and the database does not check what it points to. When the API writes it, it must confirm every referenced colour key or id and every `style_key` belongs to the org in the verified token and is not hidden, cap the JSON size, and allow only known fields. Otherwise one org's member could store another org's option ids. The DB stops `[]` and plain strings, but not oversized or extra fields.
2. **GAME-014, R6 on the new tables:** every API query on `character_colours` and `character_hair_styles` must filter by the token's `org` claim (`where org_id = $org`). Lookups by `id` alone must not be used, even though `id` is globally unique.
3. **Optional, kit-wide:** add `set search_path = public, pg_temp` to all the seed and trigger functions in one later migration, as defence in depth. Not needed now because none of them is SECURITY DEFINER, and doing it only here would break consistency.
