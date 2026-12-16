# SIM-216 security review

# SIM-216 security review: no blockers

**Verdict: no blockers (🔴 0, 🟡 0, 💭 3).** Every point in the checklist holds. I read the code with read-only tools only. I did not run `pnpm check:layers` or the test suites; the orchestrator's check results stand.

Files reviewed (all under `/home/user/wt-SIM-216`): `src/app/api/lottery/settings/route.ts`, `src/server/lottery/admin-settings.ts`, `src/lib/validate/lottery-settings.ts`, `src/lib/lottery/settings.ts`, `src/ui/gaming/*.ts(x)`, `src/app/(app)/configurations/gaming/page.tsx`, `src/server/lottery/settle.ts`, `src/lib/lottery/jackpot.ts`, `src/server/http/with-auth.ts`, `src/server/http/org-scope.ts`, `src/server/audit/write.ts`, `src/server/request/read-json.ts`, `db/migrations/20261216110000_lottery_schema.sql`.

## Checklist

1. **Only Admins (or the D86 super-admin grant) can read or write: holds.**
   - `GET` and `PUT` both use `withAuth(..., { tier: "admin" })` (route.ts:26-34, 37-55).
   - The tier comes from `accessFromToken` (token `orgRoles` plus the configured super-admin role) in `with-auth.ts:77-81`. `members.tier` is never read for authorization.
   - A super-admin `PUT` writes the `access.super_admin` audit row before the handler runs (with-auth.ts:101-112).
   - `route.test.ts:66` checks that a Manager or User gets 403 `forbidden` on both methods before any service mock is called.

2. **R7 (401/403 only from the wrapper, before side effects): holds.**
   - The handler's own error codes are 400 `invalid_request`, 422 `invalid_settings` + field, 409 `points_off` and 503 `unavailable`.
   - The `points_off` 409 is returned inside the transaction after the lock and `for update` read but before any insert or audit, so the rollback leaves nothing behind.
   - `settleQuietly` swallows settle errors and logs only the SQLSTATE.

3. **No mass assignment, extra keys or prototype pollution: holds.**
   - The validator requires exactly the 5 own keys (`own.length === KEYS.length && every hasOwn`, lottery-settings.ts:26). Extra keys, including `carried_jackpot`, `org_id`, `updated_by` or a `"__proto__"` own key from `JSON.parse`, are refused with 400.
   - Values are destructured one by one and rebuilt into a new object: no spread, no merge into existing objects.
   - The SQL has a fixed column list and bound parameters. `org_id` is always `$1 = scope.orgId` from the verified token. `carried_jackpot` is not in the insert or the `do update set` list. The DB test at admin-settings.db.test.ts:171 confirms it stays at 777 across saves.
   - No route writes `lottery_draws` directly. Draws are created only by `settleLocked`.

4. **Value ranges are enforced on the server, twice: holds.**
   - Types are checked first (boolean or number, otherwise 400).
   - `isLotteryInterval` uses the allowed-interval list. `inRange` requires `Number.isInteger` and the bounds [1,1000] / [0,100000]. JSON cannot carry NaN or Infinity, and `-0` is stored as 0.
   - The migration CHECK constraints match these ranges (migration lines 44-47).
   - `readJson` checks the content type and caps the body at 16 KiB.

5. **Audit row contents have no secrets: holds.**
   - `meta = { changed: { <field>: { old, new } } }` contains only the 5 setting values (booleans and small integers).
   - The actor sub goes in `actor_sub`, not in `meta`. There is no number, salt or commitment, and no row is written when nothing changed.

6. **A settings change cannot alter an open draw's price or time, or re-roll its number: holds.**
   - Each draw keeps its own copy of `ticket_price`, `draw_at`, `number` and `salt` from when it opened (settle.ts:242-257). The settings save never touches `lottery_draws`.
   - After a save, `settleLocked` opens a new draw only when no open draw is still selling (settle.ts:212). The existing draw is never updated or re-drawn.
   - The save locks in the same order as settlement (`lockLottery` "wait", then `lottery_settings for update`), so there is no deadlock and no interleaving with a settle.
   - DB test at admin-settings.db.test.ts:328 confirms a selling draw keeps `ticket_price` 10 after a price change.

7. **Responses never include the number or salt: holds.**
   - `readLotteryAdmin` selects only `draw_no, draw_at, carry_in, seed_added` plus revenue and ticket-count subqueries, and returns `drawNo/drawAt/jackpot/ticketsSold`. The kiosk part returns only `roomCode/roomName/roomDisabled`.
   - The client (`readView`) also rebuilds the view from known keys only.

8. **Error responses don't echo Postgres details: holds.**
   - An unhandled error goes to the wrapper's 500 `internal` and the log gets only `err.code`.
   - `logSettleFailure` logs the SQLSTATE only; a pg check error's `detail` would contain the number and salt.
   - The 422 body carries only `{code, field}`, and `field` is one of 3 fixed strings.

9. **R1, no server code in the client bundle: holds.**
   - `src/ui/gaming/*` imports only react, `next/link`, `../*` UI modules and `@/lib/*`: `lib/lottery/settings` (types and constants), `lib/lottery/types`, `lib/api/fetch`, `lib/tier`, `lib/nav`, `lib/presence/whos-here`.
   - The page imports only `@/ui`. Every server module starts with `import "server-only"`.

## Notes (💭, not blocking)

- 💭 **`GET` by a super-admin runs settlement writes with no access audit row** (route.ts:30, with-auth.ts:101). The wrapper writes the `access.super_admin` row only for non-GET methods. `GET /api/lottery/settings` calls `settleDue`, which can settle draws, pay prizes, write notifications and open a draw. These writes are system writes that would happen on any member's next page load (GAM-02), so the risk is low. Still, a super-admin read is not purely a read here. Follow-up: either accept it and say so in the D86 notes, or skip `settleQuietly` on `GET` when `ctx.access === "super_admin"`. The same pattern likely applies to the other lottery GET routes.
- 💭 **No explicit `"__proto__"` / `"constructor"` key test** in `src/lib/validate/lottery-settings.test.ts:51`. The exact-key-count check already refuses them, but a one-line test such as `JSON.parse('{"__proto__":{},"enabled":true,...}')` → `kind: "body"` would lock that in.
- 💭 **A changed `startingJackpot` applies to later draws in a pile-up of overdue draws** (jackpot.ts:61-79). `settleChain` keeps the stored carry and seed of the first due draw. Later due draws, whose stored values were only provisional, are re-seeded with the current `startingJackpot`. A save made while several draws are overdue therefore applies to all draws after the first. This is engine behaviour from before SIM-216, documented as "provisional", and limited to an Admin within the [0,100000] range. It is not a security issue; I mention it only so the spec (GAM-01/GAM-02) can confirm it.

## Follow-ups (out of scope)

- Decide the super-admin GET-settles behaviour across all lottery GET routes (note 1).
