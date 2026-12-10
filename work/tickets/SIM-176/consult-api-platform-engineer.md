## SIM-176 consult (API platform): unlock API + item_locked enforcement

All paths are under /home/user/simap-wt176.

### Findings (evidence)

1. **Schema from SIM-175 supports the whole design**
   - `db/migrations/20261211100000_wardrobe_shop.sql:10-12` adds nullable `wardrobe_items.price`, CHECK 1..10000.
   - `:14-30` creates `wardrobe_unlocks`. It has unique (org, member, item) at `:23`, unique (org, ledger_id) at `:24`, and composite FKs to members, items and the ledger.
   - The ledger key `(org_id, member_id, source, ref)` is unique (`20261209120000_points_ledger.sql:26`). `ref = item id` therefore already gives a second idempotency backstop. The ref length check is fine for a uuid.
   - The sign check forces `purchase` amount < 0 (`:33`). Purchases are not reversible (`src/server/points/reversals.ts:60`), so "final" is already enforced.

2. **No unlock code exists yet.** A grep for `item_locked`, `already_unlocked` and `not_enough_points` finds nothing in `src`. `src/server/points/unlock.ts`, the route and `src/lib/points/shop.ts` are all new.

3. **Writer and balance helpers to reuse**
   - `insertLedgerRow` (`src/server/points/ledger.ts:41-66`) swallows every conflict through a bare `on conflict do nothing` (`:52`). Its doc comment (`:38-40`) says to call `findLedgerRowByKey` (`:69`) after `inserted: false`.
   - The balance helper is `readMemberBalance(...).spend` (`src/server/points/balance.ts:14-35`). It sums every ledger row of the member, so purchases are included as negatives.
   - There is no spend path yet. Earning paths only add positive rows.

4. **Lock precedents**
   - Per-actor `pg_advisory_xact_lock` is the pattern for budget checks (`kudos.ts:66-74`, `grants.ts:47-55`).
   - Item-row `for update` is already used by the admin price edit, which runs inside `lockOptionCatalog`. That takes the catalog row `for update` first (`src/server/wardrobe/edit.ts:23-27`, `src/server/character-options/edit.ts:58-90`).
   - The look save takes the catalog lock, then the member row `for update`, then reads options without locking items (`src/server/members/look.ts:47-62`).
   - Reversals lock the ledger row, not the member (`reversals.ts:42`).

5. **Look-save enforcement point**
   - `saveOwnLook` calls `refusedKey(look, worn, opts, LOOK_V2_KEYS)` and maps any refusal to 422 `not_allowed` (`look.ts:100-101`).
   - `refusedKey` is in `src/lib/character-look/refs.ts:81-95`. Its worn-exception pattern `row.hidden && worn[key] !== id` is the model for the priced-item rule.
   - `LookOptions.items` has no `price` (`src/lib/character-look/types.ts:48-54`). `readLookOptions` selects without `price` (`src/server/character-options/look-options.ts:46`).
   - `top` resolves to slot top or outfit (`refs.ts:69-70`).
   - Only `saveOwnLook` goes through `withLookLock`. `resetOwnLook` writes null, which is always allowed.

6. **Route conventions**
   - Use `withAuth` with `{ tier: "user" }` (`src/app/api/me/look/route.ts`).
   - Validate a canonical uuid, else 404 (`src/app/api/wardrobe-items/[id]/route.ts:15`).
   - Return `apiError(status, code)`, with `Cache-Control: no-store`.
   - The points-off answer is the existing `POINTS_OFF` (409 `points_off`, `src/server/points/history.ts:21`). `POINTS_NOT_FOUND` is 404 (`:22`).
   - The existing `GET /api/wardrobe-items` is tier user (`src/app/api/wardrobe-items/route.ts:14-22`). The spec has no explicit Owned endpoint.

### Recommendations

**R1. Unlock route and service (AC 1, 2, 4)**
- Route: `POST /api/wardrobe-items/[id]/unlock`, tier user, no body. This keeps the existing `wardrobe-items` namespace rather than a new `/api/wardrobe/**`. The ticket's file hint `src/app/api/wardrobe/**/unlock` is only a hint, so confirm the path in the plan.
- Service: `src/server/points/unlock.ts`, `unlockItem(pool, scope, ctx:{sub}, itemId)`, running in `withTx`.
- Proposed lock order, with no cycle against the other paths:
  1. Member row by `sub`, `for no key update`. Check `status != deactivated` and `left_org_at` / `removal_requested_at` as `kudos.ts:42` does. This serialises one member's unlocks, and a look save for that member via `look.ts:56`.
  2. `readPointsSettings(c, scope).enabled`, else `POINTS_OFF`.
  3. Item row `select ${ITEM_COLS} ... where org_id=$1 and id=$2 for share`. This is the carry-over from SIM-175. It blocks the admin `for update` at `edit.ts:27`, so the price read and the debit are consistent. A missing item, or one in another org, gives 404 `not_found` (org-scoped query, R6).
  4. Check `price`, then existing unlock, then balance, then insert.
- Do not take the catalog lock. It would serialise every look save and edit in the org. The admin path is catalog then item and the look path is catalog then member. Unlock takes member then item and never the catalog, so there are no cycles. Document this order in a comment.
- A member-row lock alone does not stop concurrent earn inserts: those take only `for key share` on the member, and `for no key update` does not conflict with it. A concurrent earn can only raise the balance, so this is safe. A concurrent reversal can lower the balance (see Risks).
- Do the balance check under the same locks: `readMemberBalance(c, scope, memberId).spend >= price`, else 422 `not_enough_points`. Parallel unlocks by one member serialise on the member row, so they cannot overspend (AC 2).
- Order of checks, so refusals come before any write (R7): points off, item found, price set, already unlocked, balance. Then `insertLedgerRow` (source `purchase`, amount −price, ref = item id, reason null, actor = `ctx.sub`). Then insert the unlock row with `ledger_id`, `on conflict (org_id, member_id, item_id) do nothing`.
- Throw on any unexpected `inserted:false` or conflict, so the whole transaction rolls back and exactly one purchase row plus one unlock row is written (AC 1). Do not treat 0 rows as a replay (see `ledger.ts:38-40`).
- Do not use 401/403 anywhere in the handler (R7). Only the wrapper emits them.
- Consider an audit row (`writeAudit` with ids and the amount only, PTS-10). The spec does not require one for unlocks, so this is optional and an open question.

**R2. Idempotency and final semantics**
- A re-send on an already-unlocked item should return 409 `already_unlocked` and write nothing. The check runs before the balance check, so a re-send does not turn into `not_enough_points`.
- The pure DB backstop is the (org, member, item) unique key plus the ledger key.
- Return the new state on success: 201 with `{ unlock: { itemId, unlockedAt, price }, spend }`. The balance is useful for SIM-177 UI.
- Add no refund or undo path. A `purchase` reversal is already refused as `not_reversible`.

**R3. Pure rules in `src/lib/points/shop.ts` (unit tests, AC 3)**
- `canUnlock(price, spend, owned)` and `isItemLocked({ price, hidden, owned, wornNow, pointsEnabled })`:
  - a locked item has `price != null`, points are enabled, it is not owned, and it is not worn in the same key now.
  - points off means free.
  - an owned item is never locked.
- Keep the price-to-state mapping in one place so the look save and the DTO state share it.

**R4. Look save (AC 3)**
- Extend `LookOptions.items` with `price: number | null`.
- Extend the `readLookOptions` select with `price` (`look-options.ts:46`), and the structural type in `src/lib/character-look/types.ts:48-54`.
- In `saveOwnLook` (inside `withLookLock`, so member-row-locked and consistent with unlock), load:
  - `points_settings.enabled`.
  - the member's `wardrobe_unlocks` item ids.
- After `refusedKey`, add a lock check. It uses the same worn exception as `refusedKey`, by key:
  - for each ref whose item is priced, not unlocked, and `worn[key] !== id`, answer 422 `item_locked`.
  - the worn-before-pricing exception is the same `worn[key] === id` test used for hidden items.
- Add `item_locked` to `LookRefusal`/`LookOutcome` (`look.ts:12-16`) and to the route mapping. The route already forwards `r.code`.
- Order: the hidden/unknown ref check first (`not_allowed`), then `item_locked`. Say this in the plan so tests pin it.
- Ranking is not relevant here.
- Points are off, so a "free" check must not read the unlock table at all.
- Cross-member read: query `wardrobe_unlocks` with `org_id = $1 and member_id = $2` only.

**R5. "Owned" list (scope bullet 3)**
- Prefer extending the existing member-readable listing rather than a new route. For example, `listWardrobeItems` could return `ownedItemIds` for the caller. Alternatively, add `GET /api/me/wardrobe-unlocks`.
- It must return the owned item ids even when the item is hidden or repriced, and must not depend on the item's current `hidden` state.
- Org-scoped by the token's member only (R6).
- Decide whether the DTO carries per-item state (`locked`/`owned`) or just `price` and `ownedIds`. The latter is smaller and avoids changing the item DTO shape. `price` is already in the DTO per SIM-175.

**R6. Tests (AC 1-4, R5)**
- Unit: shop rules (every cell of the exception matrix); route tests for 404 on a bad uuid, 404 on another org's item (model on `src/app/api/points/points-routes.test.ts`); look-save refusal mapping.
- `test:db`:
  - one unlock writes exactly 1 purchase row and 1 unlock row.
  - 422 `not_enough_points` writes nothing.
  - a re-send gives 409 and writes nothing.
  - two parallel unlocks with a balance enough for one: exactly one succeeds. Use two different items, and also the same item.
  - an unlock racing an admin price change: the debit equals the price that was read.
  - a look save with a priced, locked item gives 422 `item_locked`.
  - a look save succeeds when the item was worn before being priced.
  - a look save succeeds when points are off.
  - owned items still wearable and listed after hide and reprice.
  - another org's item gives 404.
- Update `scripts/schema-check.mjs` only if the schema changes (it should not).

### Risks

- **Reversal can drive spend balance negative or below a past purchase.** Reversals lock only the ledger row (`reversals.ts:42`), not the member. A reversal landing after an unlock check cannot be blocked. This is a legitimate admin action, and the balance check only needs to hold at spend time. State this explicitly in the plan and the code comment: the guarantee is "no overspend among purchases", not "never negative".
- **Lock-order drift.** If the implementer takes the catalog lock in unlock, or the item row before the member row, a deadlock with the look save or admin edit becomes possible. Pin the order in a comment and add a db test.
- **`insertLedgerRow` swallowing a conflict.** It would hide a real constraint violation as `inserted:false`. Handle it as in R1 (throw, do not replay).
- **`item_locked` after a write.** Do all lock checks before the member update in `saveOwnLook`, and keep it inside the transaction (R7).
- **Seed race.** `lockOptionCatalog` runs `wardrobe_items_seed`. Item rows must already exist when unlock looks one up. If the org was never seeded the item is a 404, which is acceptable.
- **Public contract.** The new codes (`not_enough_points` 422, `already_unlocked` 409, `item_locked` 422) become frozen once the UI ships. Fix the names and statuses now (they match the spec).

### Open questions

1. Is a re-send of the same unlock a 409 `already_unlocked` only (this report's reading), or a 200 with the same result when it is the same request? The spec lists both "409 already_unlocked" and "idempotent". Recommend 409 with no write.
2. Unlocking a hidden item: refuse (404 or 422)? Unlocking a free item (price null): 422 with a new code, e.g. `not_priced`, or reuse `not_found`? The spec is silent on both.
3. When points are off: does unlock return 409 `points_off`, matching the other points endpoints? (Recommended.)
4. May a member newly wear an item that is owned but hidden by the admin? The spec says Owned items are kept in the picker. VIS-06 refuses hidden items unless worn. Recommend letting ownership override hiding only for display, and keeping the VIS-06 rule for wearing, unless Ming says otherwise.
5. Route path: `/api/wardrobe-items/[id]/unlock` (matches the repo) versus the ticket's `src/app/api/wardrobe/**/unlock`.
6. Is an audit row wanted for unlocks (ids and amount only)? The spec says nothing.
7. Should an unlock be refused for a member who has a pending removal or left the org (as in `kudos.ts:42`)? Recommend refusing with 403 `member_deactivated` from the service only if that already exists elsewhere as a domain code. Otherwise use 422 `not_allowed`, because R7 reserves 401/403 for the wrapper.
