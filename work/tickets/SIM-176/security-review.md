# SIM-176 security review

## Attempt 1

## SIM-176 security review, attempt 1 (read-only)

**Verdict: no blockers.** The new spend path holds up on every point you asked about. I found one should-fix (a follow-up, outside this ticket's plan) and a few notes.

I read `src/server/points/unlock.ts`, both new route files, `src/server/members/look.ts`, `src/lib/points/shop.ts`, `validateUnlockBody`, `src/server/points/ledger.ts`, the lock sites in `wardrobe/edit.ts` and `character-options/edit.ts`, the seed function, the `with-auth.ts` error logging, and the test names in `unlock.db.test.ts`. I did not run any checks; the results in the impl-log were taken as reported.

### What I verified

**Authorization and org scoping (R6)**
- Both routes use `withAuth` with tier `user`.
- The member is found from the verified `ctx.sub` with `org_id = $1` (`unlock.ts:63-65`), never from the body.
- Every query goes through `orgQuery` and filters on `org_id = $1`: the ledger lookup and insert, the item lock (`unlock.ts:99`), the ownership check (`:108`), the unlock insert (`:134-137`), the owned list (`:161-162`, a join on both `org_id` and `member_id`) and the look-save shop state (`:178`, `:186`).
- Another org's item id finds no row and answers 404 (`:103`); there is a DB test for it (`unlock.db.test.ts:243`).
- The replay lookup is limited to the caller's own member id (`ledger.ts:79`), so a `requestId` cannot reveal another member's purchase.
- A super-admin grant gets 422 `no_linked_member` (`unlock.ts:54`).

**R7: refusals before writes, no late 401/403**
- Neither new handler nor `unlockItem` returns 401 or 403.
- Every refusal (points off, replay to another item, member status, 404, already unlocked, hidden or free, balance) is decided before `insertLedgerRow` at `unlock.ts:122`.
- The route does the uuid, body and pool checks before calling the service.
- `item_locked` in the look save is thrown before the update (`look.ts:110`).

**Overspend and double-spend under concurrency**
- The member row is locked `for no key update` first (`unlock.ts:64`), so two unlocks by the same member run one after the other. Transactions run at READ COMMITTED, so the balance read at `:111` sees a purchase that committed first.
- Points are only ever debited by purchases and Admin reversals (I checked the server points code). The earn paths' `for key share` therefore not conflicting with this lock is correct.
- The item lock `for share` (`:99`) blocks the Admin edit's `for update`. The debit uses the price read after the wait, and there is a test for it (`:175`).
- Lock order: unlock takes member then item; Admin edit takes catalog then item; look save takes catalog then member. That is no cycle. `wardrobe_items_seed` only inserts with `on conflict do nothing`, so it takes no item lock that could close one.
- Idempotency: the replay check runs after the member lock. A parallel re-send with the same `requestId` waits, then returns 200 from the stored row. Replaying a `requestId` for a different item gets 409 `not_allowed` (`:81-82`). If the ledger insert reports no row inserted, the code throws instead of treating it as a replay (`:130`).
- Both unique keys act as a backstop: `(org, member, item)` on unlocks and `(org, member, source, ref)` on the ledger.

**Worn-before-pricing and points-off exceptions**
- An item counts as "worn" only if it is in the same key of the stored v2 look (`shop.ts:50`). After a reset to the derived look, `wornRefs` returns `{}`, so the exception cannot be reused.
- Unknown ids are refused as `not_allowed` before the locked check (`look.ts:107` before `:110`).
- Prices are read while the look save holds the catalog lock, which the Admin edit also takes (`inTx`). Unlocks are read while it holds the member lock, which conflicts with the unlock's lock. Both reads are consistent.
- The owned-overrides-hidden rule only applies to items in the member's own `wardrobe_unlocks` rows.
- A purchase row cannot be reversed (test at `:254`).

**Logs (R3)**
- Nothing new is logged.
- `with-auth.ts:115-118` logs only the error `code` on an unhandled error, so a pg unique-violation `detail` (which contains ids) never reaches the log.
- The thrown message at `unlock.ts:130` contains no ids.

### Findings

🟡 **The unlock request carries no expected price, so a member can be charged more than the price they saw.** (`src/lib/validate/points.ts:129-133`, `src/server/points/unlock.ts:120-124`)
- Risk: if an Admin raises the price between the member loading the picker and clicking Unlock, the debit is the new price, up to 10000 or the member's whole balance. Purchases are final and cannot be reversed.
- This is not overspend, and it follows the plan's contract, so it goes to follow-ups (R4), not rework.
- Fix: add an optional `expectedPrice` to the body. Compare it with `item.price` after the item lock and answer 409 `price_changed` (a new code) before any write. SIM-177 sends the price it displayed. Do this before SIM-177 fixes the client contract.

💭 **Points-off check is not locked** (`unlock.ts:69`). It reads `points_settings` without a lock, while turning points off takes `for update` (`settings-write.ts:66`). An unlock that started a moment before points were turned off can still commit. The window is tiny and the kudos and grant paths do the same. To close it, read the settings `for share` inside the unlock.

💭 **Item worn for free while points were off stays wearable when points come back on.** It counts as "worn" when points are turned back on and is kept until the member changes it. This matches OQ-143 and VIS-06 ("kept until they change it") and is not a bypass of the exception, but the spec does not say it outright. Consider one sentence in PTS-09.

💭 **Missing test for a parallel re-send with the same `requestId`.** The existing parallel tests use two different request ids. The real `apiFetch` re-send case is the same id twice, expecting one 201, one 200 and one purchase row. The logic handles it correctly; a test would pin it down.

🟢 Plan steps 4-6 are implemented as written.

### Follow-ups (out of scope)
- Expected-price guard (the 🟡 above), to settle before SIM-177.
- Spec PTS-09 line 2291 says "ref = item id"; the code follows PTS-01/D168 (ref = request id). The implementer already logged this.

### Files
- /home/user/simap-wt176/src/server/points/unlock.ts
- /home/user/simap-wt176/src/app/api/wardrobe-items/[id]/unlock/route.ts
- /home/user/simap-wt176/src/app/api/me/wardrobe-unlocks/route.ts
- /home/user/simap-wt176/src/server/members/look.ts
- /home/user/simap-wt176/src/lib/points/shop.ts
- /home/user/simap-wt176/src/lib/validate/points.ts
- /home/user/simap-wt176/src/server/points/unlock.db.test.ts
