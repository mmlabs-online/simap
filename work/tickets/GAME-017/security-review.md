# Security review — GAME-017

## Attempt 1

## Security review: GAME-017, attempt 1 (read-only)

I found no blockers. I read the files directly because I had no Bash in this run, so I could not produce a `git diff` against `origin/feature/change-game-ui`. I ran no checks; R5's green-checks evidence has to come from the implementer's run.

### Findings

**🟢 Note: authorization is correct.**
- `GET /api/wardrobe-items` uses `withAuth(..., {tier:"user"})` (`/home/user/simap/src/app/api/wardrobe-items/route.ts:8-17`).
- `PATCH /api/wardrobe-items/[id]` (`/home/user/simap/src/app/api/wardrobe-items/[id]/route.ts:12-27`) and `PUT /api/wardrobe-items/order` (`/home/user/simap/src/app/api/wardrobe-items/order/route.ts:11-24`) both use `tier:"admin"`.
- No POST or DELETE exists, which matches D130.
- `org_id` comes only from `ctx.scope`. The request body never carries an org: the PATCH validator takes only `name` and `hidden` (`/home/user/simap/src/lib/validate/character-options.ts:50`), and the order validator takes only `slot` and `ids` (`/home/user/simap/src/lib/validate/wardrobe.ts:18`).

**🟢 Note: org scoping (R6) holds, and there is no SQL injection.**
- Every query in `/home/user/simap/src/server/wardrobe/wardrobe.ts:42-58` and `/home/user/simap/src/server/wardrobe/edit.ts:25-90` goes through `orgQuery`. `orgQuery` rejects SQL without `org_id = $1` and binds `$1` to `scope.orgId` (`/home/user/simap/src/server/http/org-scope.ts:21-24`).
- No id-only lookups. The item select and update repeat `org_id = $1 and id = $2` (`edit.ts:28,41`). The reorder update is scoped by `w.org_id = $1 and w.slot = $2`, after the `sameSet` check against the org's own rows (`edit.ts:75-88`).
- All values are bound parameters; `unnest($3::uuid[])` is parameterized. The only interpolation is the constant `ITEM_COLS`.
- Another org's id gets 404 on PATCH (`edit.ts:32`) and 422 on reorder through `sameSet`. Neither path leaks whether the row exists.

**🟢 Note: function safety.** `wardrobe_items_seed` and `members_seed_wardrobe_items` (`/home/user/simap/db/migrations/20261204200000_wardrobe_items.sql:45-72`) are plain `language plpgsql`, not `security definer`. That matches GAME-014 (no `security definer` or `search_path` anywhere in `db/migrations`), so the missing `search_path` is not an escalation vector. If any future migration makes one of these definer, it must add `set search_path = public, pg_temp`. Nothing in the functions raises, so the trigger cannot fail a member insert.

**🟢 Note: seeding and backfill are correct.**
- Calling `character_options_seed` first (migration line 47) and gating the item insert on `update ... where wardrobe_seeded_at is null` + `if found` (lines 48-50) avoids both traps the plan names: colour-seed starvation, and re-using the existing marker row.
- Concurrent first-time seeders serialise on the marker row. The UPDATE re-checks its predicate after the first commit, and the `on conflict do nothing` plus the partial unique index (lines 40-41, 59) is the backstop.
- For orgs already seeded, the UPDATE in the `inTx` safety net (`/home/user/simap/src/server/character-options/edit.ts:64-68`) matches no row under its snapshot. It therefore does not wait on another transaction's `for update` of the marker row (`edit.ts:69-73`), so the lock order stays (1) seed, (2) marker row, (3) data rows.
- `seedIfMissing` (`/home/user/simap/src/server/character-options/character-options.ts:72-82`) is a single autocommit statement scoped to the token's org, and a no-op once seeded.

**🟢 Note: migration lock behaviour.** `lock_timeout = '5s'` is the first statement (line 6). The migration takes ACCESS EXCLUSIVE on `character_option_catalogs` (line 9) and then SHARE ROW EXCLUSIVE on `members` (line 71). A previous-image member insert takes these two tables in the opposite order: its trigger touches the catalog after the `members` insert. If the two overlap, Postgres's deadlock detection or the 5s timeout aborts one side, and at worst the migration fails cleanly and is re-run. No data is at risk. If deploy flakiness shows up, swapping lines 9 and 71 (create the trigger before the `alter`) would make the order match. This is a note, not a required change.

**🟢 Note: R7 error codes are respected.** The handlers return only 404 (non-uuid id or refusal), 503, 400 `invalid_request`, and 422 `invalid_option` / `invalid_order`. Each 401/403 comes from `withAuth`, before any side effect. On GET, the seed write is a side effect that happens after the wrapper and before no auth decision.

**🟢 Note: body caps.**
- PATCH: `readJson(req, 1024)` (`[id]/route.ts:18`).
- PUT: `readJson(req, 8192)` (`order/route.ts:15`). That fits 100 quoted uuids (about 3.9 KB), and the validator caps ids at 100, unique and canonical (`validate/character-options.ts:71-82`).
- On PATCH, the uuid check and the `getPool` check come before the body is read.

**🟢 Note: audit meta and secrets.** The audit meta is `{slot, builtinKey, fields, name:{from,to}, hidden}` and `{slot, count, order}` (`edit.ts:49-55,96`): admin-entered names and item ids only, with no tokens, emails or Drive ids. No env reads, hardcoded credentials, or logging were added. The DTO omits `org_id`, `image_drive_file_id` and `image_version`. The new `src/lib/wardrobe/types.ts` is pure and holds no secrets.

**🟢 Note (minor):**
- `validateWardrobeOrder` (`/home/user/simap/src/lib/validate/wardrobe.ts:17-18`) checks the object shape and keys itself instead of using the `isPlainObject` and `onlyKeys` helpers its sibling validators use. It is safe for `JSON.parse` output, because an own `__proto__` key fails the key check. Reusing the helpers would only be for consistency.
- `WARDROBE_LIMITS.name` (`/home/user/simap/src/lib/wardrobe/types.ts:15`) duplicates `CHARACTER_OPTION_LIMITS.name`, which is what the validator actually uses. The two are equal today (40, also the DB check), so this is drift risk only.

### Follow-ups (out of scope)
- Stage 22 `itemsOk` in `/home/user/simap/scripts/schema-check.mjs:2087` requires `hidden === false` for every org. That holds on the scratch database `schema:check` uses, but it would fail against a database where an Admin has already hidden an item. This is not a security issue.

**Summary:** PASS from security. Writes are admin-only through `withAuth`, every query is scoped to the token's org through `orgQuery`, there is no injection or secret exposure, the seed functions are non-definer and race-safe, and I have notes only.
