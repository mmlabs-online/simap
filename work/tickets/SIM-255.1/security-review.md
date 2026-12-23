## Attempt 1

# Security review: SIM-255.1, attempt 1

**Result: no 🔴 blockers. One 🟡 (docs) and three 💭 notes.**

This was a static read. I had no shell, so I ran no checks and no `git diff`. Check results below come from `impl-log.md`.

## Findings

### 🟡 F1. The pre-check query in the README can report "no clash" when there is one
- **Where:** `db/migrations/README.md:600-603`
- **Risk:** The Markdown wrapping puts line breaks inside four of the SQL string literals:
  - `'decor tet⏎  banhchung'`
  - `'decor tet banhchung⏎  (built-in)'`
  - `'floor tet⏎  red (built-in)'`
  - the wrapped `floor tet blossom` / `floor tet red` list should be re-checked as part of the same fix

  Postgres keeps the newline and the indent in a literal. `device_type_key(name)` normalises only the left side, so those literals never match. Someone who copies the query from the README can get an empty result and still hit the 23505 abort at deploy. The migration aborts without a partial write, so this is a failed deploy, not data loss or exposure.
- **Fix:** Replace the inline query with "run the pre-check in the migration header", or put it in a fenced `sql` block with no literal split across lines. The header query (`20261223130000_map_items_tet_more.sql:8-11`) is correct. Use that one for production.

### 💭 F2. "Rolling the app back needs nothing" leaves out a side effect
- **Where:** `db/migrations/README.md:606`; also the header at `db/migrations/20261223130000_map_items_tet_more.sql:3-5`
- **Risk:** This is true for the catalog rows. For placed items, the SIM-260 header (`20261223120000_pet_battles.sql:5-7`) says an older image drops an unknown item on read and deletes it at the next save of that room. The plan's Assumptions expect the same here and say it was not run. The loss would be decor only, inside one org.
- **Fix:** Add one sentence: "A Tết item already placed is dropped on read by the older image and deleted at its next save of that room."

### 💭 F3. An org created while the migration runs can miss the five rows
- **Where:** `db/migrations/20261223130000_map_items_tet_more.sql:133-147`
- **Risk:** An org seeded by a concurrent transaction with the old function body, and not yet visible to the backfill, gets 96 rows. `map_items_seed` never tops it up, because the catalog marker already exists. The effect is missing decor, with no cross-org effect. The plan records this as accepted from SIM-255.
- **Fix:** None needed in this ticket. After deploy, run this; it should return no rows:
  ```sql
  select c.org_id from map_item_catalogs c
   where not exists (select 1 from map_items m
     where m.org_id = c.org_id and m.builtin_key = 'decor.tet.lantern');
  ```
  Run it soon after deploy, because it would also list an org whose row was deleted on purpose.

### 💭 F4. The new list limit is safe, but `customMax` has no visible server-side use
- **Where:** `src/lib/map-items/types.ts:12,14`; `src/server/map-items/map-items.ts:132`
- **Risk:** None from this change. The limit is a compile-time constant, so interpolating it into the SQL is not an injection point. The query is still scoped by `org_id = $1` through `orgQuery`, and hidden rows are still filtered by `$2`. The designed maximum is 101 + 200 = 301 rows, so neither 400 nor 500 would truncate the list. The raise only satisfies the headroom guard in `library.test.ts:344-345`. My grep found no use of `customMax` in non-test code under `src/server`, so the 200 cap does not appear to be enforced there today.
- **Fix:** None here. See Follow-ups.

## What I verified

**Migration: org scoping (R6)**
- The seed writes only `p_org`.
- The backfill takes `org_id` from `map_item_catalogs`, and the clash lookup is correlated on `m.org_id = c.org_id`. No org's names affect another org.
- `map-items-edit.db.test.ts:322` covers rename and hide isolation between two orgs.

**Migration: expand-only (R2)**
- There is no table DDL, `update` or `delete`. It has one `create or replace function` with the same signature, language and return type, plus one insert.
- There is no `security definer` and no grant change.
- `on conflict (org_id, builtin_key) do nothing` makes a re-run safe and leaves existing rows alone.
- The file sorts last in the tree. I could not see open PRs, so the planned version re-check before the PR still applies.

**Seed body compared with `20261223120000_pet_battles.sql:150-253`**
- I compared the two bodies by reading them. All 96 earlier rows are present with the same key, name, group, width and height, **including `arena.pet` (3 x 2)** and `kiosk.lottery` (2 x 1).
- Exactly five rows are added, giving 101. Nothing is dropped or changed.
- The marker insert, the `if found` guard and `on conflict do nothing` are unchanged.
- The backfill values match the five new seed rows, and `sql-sync.test.ts:197` pins them to `LIBRARY_ITEMS`.

**`scripts/schema-check.mjs`**
- The counts are consistent: 101, and 100 for the org with a deleted `sofa` (`:1663-1677`, `:1695`).
- `newKeys` gains only the five new keys (`:1716-1718`), so the "existing rows unchanged" check still covers every older row.
- The new check (`:1812-1827`) pins name, group, size, not hidden, `origin = 'library'` and null custom columns.
- The `floor.tet.%` and `decor.tet.%` exclusions at `:7152` hide only seasonal rows.

**AI exclusion (`src/lib/layout-ai/brief.ts:21,33`)**
- All five keys match `decor.tet.` or `floor.tet.`, and `itemRole` returns null before any floor or furniture role is given.
- The test uses the immutable library key, not the Admin-editable name or group, so renaming an item does not bypass it.
- The three non-test callers I found (`compile.ts:43`, `plan-suggest.ts:53`, `size.ts:178`) all go through `buildBrief`.
- `brief.test.ts:82-100` covers all five keys with the real registry specs, and also checks the brief text.

**`/dev/tet-decor` in production**
- `page.tsx:5-9` loads the demo only when `NODE_ENV === "development"`, and otherwise calls `notFound()`. The import is inside that branch.
- `page.test.tsx:20-30` checks that `production` and `test` never load the demo.
- The demo keeps `DEMO_FIXTURE_MARKER`, which `fixture.ts:3` says `check:dev-bundle` looks for. `impl-log.md` reports that check green.
- The demo uses fixed fake data, with no API call, token or org data.

**Secrets and auth (R3, R7):** I found no secret, new environment variable, route or authorization change in the files I reviewed.

## Follow-ups (out of scope)
- Confirm that the ticket adding Admin-created map items enforces `MAP_ITEM_LIMITS.customMax` on the server, inside the create transaction.
- Check older entries in `db/migrations/README.md` for the same split-literal problem as F1.
