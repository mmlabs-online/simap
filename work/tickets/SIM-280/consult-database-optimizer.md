**SIM-280 database consult** (read-only; nothing was run or changed)

## Findings
- **Fighter-slot pattern.** `db/migrations/20261223120000_pet_battles.sql:112-146` uses a slot table with PK `(org_id, member_id)`, filled by trigger. Banker and players span two tables, so partial indexes alone cannot enforce "one round per member".
- **Latest bodies to copy.**
  - `points_ledger_before_insert` and both ledger checks: `db/migrations/20261223150000_points_event_hold.sql`.
  - `map_items_seed`: `db/migrations/20261223130000_map_items_tet_more.sql` (101 rows, so the new body has 102). It is not the pet battles file.
- **Newest migration here** is `20261228110000`. Use for example `20261229100000_xidach.sql`, and check `origin/main` and open PRs first (I could not).
- **Sources.** `src/lib/points/sources.ts` lists them in check order. Top Hoa Hậu uses an allowlist (`kudos`, `gift_received`). The celebration list in `src/lib/points/celebration.ts:10` is also an allowlist. So neither picks up the new sources.
- **Limit gap.** SIM-280 makes `table.xidach` visible in the palette, but the one-per-room limit (`xidach_table_limit`) is in SIM-282.

## Recommendations
**Tables** (all `org_id`-first PKs and composite FKs, AC3)

`xidach_settings`: PK `org_id`, `enabled` default false, `updated_by`, `updated_at`. No row means off.

`xidach_rounds`
- Columns: `id`, `room_id` (no FK), `banker_id` (FK members), `min_bet`, `max_bet`, `bank`, `bet_total int not null default 0`, `status`, `deck smallint[]`, `banker_cards smallint[] not null default '{}'`, `banker_ended`, `deadline_at`, `request_id`, `opened_at`, `dealt_at`, `ended_at`.
- Status: `betting | players | banker | finished | cancelled`.
- Range checks: `min_bet >= 1`, `max_bet >= min_bet`, `bank <= 1000000000`, `max_bet <= bank / 2`, `bet_total between 0 and bank / 2`. Writing them with division avoids int4 overflow.
- State checks:
  - `(ended_at is null) = (status in live)`.
  - `betting` and `cancelled` have no deck and no `dealt_at`; the other states have both.
  - `cancelled` implies `bet_total = 0`.
- Unique `(org_id, banker_id, request_id)`.

`xidach_hands`
- Columns: `id` (needed as the ledger ref, although §4 does not list it), `round_id`, `member_id`, `seat`, `bet`, `cards smallint[] default '{}'`, `ended`, `result`, `amount`, `request_id`.
- `seat between 1 and 6`, `bet between 1 and 500000000`.
- Unique `(org_id, round_id, seat)`, `(org_id, round_id, member_id)`, `(org_id, member_id, request_id)`.
- `(result is null) = (amount is null)`, `result in ('win','lose','tie')`. `amount` is signed: win `bet` or `2*bet`, lose the negative of those, tie 0.

`xidach_seats` (the slot table, AC2): PK `(org_id, member_id)`, `round_id`, FKs to members and rounds, index `(org_id, round_id)`.

**Triggers for one round per member** (AC2)
- Rounds, after insert: add the banker's slot. When the status leaves live: delete all slots of the round. The 10 s reveal therefore does not hold members, which matches the spec.
- Hands, after insert:
  1. Run `update xidach_rounds set bet_total = bet_total + new.bet where ... and status = 'betting' and new.bet between min_bet and max_bet`.
  2. Raise 55000 if no row was updated.
  3. Insert the slot with no `on conflict`.
- The update locks the round row. That stops an orphan slot after a concurrent finish, makes "last of the bank" safe under parallel bets, and refuses late bets.
- The slot PK also refuses the banker betting on their own round.
- Constraint names map to errors: slot PK → `already_playing`, bank check → `bank_limit`, room index → `table_busy`. Look up the request id before inserting, so a re-send is not reported as a conflict.

**Indexes**
- Unique `(org_id, room_id) where status in ('betting','players','banker')` (AC2). It also serves the org-wide overdue scan.
- `(org_id, room_id, ended_at) where status = 'finished'`, for the reveal window.
- `(org_id, banker_id, opened_at)`, for the 10-rounds-without-a-bet limit and the FK.
- The hand unique keys and both PKs cover the history join by ref.

**Deck and cards**
- Store integers 0-51. `deck` is null until the deal.
- Permutation check: `cardinality(deck) = 52 and deck <@ full and deck @> full`, where `full` is the literal 0..51 array. Add `array_ndims = 1`.
- Hands and banker hold 0 or 2 to 5 cards, with no nulls and values within 0..51.
- No "next card" column is needed. Derive it from the dealt count under the round lock.

**Guard triggers** (cheap, in the lottery style)
- Rounds: no delete; finished and cancelled rows never change; `room_id`, `banker_id`, range, `bank`, `request_id` and `opened_at` are fixed.
- **A deck, once set, never changes** (GAM-17, never reshuffle).
- Hands: no delete; `round_id`, `member_id`, `seat`, `bet` and `request_id` are fixed; `cards` only grow by appending.

**Leave to the service**
- Hand values, results, payouts and the sum-to-0 rule. A sum trigger would have to join round and hand refs; test it instead (SIM-284).
- Deadlines, the 10 s table-busy window, check-in and distance, game or points off, `event_running`, rate limits, viewer filtering.
- The event hold race. The DB cannot guard it cleanly. SIM-283 should take the event hold advisory lock (`simap.points_event_hold:<org>`, `src/server/points/event-hold.ts:49`) in **shared** mode when opening, **before** the member row lock. The hold takes it exclusive.

**Ledger** (AC4, last in the file)
- Widen the source check with `xidach_hold` and `xidach_return`. Only `xidach_hold` is negative. Add both to the trigger's not-reversible list.
- `points_ledger_org_member_source_ref_key` already gives once per member and ref (round id for the banker, hand id for a player). No new index.
- `sources.ts`: add both to `POINTS_SOURCES` and `NOT_EARNED_SOURCES`, add `xidach_hold` to `NEGATIVE_SOURCES`, add neither to `SPEND_SOURCES`. Also add the history labels in `src/ui/copy/points.ts`.
- The largest return is 2,000,000,000, which fits int4. Write no row when nothing is left.

**Map item** (AC5)
- Replace the seed body from `tet_more` plus `('table.xidach','table xidach','games',3,2)`.
- Back-fill through `map_item_catalogs` with the `(built-in)` suffix, `on conflict (org_id, builtin_key) do nothing`, and the name-clash pre-check query in the header.
- In code (arena precedent): library and registry entry, `FIXED_SIZE_FIXTURES`, `return null` in `src/lib/layout-ai/brief.ts`, a placeholder atlas frame and the atlas test pins.

**Migration and checks** (AC1)
- `set local lock_timeout = '5s'`, expand-only, ledger ALTERs last.
- `scripts/schema-check.mjs`: add the key to the new-key list (line 1767), probably to the exclusion at line 7269, and add a section like "50 pet battles" (line 8222).
- DB tests: two openers, banker in one room and player in another, parallel last seat and last of bank, deck immutability, org scope, boards.

## Risks
- **Release order.** An older image would count `xidach_return` rows as earned, so SIM-280 must be live before SIM-283.
- **Rollback.** An image older than SIM-280 drops a placed table on read and deletes it at the next save of that room.
- **Deck in server logs.** A failed check on a round puts the whole row in Postgres `DETAIL`, including the deck, in the shared server's log. It happens only on a bug. The app must log SQLSTATE and id only.
- **Deadlocks.** Member sync locks all members in no particular order. SIM-283/284 need the `withBattleTx` retry (`src/server/pet-battle/tx.ts`). Lock order: advisory lock, member, round.
- **Deleted or disabled room.** A live round stays in the live index and keeps its slots until resolved. Resolution must not join `rooms`.

## Open questions
1. Should SIM-280 include the one-per-room limit? I suggest yes (one line in `src/lib/validate/layout.ts` plus the error code, as for `arena_limit`). Otherwise Admins can place two tables before SIM-282, and those rooms then fail to save.
2. `bet_total`, the hand `id` and `xidach_seats` are not in spec §4. They are derived or technical; the plan should state them so review does not treat them as scope drift.
