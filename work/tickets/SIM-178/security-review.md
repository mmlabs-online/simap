# SIM-178 security review

## Attempt 1

Verdict from `security-ai-generated-code-auditor`: no blockers and no should-fix findings (static read; no checks run).

- 🟢 1. `map_items_seed` redefinition (`db/migrations/20261209140000_map_items_decor.sql:12`) matches the previous definition (`20261208170000_music.sql:84`) apart from the five added VALUES rows (lines 25, 33, 34, 37, 43). Neither is `SECURITY DEFINER` and neither sets `search_path`; the function and its callers (trigger `members_seed_map_items`, `20261125200000_map_items.sql:120-126`, seat-set and layout-save callers) all run with the caller's privileges, so no privilege escalation or new search_path risk. 💭 If a later ticket makes it `SECURITY DEFINER`, it must add `SET search_path = pg_catalog, public` (or schema-qualify every name) at the same time.
- 🟢 2. R6 org scoping holds. Seed (lines 14-101): every row uses `p_org`; the `if found` check seeds only a freshly created `map_item_catalogs` row, so a deleted row stays deleted. Backfill (lines 108-122): `org_id` comes from each `map_item_catalogs` row; the name-clash check is scoped `m.org_id = c.org_id` (line 111); it writes only constant library rows and reads no tenant data across orgs.
- 🟢 3. No unsafe defaults: insert-only, no DDL, grants, tables or defaults; `lock_timeout = '5s'` (line 8); `on conflict (org_id, builtin_key) do nothing` makes re-runs safe; a second name clash raises 23505 and stops the migration (fail-closed, same as SIM-153 `20261208170000_music.sql:175-185`); constant rows, no user input.
- 🟢 4. Lib changes are pure. `src/lib/map-items/art.ts:25-29` `spriteAllowedFor` still requires `isPlaceableKey` plus the `ALLOWED_GROUPS` allowlist and checks `e.group === "floor"` against `item.kind === "floor"`; keeps or tightens the check. `FIXTURE_GROUPS` (`counter`, `picture`, `rug` in `src/lib/sprites/item-spec.ts`) and `src/lib/sprites/keys.json` are static data.
- 🟢 5. No secrets (R3): grep of `src/lib/sprites/` for token/secret/password/api_key/`sk-`/URLs found no credentials in `keys.json` or `item-spec.ts` (other hits are layout/sprite "token" naming); migration has no credentials or connection strings; no env/config changes in `impl-log.md`.

Follow-ups (out of scope):
- Ming runs the pre-deploy name-clash query (`db/migrations/README.md`) on production; a second clash in a production org aborts the deploy with 23505 (availability risk, not security).
- `pnpm migrate`, `migrate:smoke`, `schema:check` and `test:db` did not run locally (`impl-log.md`); confirm green in CI before PASS (R5).

Files reviewed: `db/migrations/20261209140000_map_items_decor.sql`, `db/migrations/20261208170000_music.sql`, `db/migrations/20261125200000_map_items.sql`, `src/lib/map-items/art.ts`, `work/tickets/SIM-178/impl-log.md`.
