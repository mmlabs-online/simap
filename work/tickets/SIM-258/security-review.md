# Security review — SIM-258

## Attempt 1

Verdict: no blockers. No R1, R3, R6 or R7 violations found. One 🟡 should-fix; the rest are 🟢 confirmations and notes. No commands run; read-only.

Files read: db/migrations/20261221100000_cookie_gifts.sql, src/server/points/gifts.ts, src/app/api/points/gifts/route.ts, src/lib/validate/points.ts:206-250, src/lib/points/gifts.ts, src/lib/notifications/build.ts:192-201, the gift parts of src/server/points/history.ts:59-68 and src/server/points/ranking.ts:35-48; context: src/server/http/org-scope.ts, src/server/points/ledger.ts, src/server/points/balance.ts, src/server/http/with-auth.ts, src/server/points/reversals.ts:24.

### Findings

🟡 **Reversing a gift can push the recipient's balance below 0, and the sender is not refunded** (business-integrity risk, CWE-840)
- Evidence: migration lines 59-60 and 84-85 make `gift_received` reversible but never `gift_sent`. src/server/points/reversals.ts:24 says "the spend balance may go below zero".
- Risk: A gives B 500, B spends or re-gifts it, then an Admin reverses B's `gift_received`. B ends at -500 and A's -500 stays. Pre-existing reversal behaviour, but gifts make it reachable through transfers between members. Cannot be used to create cookies: reversal is Admin-only and only reduces balances.
- Fix: if the plan or D233 accepts this, record it in the decision and in the Admin reversal copy ("a reversed gift is not refunded to the sender"). Otherwise a follow-up: refuse reversal of `gift_received`, or write a matching refund row for the sender. Not a blocker in this ticket's scope.

🟢 **R6 org scoping is correct**
- Every query goes through `orgQuery` (gifts.ts:65, 78, 111, 129), which requires `org_id = $1` and binds `scope.orgId` from the verified token (org-scope.ts:21-24).
- Org-scoped composite foreign keys (migration:28-29) mean a recipient in another org fails at the DB as well as at the `not_found` refusal (gifts.ts:111-126).
- `readMemberBalance` sums only the sender's own ledger in the org. Ranking and history joins are scoped by `l.org_id` (history.ts:64-68, ranking.ts:42-43).

🟢 **Authorization: any active member can send, only to an active member of the same org**
- `withAuth({tier:"user"})` returns 401/403 and `member_deactivated` before the handler runs (with-auth.ts:81, 95).
- The sender is found by the token's `sub` (gifts.ts:68), never by an id in the body.
- The service re-checks that the sender is active (gifts.ts:108). Self-gifts are refused (gifts.ts:109) with a DB check too (migration:30). The recipient must exist and be active (gifts.ts:122, lib gifts.ts:19).
- Super-admins have no linked member: `no_linked_member` (gifts.ts:64-74).
- No role comes from `members.tier`.

🟢 **Overspend race and balance below 0 are handled**
- Sender row locked `for no key update` (gifts.ts:68) before the balance read (gifts.ts:118), the same lock other spends use.
- `spend <= 0 || amount > spend` returns `not_enough_points` (lib gifts.ts:20).
- Amount positive whole number ≤ int max (validate:238, migration:31); validator, amount check and ledger sign check block negative gifts (migration:68-72).
- A→B and B→A cannot deadlock: recipient lock `for key share` does not conflict with `for no key update`.
- 💭 `key share` does not block a concurrent deactivation of the recipient; harmless, the cookies stay in the ledger.

🟢 **Replaying another sender's request id is blocked**
- Replay lookup before any write; 409 `not_allowed` when `from_member_id` is not the caller (gifts.ts:89).
- Race on the same id: `on conflict do nothing` sends the loser through `replay()` → 409 (gifts.ts:135-143).
- The 409 carries no data; ids are unguessable client UUIDs.
- Same sender, different body: original gift (200), nothing written.
- Replays run before the sender-active check (gifts.ts:105-108); deactivated members are stopped by `withAuth`.

🟢 **Message handling is safe (R3)**
- No console/logger calls in any gift file.
- Audit meta holds only `toMemberId` and `amount` (gifts.ts:167).
- NFC + trim, control characters refused, ≤ 200 code points (validate:215-222), DB check (migration:32).
- Bound parameter (`$6::text`), no SQL injection.
- Notification carries a shortened excerpt (build.ts:199).
- 💭 The message is also copied into `points_ledger.reason` on both rows (gifts.ts:150, 158), so Admin views of member ledger reasons show gift messages. Kudos reasons already work this way; privacy/UX note to confirm with the spec, not a security defect.

🟢 **R7: no 401/403 after a write**
- Route returns 400/422/503 before the service (route.ts:15-24).
- Every service refusal comes before the first insert (gifts.ts:73-126).
- After inserts, failures only throw and roll back (gifts.ts:143, 161).

🟢 **R1 layers respected**: route imports server, lib and the auth wrapper; `gifts.ts` starts with `import "server-only"`.

🟢 **Migration safety**: table append-only (trigger rejects update/delete/truncate); `gift_sent` not reversible (migration:85); the history join casts `ref` to uuid only inside a source-guarded CASE (history.ts:65), covered by a DB test per impl-log.

### Follow-ups (out of scope)
1. Decide what an Admin reversal of a gift should do: refund the sender, refuse it, or document it as accepted (🟡 above).
2. Confirm in the spec whether Admins may see gift messages through ledger `reason` (PTS-16 says Admins see gifts in history like kudos, OQ-145). If not, keep the message only in `cookie_gifts`.
3. Gift cycles inflating Top Hoa Hậu: accepted in D233.
