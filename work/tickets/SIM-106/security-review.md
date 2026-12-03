# Security review — SIM-106

## Attempt 1

Agent: security-ai-generated-code-auditor.

**Verdict: PASS.** I found no blockers and nothing that must be fixed before merge.

**How I checked.** This session had no Bash, so I could not run `git diff` or the checks. I read the changed files on the branch working tree and compared them with `plan.md`, CLAUDE.md R1/R3/R6/R7, and the SIM-105 security-review follow-ups. CI still has to confirm green checks for R5.

### 🔴 Blockers
None.

### 🟡 Should-fix
None.

### 🟢 Notes (verified OK, plus small observations)

1. **Who can do what, and refusals from the auth wrapper only (AC1, R7). OK.**
   - `src/app/api/seat-sets/route.ts:21` sets GET to `tier:"user"`.
   - `route.ts:36` and `src/app/api/seat-sets/[id]/route.ts:35` set POST and PATCH to `tier:"admin"`.
   - The wrapper `src/server/http/with-auth.ts:73-111` returns 401/403 before the handler runs:
     - The tier comes from `accessFromToken(orgRoles, appRoles, orgAccess)`, which covers the D86 grant.
     - Super-admin writes need the access-audit row first, or they fail with 503.
   - The handlers themselves return only 404/400/409/422/503. Refusals come from:
     - `refuse(...)` returned before the transaction (`edit.ts:101`), or
     - `Abort` thrown inside `withTx`, which rolls the transaction back.

     So no 401/403 comes after a write.
   - The non-uuid check returns 404 inside the wrapper (`[id]/route.ts:24`), so it runs after auth. Authentication is never skipped.
   - There is no `DELETE` export (tested at `seat-sets-routes.test.ts:160`).
   - The route tests cover user → 403, no token → 401, and the super_admin grant (`seat-sets-routes.test.ts:76-119`).

2. **Org scoping (R6). OK.**
   - Every statement in `src/server/seat-sets/edit.ts` (lines 68-73, 84-90, 104-109, 113-120, 152-157, 173-179, 183-189) and in `seat-sets.ts:34-40` goes through `orgQuery`, with `org_id = $1` bound to `ctx.scope`, which comes from the verified token's `org`.
   - The INSERT takes `org_id` from `$1` (`edit.ts:117`); there is no client-supplied org.
   - The in-use count is scoped to `org_id = $1` (`edit.ts:177`).
   - Roles come only from the wrapper. The server code makes no role decisions.

3. **Cross-org existence does not leak. OK.**
   - An id from another org gives the same 404 as a random uuid (`edit.ts:158`; DB test `seat-sets-edit.db.test.ts:171-184`).
   - An item key that exists only in another org gives the same 422 `seat_set_item_invalid` as an unknown key (`edit.ts:74`; DB test l.87).
   - The `rooms` count in `item_in_use` counts only the org's own seats.
   - Unknown DB errors are rethrown, and the wrapper turns them into a generic 500 `internal`, logging only the SQLSTATE (`with-auth.ts:115-118`). No constraint names or values reach the client.

4. **Input validation. OK.**
   - `src/lib/validate/seat-sets.ts:24-65` checks strict keys; `isDefault`, `id` and art are refused with 400.
   - `name` goes through the shared `text()` normalizer with a 60-code-point limit.
   - `mode` must be in the enum, keys must pass `isMapItemKey` or be null, and `hidden` must be boolean.
   - The body is capped at 1024 B by `readJson`.
   - `nextSeatSet` (l.79-105) enforces the mode-required, unused-key and library group/footprint rules, plus "the default set cannot be hidden". The DB checks back this up through the `pg-error.ts` mapping.
   - `is_default` is never written by the API.

5. **Audit rows. OK.**
   - Exactly one `seat_set.create` or `seat_set.update` row is written, inside the same transaction as the write (`edit.ts:122-134`, `191-202`).
   - A no-op change returns before any write or audit row (`edit.ts:166`). A refused change rolls back, so it leaves no audit row (DB test l.125).
   - `actorSub` comes from `ctx.sub`. The audit meta holds no secrets.

6. **Lock order against the SIM-105 layout save. OK.**
   - The SIM-105 follow-up said: "lock only `seat_sets` and read seats without row locks." `updateSeatSet` does exactly that:
     - It takes `for update` on the single `seat_sets` row (`edit.ts:155`).
     - It reads seats with a plain `count`, without row locks (`edit.ts:176-177`).
     - Then it updates the set.
   - The layout save holds seats `for update` and then waits on the set `for share`. This edit never waits on seats, so no deadlock cycle is possible.
   - `for update` also conflicts with the foreign-key `KEY SHARE` of a concurrent seat insert. So the in-use count sees any seat that commits first, and a later insert waits. That closes the "count is 0, then a seat appears" race for mode and desk changes.
   - A new `desk_key`/`chair_key` triggers a foreign-key `KEY SHARE` on `map_items`. That is compatible with the layout save's `for key share` and with map-items edit's `for no key update`. Map-items edit never touches `seat_sets`, so there is no cycle there either.
   - The default-switch locking follow-up does not apply: Q5 keeps it out of scope, and the API never writes `is_default`.

7. **R1 and R3. OK.**
   - Routes import only `@/server/**` and `@/lib/**`.
   - `edit.ts`, `pg-error.ts` and `seat-sets.ts` start with `import "server-only"`.
   - `src/lib/validate/seat-sets.ts` imports only lib code.
   - There is no config, secret or env usage.

8. **Race on the 200-set cap (low, not security).** `createSeatSet` counts without a lock (`edit.ts:104-110`). Two creates running at the same moment at 199 sets could end at 201, and the GET `limit 200` would then hide one set. The impact is cosmetic, and only an Admin can trigger it. A per-org `pg_advisory_xact_lock` before the count would make the cap exact.

9. **Test gap (low).** The plan's AC3 row lists "desk change → same 409" as a DB test. `seat-sets-edit.db.test.ts:105-126` covers only mode changes (to `desk` and to `chair`). The desk-change path is covered only by the unit test of `mayBreakSeats`. The server code path is the same, so the risk is low; the main reviewer can decide whether the DB case is required.

10. **Unreachable branch (cosmetic).** In `seat-sets.ts:82-83`, when `name` is `undefined`, `nextSeatSet` returns `seat_set_item_required`. Neither create (the validator already requires `name` and `mode`) nor patch (a stored row always has both) can reach that branch.

### Follow-ups (out of scope)
- **SIM-121 (DB hardening, already planned):** enforce in the DB that the default set cannot be deleted or un-defaulted. Until then, A5 stands: only the app guard (no delete route, no `isDefault` field) protects the default set.
- **SIM-108 (seats POST with a set):** read the set `for share` before refusing a hidden one, and lock the room first. This follow-up from the SIM-105 review is still open.
- **A future default-switch ticket:** lock the old and new default rows `for update` in id order.
- **Catalog resize vs seat sets:** sets check the desk/chair footprint against the library, not the org's `map_items.w/h`. If a desk or chair item is ever resizable, `map-items` PATCH (`src/server/map-items/edit.ts:104-121`) does not count seat sets that use the item. Confirm that desk 2 × 1 and chair 1 × 1 items are `fixedSize`; if not, add a seat-set in-use check there.
- **Optional:** make the 200-set cap exact with an advisory lock (note 8).
- **Optional:** add the DB test for the desk-change 409 (note 9).
