# Consult — database-optimizer (SIM-258)

SIM-258 consult (db-optimizer, read-only). Files read: ticket.md, db/migrations/20261216110000_lottery_schema.sql, src/server/points/{kudos,music-charge,balance,ledger,ranking,history}.ts, src/lib/points/sources.ts. I did not read unlock.ts in full (grep only). I did not read the audit writer. I did not check later migrations for a newer notifications_kind_check.

## Findings
- Ledger: the key `unique (org_id, member_id, source, ref)` (D168) applies to every source. The `points_ledger_source_check` and `points_ledger_sign_check` were last widened in 20261216110000 (steps 9, lines 312-323). The sign check lists the negative sources: purchase, reversal, music_upload, music_queue, music_skip, lottery_ticket. The `points_ledger_before_insert()` trigger (lines 326-346) holds a second list of rows a reversal may not point at.
- The TS source lists in `src/lib/points/sources.ts` mirror those checks:
  - `POINTS_SOURCES` mirrors the source check.
  - `SPEND_SOURCES` is the negative spends.
  - `NOT_EARNED_SOURCES = SPEND_SOURCES + music_refund + lottery_prize`.
  - `NOT_REVERSIBLE_SOURCES = NOT_EARNED + reversal`, used by `reversals.ts` and `history-format.ts`.
  - `EARNING_SOURCES` is derived.
- `balance.ts` builds `NOT_EARNED_SQL` and `SPEND_SQL` from those lists. `readMemberBalance` computes spend as the sum over all rows. Earned is the sum over rows not in `NOT_EARNED_SQL`.
- Spend lock: `lockMemberForCharge` in `music-charge.ts` runs `select 1 from members where org_id=$1 and id=$2 for no key update`. `unlock.ts` uses the same lock (grep line 64). The balance is read inside the transaction after the lock. `chargeMusic` plans against `readMemberBalance().spend`, then inserts.
- `kudos.ts` locks differently. It takes a `pg_advisory_xact_lock` per sender, then a pair lock, and uses `for key share` on the member rows. Replay in kudos is a lookup of `kudos.id = request id`. A row owned by another sender gives 409 `not_allowed`. The insert uses `on conflict (org_id,id) do nothing`.
- `ranking.ts` boards:
  - `EARNERS_SQL` counts only `source='kudos'` plus reversals of kudos rows, in a week window.
  - `SPENDERS_SQL` counts `SPEND_SQL` plus `music_refund` in the week.
  - `RICHEST_SQL` is the plain balance.
  - All three exclude admins and non-active members. The ticket's Top Hoa Hậu appears to be the earners board and Kẻ hủy diệt cookie the spenders board; confirm against PTS-08.
- `history.ts`: `HISTORY_COLUMNS` never selects `ref`, and there is no per-source join except the lottery one.

## Recommendations
1. Migration `db/migrations/<ts>_cookie_gifts.sql`.
   - Use `set local lock_timeout = '5s'`.
   - Create `cookie_gifts` with these columns and constraints:
     - Columns: org_id, id uuid, from_member_id, to_member_id, amount int, message text null, request_id, created_at timestamptz default now().
     - PK `(org_id, id)`.
     - FKs `(org_id, from_member_id)` and `(org_id, to_member_id)` to `members (org_id, id)`.
     - Checks: `from <> to`, amount > 0, and message null or `char_length <= 200`. Also consider `btrim(message) <> ''` or null.
     - `unique (org_id, request_id)`. Alternative, as in kudos: use the request id as `id` and drop the extra column.
   - Add ledger FKs `gift_sent_ledger_id` and `gift_received_ledger_id` `(org_id, id)`, each with a unique constraint. Add an insert-time match trigger like `lottery_tickets_before_insert`: sender row amount = -amount, receiver row = +amount, ref = gift id, members match.
   - Add an append-only guard (no update, delete or truncate), same shape as `lottery_tickets_guard`.
   - Indexes: `(org_id, from_member_id, created_at desc)` and `(org_id, to_member_id, created_at desc)`. The unique key covers replay.
   - Drop and re-add `points_ledger_source_check` with the 15 old sources plus `gift_sent` and `gift_received`.
   - Drop and re-add `points_ledger_sign_check` with `gift_sent` added to the negative list. `gift_received` falls into the positive branch.
   - Redefine `points_ledger_before_insert()`: add `gift_sent` and `gift_received` to the non-reversible list. The lottery body is the base; copy it exactly and change only that list.
   - Extend `notifications_kind_check` with a gift kind, keeping all 19 existing kinds including `kudos_received` and `lottery_result`. Re-read the latest definition first, since later migrations may have widened it.
   - Put the ledger check changes last in the migration (ACCESS EXCLUSIVE), as the lottery migration did.
   - Add a header comment with the later-widening rule and rollback note, per the lottery migration.
2. TS source lists.
   - Add both sources to `POINTS_SOURCES`. Keep the order identical to the check.
   - `gift_sent` goes in `SPEND_SOURCES`. That gives NEGATIVE, NOT_EARNED and the spenders board for free, and `SPEND_SQL` feeds `SPENDERS_SQL`.
   - Before doing that, check that celebration code and the history UI do not treat SPEND_SOURCES as shop purchases.
   - `gift_received` is not in NOT_EARNED (it counts as earned). Add it to `NOT_REVERSIBLE_SOURCES` explicitly: `[...NOT_EARNED, "reversal", "gift_received"]`. Otherwise `EARNING_SOURCES` and the UI would offer a reverse button on it. The DB trigger refuses it anyway.
   - Update the `sources.test.ts` partition tests.
3. Earners board.
   - Change `EARNERS_SQL` to `l.source in ('kudos','gift_received')`. Keep the reversal branch for kudos only.
   - The week filter uses `earn_month in (...)` plus `created_at`. For gifts `earn_month` comes from the trigger (`created_at` in Asia/Ho_Chi_Minh), so the filter stays exact.
   - A gift is a normal member-to-member row, so there is no self-gift concern (a DB check enforces from ≠ to).
   - The earners board header says "from other members". Update the comment.
   - Check the earners EXPLAIN test and index use (`points_ledger_org_month_member_idx` is partial at lines 49+; confirm the predicate still covers `gift_received`).
4. Balance: no SQL change beyond the lists. Earned all-time and monthly include `gift_received` automatically. The sender's earned is unchanged because `gift_sent` is in NOT_EARNED. Richest is unchanged (sum of amount).
5. History.
   - Add the counterparty name and message to the gift rows. `HISTORY_COLUMNS` selects no join for them, so add a left join to `cookie_gifts g on g.org_id = l.org_id and g.id = l.ref::uuid and l.source in ('gift_sent','gift_received')`.
   - Join `members` as other, on `case when l.source = 'gift_sent' then g.to_member_id else g.from_member_id end`.
   - Return `other_name` and `message`. Both are visible only to the owner of the ledger row.
   - The `ref::uuid` cast is only safe because the join is guarded by a source filter. Put the guard in a lateral or CASE so the cast cannot run on other refs, as the lottery join does. Do not widen `reason` to carry the message.
   - Update `toHistoryItem` and its DTO.
6. Service `gifts.ts`, in this order, in one `withTx`:
   1. Read points settings. If off, 409 `points_off`.
   2. Load the sender by the token sub with `for no key update`. Do this first, as unlock and music do. There is no `no_linked_member` path for super_admin, so keep the kudos refusal.
   3. Replay lookup by request id. A prior row from another sender gives 409 `not_allowed`. The same sender returns the first result with status 200. Do the replay before the balance and recipient checks, so a replay still succeeds after the balance dropped.
   4. Load the recipient in the scope org with `for key share`. Refuse `self_gift` with 422 first. Then refuse an inactive, leaving, invited or other-org recipient with 422 `not_found`. The ticket asks for 422 here, unlike kudos's 404. Do not reuse `POINTS_NOT_FOUND`.
   5. Read `readMemberBalance().spend` and refuse 422 `not_enough_points` if it is below the amount.
   6. Insert the `cookie_gifts` row with `on conflict (org_id, request_id) do nothing returning`. Zero rows means a parallel send took the id, so run the replay again.
   7. Insert the two ledger rows via `insertLedgerRow`, with `ref` = gift id (not the request id, if the two differ) and `actor` = the sender's sub. Then insert the audit row and `writeNotifications`.
   8. After the first write, only throws are allowed (R7).
   - A route-level 401/403 may only come from the auth wrapper.
7. Do not take `for no key update` on the recipient. Taking it on both rows would invite deadlocks between A→B and B→A. `for key share` does not conflict with `no key update`. Lock order stays: sender row, then recipient `key share`. Nothing takes a sender lock while holding the recipient's lock.
8. Concurrency guarantee. Two gifts from one sender serialise on the sender row lock, and the second reads the balance after the first commits. The ledger is append-only and the balance is derived, so no extra trigger is needed. A DB test should fire N parallel gifts at balance B and assert that the successes sum to at most B and that no balance goes below 0. Also test a recipient who spends at the same time (spend takes their own no-key-update lock; `key share` compatible, no deadlock).
9. Validator: `src/lib/validate/`. Amount is a positive safe integer, capped below int32 (the ledger column is `int`). Message: NFC-normalise, then check ≤ 200 code points (not `.length`), and trim or null empty. Request id is a uuid. The recipient is a uuid member id.
10. Tests: unit (validator, refusal order). DB tests: transaction and rows, idempotency (same sender, other sender with 409), the concurrent balance race, board sums (earners, spenders, richest), history text, org scope, and the previous-image check.

## Risks
- Rolling back to the previous image: its `NOT_EARNED_SOURCES` lacks `gift_sent`, so it would count the negative gift as earned for the sender, and it could offer reversal of `gift_received` in the UI. The DB trigger would refuse the reversal. It would also hit the notification kind check on its own writes? No: it never writes the new kind. State this in the migration header, as the lottery one did.
- Keeping the three source lists in sync (the migration check, the sign check and the trigger list, plus `sources.ts`) is the main drift risk. Add a DB test that parses the lists, or at least assert every `POINTS_SOURCES` entry inserts with a legal sign.
- Gift cycles can inflate the earners board (A→B→A). D233 says "Tính cả"; confirm no cap or per-pair limit is wanted. Same applies to the richest board with collusion. This is a product choice, not a bug.
- Messages are user text shown in the recipient's history and notification. Store it raw, and escape it in the UI. Do not put it in logs (R3).
- `ref` must satisfy `points_ledger_ref_check` (trimmed, 1-100 chars); a uuid text is fine.
- The `ref::uuid` cast in a history join is the failure-prone spot: the guard must be in the join condition.

## Open questions
1. Is the request id the gift id (as in kudos) or a separate column with its own unique key? The ticket says "request id" and a unique (org, request id), which suggests a separate column. Choose one and keep the ledger `ref` the same on both rows.
2. Is the Top Hoa Hậu board the existing weekly earners board? PTS-08 should confirm which board is which. The ledger `created_at` is also the board's time, so gifts count in the week they were sent.
3. Does the gift notification need a new kind (my assumption), or can it reuse `points_granted`? The text must show the sender name and message, so a new kind is better. Also check the notification entity type.
4. Do admins receive gifts? Admins are excluded from the boards by `members.tier` but may hold a balance. The ticket says "another active member", so allow it and keep them off the boards.
5. Can an Admin or super-admin grant (no member row) send? The kudos precedent returns `no_linked_member` 422. Confirm that for gifts.
6. What is the audit row shape and where is it written? I did not read it. Follow the closest existing precedent (grants / reversals).
