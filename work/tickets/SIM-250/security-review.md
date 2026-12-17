# SIM-250 security review

## Attempt 1

## Security review: SIM-250, attempt 1 (commit 65cd0c2e)

**Verdict: no blockers and no should-fix items.** Nothing in this change needs fixing before merge.

I could not run `git show 65cd0c2e` because this session had no shell. I reviewed the files as they are on the branch instead, and used Grep to scope the change. Checks such as `pnpm test:db` and `schema:check` were not run by me.

### Findings

**🟢 note 1: function security settings are unchanged and safe** (`/home/user/simap/db/migrations/20261217200000_map_items_xmas.sql:20`)
- `map_items_seed(p_org uuid)` keeps the same signature and stays `language plpgsql` with invoker rights. No migration that defines this function uses `security definer` or `set search_path`, so there is no definer or search_path hijack risk, and this change doesn't widen privileges.
- I compared the body line by line with the SIM-224 version (`/home/user/simap/db/migrations/20261217100000_lottery_kiosk_wide.sql:36-128`). The only difference is the 4 new rows at lines 34-37, placed between `counter.coffee` and `door`. The kiosk stays `2, 1`, and the `on conflict (org_id) do nothing; if found` guard is unchanged.
- The seed only writes rows for `p_org`, so it meets R6.

**🟢 note 2: the backfill stays inside each org (R6) and can safely run again** (`.../20261217200000_map_items_xmas.sql:121-134`)
- Every inserted row takes its `org_id` from its own `map_item_catalogs c` row.
- The name-clash subquery is scoped by `m.org_id = c.org_id` (line 124), so it never reads another org's data.
- `on conflict (org_id, builtin_key) do nothing` means a second run adds nothing. The 4 keys are new, so no existing row is updated or deleted, and no row an Admin deleted is brought back.
- Custom keys start with `custom.`, so they can never collide with these `builtin_key`s.

**🟢 note 3: name clashes fail loudly, as intended** (`.../20261217200000_map_items_xmas.sql:123-125`)
- The unique index `map_items_org_name_key on (org_id, device_type_key(name))` (`/home/user/simap/db/migrations/20261125200000_map_items.sql:49`) makes a second clash raise 23505 and stop the migration instead of skipping it silently. This is intended and documented.
- The 4 new names differ from each other, so rows inserted in the same statement cannot clash with each other.
- The pre-check query (header lines 8-12 and `/home/user/simap/db/migrations/README.md:504-506`) groups by `org_id` only, not by org and key. It can therefore flag an org that would migrate fine (for example, one with custom items named both `decor xmas santa` and `decor xmas tree`). It errs toward false alarms and never misses a real failure, so it is acceptable. Optional: tell Ming that a flagged org may be a false alarm.

**🟢 note 4: lock_timeout and R2** (`.../20261217200000_map_items_xmas.sql:16`)
- `set local lock_timeout = '5s'` matches earlier migrations.
- The migration has no DDL apart from `create or replace function` with the same signature. The new rows are inserts only, which the previous image ignores. It is expand-only and forward-only, and the rollback is documented (README:507-510).

**🟢 note 5: schema-check changes** (`/home/user/simap/scripts/schema-check.mjs:1556-1558, 1620-1633, 6965`)
- The SQL is fixed literals plus the bound parameter `$1` (`stage2Org`), and every query is scoped by `org_id`.
- The change at line 6965 (`builtin_key not like 'decor.xmas.%'`) only keeps the SIM-224 snapshot check stable. No secrets were added.

**🟢 note 6: app code, no authorization changes**
- Grep found no new SIM-250 or `decor.xmas` code under `src/server/**` or `src/app/**`.
- The lib changes are data only: `FIXED_SIZE_FIXTURES` (`/home/user/simap/src/lib/map-items/library.ts:19`) and the AI-generator exclusion (`/home/user/simap/src/lib/layout-ai/brief.ts:29`).
- The fixed size of the tree is enforced on the server: `/home/user/simap/src/server/map-items/edit.ts:177-178` refuses a resize with 422 `item_fixed_size` before any write (meets R7).
- No new role sources (roles still come only from `org_roles`), no env or config changes, and no secrets in code or the client bundle (R3).

### Follow-ups (out of scope)
- A tree placed at `y < 2` draws above the room and makes the map bounds grow upward (this is in the plan's assumptions). It is a display issue, not a security one; a validator rule could be a later ticket.

## Attempt 2

## Security review: SIM-250, attempt 2

**Verdict: no blockers (🔴) and nothing to fix (🟡).** The renamed migration matches what attempt 1 reviewed, and I found no change to server, auth or secret code in the rework.

I had no shell in this session, so I could not run `git diff` against attempt 1's commit or run any checks. Everything below comes from reading the files on the branch and searching with Grep. Because the SQL text is identical, attempt 1's line references for the old filename still apply to the new one.

### Findings

**🟢 1. The migration is the same as attempt 1, under the new name** (`/home/user/simap/db/migrations/20261217200100_map_items_xmas.sql`)
- **Invoker rights:** line 20 is `create or replace function map_items_seed(p_org uuid) returns void language plpgsql`, with the same signature. No migration in `db/migrations` uses `security definer` or `set search_path`.
- **New rows:** the 4 new seed rows are at lines 34-37, between `counter.coffee` and `door`. The kiosk is still `2, 1` (line 39). The `on conflict (org_id) do nothing; if found` guard is unchanged (lines 22-23). The insert at line 22 writes only `p_org`.
- **Backfill scoped by org (R6):** lines 121-134. Each row takes its `org_id` from `map_item_catalogs c`. The name-clash subquery checks `m.org_id = c.org_id` (line 124), so it never reads another org's rows.
- **Safe to re-run:** line 134 is `on conflict (org_id, builtin_key) do nothing`.
- **Lock timeout:** line 16 is `set local lock_timeout = '5s'`.
- **Expand-only (R2):** no DDL, no update and no delete (header lines 2-5). The rollback note is at lines 13-14.

**🟢 2. The new order is safe: main's new migration does not touch the seed function** (`/home/user/simap/db/migrations/20261217200000_lottery_interval_contract.sql`)
- Main's newest migration has no `map_item` reference and no `create or replace function`. So the latest `map_items_seed` before ours is still SIM-224's (`20261217100000_lottery_kiosk_wide.sql:36`).
- That means our copied body does not drop rows added by another redefinition.
- The new version `20261217200100` sorts after `20261217200000`, and the old `20261217200000_map_items_xmas.sql` file no longer exists. I found no references to the old name outside `work/`.
- The new name is referenced in:
  - `/home/user/simap/src/server/map-items/sql-sync.test.ts:37`
  - `/home/user/simap/src/server/map-items/map-items.db.test.ts:374`
  - `/home/user/simap/db/migrations/README.md:507`
- The README text at 507-514 matches the SQL, including the clash pre-check.

**🟢 3. No server, auth or secret code changed in the rework**
- Under `src/`, the only matches for `SIM-250` / `decor.xmas` are:
  - data in `src/lib`: `library.ts`, `brief.ts`, `sprites/types.ts`, `keys.json`
  - tests and snapshots
- Nothing in `src/server/**` outside `*.test.ts` mentions SIM-250, and no `src/app` file does.
- The server still refuses resizing the tree before any write: `/home/user/simap/src/server/map-items/edit.ts:178` returns `refuse(422, "item_fixed_size")` (R7).
- The merge changes to `/home/user/simap/src/ui/announcements/officeScene.ts` are values only. `OFFICE_ATLAS_VERSION = "65fb9dbca8d7"` (line 8) is a public cache-busting hash used in a static asset URL (line 11). There is no env access, token or secret in the file (R3).

**🟢 4. A note from attempt 1 still applies**
- The pre-check query in the SQL header (lines 8-12) and the README groups by `org_id` only. It can flag an org that would actually migrate fine.
- It errs toward false alarms and never misses a real failure, so no change is needed. When Ming runs the pre-check, a flagged org may be a false alarm.

### Follow-ups (out of scope)
- Unchanged from attempt 1: a tree placed at `y < 2` draws above the room. This is a display issue, not a security one; a validator rule could be a later ticket.
- I did not run `pnpm test:db`, `schema:check` or `migrate:smoke` myself. The impl-log reports them as passing for attempt 2 (`/home/user/simap/work/tickets/SIM-250/impl-log.md:64-70`).
