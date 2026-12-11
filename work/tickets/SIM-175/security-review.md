# SIM-175 security review

## Attempt 1

## Security review: SIM-175, attempt 1 (wardrobe shop schema and Admin price API)

**Verdict: no blockers and nothing to fix before PASS.** All five areas you asked about hold up: Admin-only price setting, R6 org scoping including the composite FKs, price validation, audit meta and the expand-only migration. I read the code and its tests but did not run any check commands, so R5 (green checks) is still for you to confirm.

### Findings

🟢 **Only an Admin can set a price; others get 403 from the wrapper (R7)** — `/home/user/simap-wt175/src/app/api/wardrobe-items/[id]/route.ts:12-27`
- PATCH is wrapped in `withAuth(..., { tier: "admin" })`. The wrapper returns 403 `forbidden` before the handler runs (`src/server/http/with-auth.ts:81`), so nothing is read or written first.
- The tier comes from the verified token through `accessFromToken`, never from the body.
- The route test sends `{price: 5}` as `simap:user` and as `simap:manager`, expects 403 `forbidden` and checks the service is never called (`wardrobe-items-routes.test.ts:135-139`).
- Validation failures come out as 400/422 before any write. A missing pool gives 503.

🟢 **Org scoping (R6)** — `/home/user/simap-wt175/src/server/wardrobe/edit.ts:24-43`
- The read uses `org_id = $1 and id = $2 for update` and the write uses `where org_id = $1 and id = $2`. Both go through `orgQuery`, which rejects any SQL without `org_id = $1` and binds `scope.orgId` from the verified token.
- Another org's item answers 404 `not_found` with its row and the audit log unchanged (`wardrobe-edit.db.test.ts:241-246`). A non-canonical id also gets 404 before any DB access (route.ts:15).

🟢 **Composite FKs on `wardrobe_unlocks`** — `/home/user/simap-wt175/db/migrations/20261211100000_wardrobe_shop.sql:22-30`
- The member, item and ledger FKs are all `(org_id, x) references t (org_id, id)`. Each target already has `unique (org_id, id)`: `members_org_id_key` (init.sql:53), `wardrobe_items_org_id_key` (20261204200000:26) and `points_ledger_org_id_key` (20261209120000:25).
- All three unique keys and the index start with `org_id`, which matches the README rule.
- `schema-check.mjs` §39 (around lines 4074-4233) checks the exact constraint set, refusals 23505/23503 for each key and FK, and that deleting an item with an unlock is refused.
- No FK cascades, so an unlock row cannot disappear because its member, item or ledger row was deleted. That matches "kept forever".

🟢 **Price validation** — `/home/user/simap-wt175/src/lib/validate/wardrobe.ts:20-42`
- Accepts only `null` (clear) or an integer from `WARDROBE_LIMITS.priceMin` to `priceMax` (1 to 10,000). A non-number gives 400; 0, out-of-range or fractional values give 422.
- Other keys still go through the strict `onlyKeys(["name","hidden"])` patch (character-options.ts:50), so stray fields such as `slot` or `org_id` give 400. An empty body also gives 400.
- The database repeats the rule with `wardrobe_items_price_check` (migration:11-12), and schema-check tests 0, -1 and 10001.

🟢 **Audit meta** — `/home/user/simap-wt175/src/server/wardrobe/edit.ts:35-57`
- Writes `price: {from: cur.price, to: v.price}` with `fields` inside the same transaction as the update.
- Setting the same price again writes no audit row and no update (lines 35-36; db test :209). Set, change and clear are each tested (db test :178-206).
- Only the actor `sub` and the item's own values are logged, nothing sensitive.

🟢 **The migration is expand-only and the previous image keeps working** — `/home/user/simap-wt175/db/migrations/20261211100000_wardrobe_shop.sql`
- It adds one nullable column with no default, one CHECK, one new table and one index. Nothing is renamed or dropped.
- Every `wardrobe_items` insert and select in the current code names its columns (`look-options.ts:46`, `sheet.ts:134`, the old `ITEM_COLS`), and there is no `select *`. The previous image will therefore leave `price` null and never touch `wardrobe_unlocks`. Schema-check covers an old-style insert that names no price (around :4132).
- `lock_timeout = '5s'` is set.

💭 **Note: adding the CHECK scans the table under an exclusive lock** — migration:11-12
- `add constraint ... check` checks every row while holding an ACCESS EXCLUSIVE lock. `wardrobe_items` is small (a handful of rows per org) and the 5s lock timeout limits the wait, so there is no real risk today.
- Only if the table ever grows large would `NOT VALID` plus a separate `VALIDATE CONSTRAINT` be the pattern to use. No change needed now.

💭 **Note: the existing ledger truncate check was edited, correctly** — `/home/user/simap-wt175/scripts/schema-check.mjs:3670`
- It now runs `truncate points_ledger, wardrobe_unlocks`, because the new FK would otherwise make Postgres refuse with 0A000 before the append-only trigger runs. The check still asserts 55000 `points_ledger_append_only`, so it still tests that ledger rows cannot be removed.

Not applicable here: no secrets, client-exposed env prefixes or LLM calls are in this change. R1 layers look right: the route imports only `@/lib` and `@/server`, and `edit.ts` starts with `import "server-only"`.

### Follow-ups (out of scope)
- When an org purge job is written, it must delete `wardrobe_unlocks` before `points_ledger`, `members` and `wardrobe_items`; the migration header already says so (lines 4-5). Worth a line in the purge ticket when one is created.
- SIM-176 (unlocking) must take the price, the ledger debit and the unlock insert from the same org-scoped transaction, and lock the item row so a price change mid-purchase can't charge the wrong amount.
