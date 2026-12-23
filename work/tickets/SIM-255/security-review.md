## Attempt 1

# Security review: SIM-255, attempt 1

**Verdict: no blockers (0 🔴, 0 🟡, 2 💭).** This was a static read only. I ran no tests, build, database or git commands. The green check results are the implementer's (`work/tickets/SIM-255/impl-log.md:38-47`).

## Findings

### 💭 1. An org created while the migration runs can miss the six rows
- **Where:** `/home/user/simap/db/migrations/20261223100000_map_items_tet.sql:126-141`
- **Risk:** The previous image keeps serving during the migration. Suppose an org's first member is inserted by a transaction that uses the old seed body and commits after the backfill takes its snapshot. That org gets the 89 old rows, and the backfill does not see its `map_item_catalogs` row. Later seed calls skip it because the catalog marker exists. The result is a missing catalog feature for one org, not a data leak or cross-org effect.
- **Context:** The window is very short, and SIM-250 has the same pattern (`20261217200100_map_items_xmas.sql:121-134`).
- **Fix:** No change needed for this ticket. After the deploy, run this check:
  `select c.org_id from map_item_catalogs c where not exists (select 1 from map_items m where m.org_id = c.org_id and m.builtin_key = 'decor.tet.mai');`
  If it returns an org, re-run the `-- 2.` insert. It is idempotent.

### 💭 2. A double name clash aborts the deploy, by design
- **Where:** `/home/user/simap/db/migrations/20261223100000_map_items_tet.sql:6-11, 123-125, 141`
- **Risk:** An org Admin controls item names. If one org has both `decor tet mai` and `decor tet mai (built-in)`, for example, the insert raises 23505 and the migration fails for everyone. This affects availability only; it fails loudly and corrupts nothing.
- **Fix:** No code change. Run the pre-check query in the migration header on production before deploying, as the plan already requires (`plan.md:45-46`). The query can also flag harmless cases, such as two different names that each clash once, so review any returned row rather than treating it as a certain failure.

## What I checked

**Seed body against SIM-250: nothing dropped.**
- I compared the two bodies by reading them. All 89 rows from `20261217200100_map_items_xmas.sql:25-113` are present, with the same key, name, group, size and order.
- The only additions are the six `decor.tet.*` rows (`20261223100000_map_items_tet.sql:33-38`), giving 95.
- `kiosk.lottery` is still 2 x 1 (`:44`). The function signature, the catalog-marker guard and `on conflict do nothing` are unchanged.
- No migration between the two redefines `map_items_seed`, so SIM-250 is the right base.

**Org scoping (R6): OK.**
- Every seed row uses `p_org`.
- The backfill takes `org_id` from `map_item_catalogs`, and its clash lookup is limited by `m.org_id = c.org_id` (`:129`). One org's names cannot affect another's.
- The conflict target is `(org_id, builtin_key)`.
- `map-items-edit.db.test.ts:300-312` tests that edits and audit rows in org A leave org B unchanged.

**Migration rules (R2): OK.**
- There is no DDL on tables, and no update or delete of existing rows. The function is replaced with the same signature.
- `lock_timeout` is set. The timestamp sorts after the newest other migration in the tree, `20261222100000`.
- The function has no `security definer` and no dynamic SQL.

**`/home/user/simap/scripts/schema-check.mjs`: OK.**
- The counts are 95 and 94 (`:1620-1634`, `:1652`).
- The six-row check verifies exact values and null custom columns (`:1750-1766`).
- The exclusions at `:7090-7091` are limited to the seasonal prefixes. The `floor.tet.%` exclusion matches nothing yet; it is there for SIM-255.1.
- The interpolated key lists are constants in the script, so there is no injection path.

**`/home/user/simap/src/app/dev/tet-decor`: not reachable in production, by reading.**
- `page.tsx:5-9` renders only when `NODE_ENV === "development"` and otherwise calls `notFound()`. The demo import is inside that branch, the same gate as `dev/roommap-busy/page.tsx`.
- `page.test.tsx:20-30` covers production and test mode.
- The demo uses only hard-coded fixture data. It has no API calls, tokens or server imports.
- It carries `DEMO_FIXTURE_MARKER` (`TetDecorDemo.tsx:65`), which the comment in `dev/roommap/fixture.ts:3` says `pnpm check:dev-bundle` looks for. `impl-log.md` does not list a run of that check, and I did not inspect a production bundle.

**`/home/user/simap/src/lib/layout-ai/brief.ts`: OK.**
- The exclusion (`:20`, `:31`) runs before any role is assigned and tests the immutable library key. An Admin cannot bypass it by renaming or regrouping an item.
- The brief also feeds the output schema (`schema.ts:61-63`), the plan validator (`validate/layout-ai.ts:355`) and the compile gate's visible set (`compile-gate.ts:154`), so the exclusion is not limited to the prompt text.
- `floor.xmas.*` stays available, as approved in G3. The change adds no new untrusted input to the model.

**Secrets (R3): none found** in the files I read. In `scripts/sprites/tet.mjs` I only searched for imports, network calls, process use and file writes. It writes local PNG files and makes no network calls.

## Follow-ups (out of scope)
- SIM-260 and SIM-255.1 both replace `map_items_seed`. Each must copy the newest body at that time (95 rows after this ticket), or it will silently drop these six rows for new orgs.
