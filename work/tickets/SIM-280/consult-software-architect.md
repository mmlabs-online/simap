# Consult: software-architect, SIM-280 (base for SIM-282 to SIM-288)

Read-only. I ran no tests and no DB. Paths are under `/home/user/simap/`. Code facts are cited; the schema and locks are proposals.

## Verdict
Copy the SIM-260 shape: settings table, main table, child table, and a trigger-filled "who is in a live round" table. No new pattern is needed.

Three things to settle in the plan:
1. The event-hold lock must come **before** the member lock when a round opens.
2. A "stand" must not send a room signal, or it tells the banker that a hand ended.
3. A release must be cut between SIM-280 and SIM-283. The current batch contains both.

## Findings

### 1. State machine
```
betting --cancel, or deadline with no bet--> cancelled
betting --deal (banker, 6th bet, or deadline with a bet)--> players
        \--banker dealt xì bàng / xì dách--> finished
players --all ended, or deadline--> banker
banker  --stand, or deadline--> finished
```
- **The reveal is not a state.** GAM-15 says the round is finished for every other rule once the 10 s start. Derive it from `ended_at + 10 s`.
- **Phase deadlines come from stored times, never from the time of the read:**
  - A late-settled players phase gives banker deadline = players deadline + 30 s.
  - `ended_at` is the theoretical end.
  - If all players end early, the banker deadline is that action's DB time + 30 s.

### 2. Columns

**`xidach_rounds`**

| Column | Note |
|---|---|
| `id`, `org_id`, `room_id` | PK (org, id). `room_id` has no FK. |
| `banker_id` | FK to members |
| `min_bet`, `max_bet`, `bank` | `min_bet >= 1`, `max_bet >= min_bet`, `bank <= 1000000000`, `bank >= 2 * max_bet::bigint` |
| `bet_total` | Default 0, check `bank >= 2 * bet_total::bigint`. Bank left = `bank - 2 * bet_total`, so do not store it. |
| `status` | `betting`, `players`, `banker`, `finished`, `cancelled` |
| `deck` | `smallint[]`, null until the deal. Check `cardinality(deck) = 52 and deck @> <literal 0..51>`, which forces a true permutation. |
| `banker_cards` | `smallint[]`, 2 to 5 cards once dealt |
| `deadline_at` | Not null exactly while the round is live |
| `open_request_id` | Unique (org, banker, open_request_id) |
| `opened_at`, `dealt_at`, `ended_at` | State check ties them, `deck` and `banker_cards` to `status` |

**`xidach_hands`**

| Column | Note |
|---|---|
| `id` | Ledger ref of the player |
| `org_id`, `round_id`, `member_id`, `seat`, `bet` | Unique (org, round, seat) and (org, round, member); seat 1 to 6 |
| `cards` | Null before the deal, then 2 to 5 |
| `ended` | Boolean |
| `result`, `amount` | Set together, from the player's side. Tie = 0, win = `bet` or `2 * bet`, lose = the negative. |
| `request_id` | Unique (org, member, request_id) |

**Not needed**
- **Version column for draws.** The request names the card count, checked under the round lock:
  - same count: draw
  - stored count is one more: replay, no new card
  - anything else: refuse
- **"Next card" pointer.** Next index = cards already dealt (banker + all hands), read under the round lock. It cannot drift.
- **"Banker has ended".** The banker ending and `finished` happen in one transaction, so `status` already says it. Spec §4 lists it as data; note this in the plan.

**Number size holds.** The largest banker return is `bank + 2 * bet_total <= 2 * bank`, and the largest player return is `4 * bet`. Both are at most 2,000,000,000, which fits `integer`.

### 3. One member, one round (AC 2)
- Add `xidach_participants` with primary key (org, member), filled only by triggers, like `pet_battle_fighters` (`db/migrations/20261223120000_pet_battles.sql:112-146`).
- **Round trigger:** inserts the banker, deletes all rows at the end, and refuses changes to an ended round, its banker or a `deck` already set. The last one enforces "never reshuffles".
- **Hand insert trigger:** runs `update xidach_rounds set bet_total = bet_total + new.bet where ... and status = 'betting'`, raises if no row matched, then inserts the participant. That one update takes the round lock and checks both status and bank.
- The same key refuses a banker who bets in their own round.
- One live round per room: partial unique index on (org, room) for the three live statuses. It also serves the overdue sweep.

### 4. Lock order

| Step | Locks, in order |
|---|---|
| Open | Event-hold advisory key **shared** → own member `for no key update` → insert |
| Bet | Own member `for no key update` → round `for update` |
| Deal, draw, stand, cancel | Round `for update` |
| Settle | Round `for update` → up to 7 members `for key share`, `order by id` → ledger rows → `finished` |
| Event hold | Same key **exclusive** (as today) → check live rounds → all members in id order (as today) |

- `for key share` is compatible with the lock every spend holds, so settlement and bets do not deadlock. `finishMatch` already does this (`src/server/pet-battle/store.ts:146-163`).
- **Remaining deadlock:** `src/server/identity/sync.ts:123-124` locks all members `for update` with no order. Seven members widen that window. Reuse the 3-attempt `40P01` retry in `src/server/pet-battle/tx.ts:13`. Ordering the sync is still an open SIM-264 follow-up.
- Read the DB clock **after** taking the round lock.

### 5. Event hold and event ranking
- **Hold.** `holdAllCookies` takes `simap.points_event_hold:<org>` exclusively, then all members (`src/server/points/event-hold.ts:49-103`).
  - If opening took the member first and the key second, the two would deadlock.
  - Settle overdue rounds in their own transactions before the hold's transaction.
  - Inside it, keep the replay answer first, then check live rounds after the key and return 409 `xidach_running`.
  - `returnHeldCookies` stays unchanged.
- **Ranking switch.** A plain read of `event_ranking_on` when opening and betting is enough. A round committed just before the switch counts as opened before it. Its winnings can land up to about 140 s into the event.
- **Stopping.** Nothing runs when an Admin switches off. The next request cancels a round without bets; a round with bets keeps its stored deadline.

### 6. Lazy settlement
- Reuse `src/server/pet-battle/settle.ts`: unlocked probe, one transaction per round, `lock_timeout 1s`, "wait" only for rounds that block the caller.
- `src/app/api/points/me/route.ts:20` needs a second own-round call (SIM-283 for the lapse, SIM-284 for the rest).
- An action that arrives after a deadline must settle first, then be judged. Otherwise a late draw changes the result.
- Auto-draw goes in seat order from the stored deck, then the banker.

### 7. Room signal `xidach`
- **Older server:** `parseRoomSignal` returns null for an unknown kind and the hub drops it (`src/lib/validate/room-signal.ts:29`, `src/server/realtime/hub.ts:164-166`).
- **Older browser tab:** `kindOf` returns null (`src/ui/checkin/useRoomEvents.ts:26-33`). Nothing breaks; those viewers just do not refresh.
- So the kind needs no early release. Add it in SIM-283 with the first sender.
- **Leak:** a stand changes no card count. A signal for it tells the banker that a hand ended, which GAM-17 forbids. Signal only on a bet, a draw or a phase change.

### 8. What must change in SIM-280

| Area | Files |
|---|---|
| Ledger SQL | Source check, sign check and `points_ledger_before_insert()`. Start from `20261223150000_points_event_hold.sql`, **not** the pet battle file, or the event hold sources are lost. |
| Sources | `src/lib/points/sources.ts`: both in `NOT_EARNED_SOURCES`, only `xidach_hold` in `NEGATIVE_SOURCES`, neither in `SPEND_SOURCES`. Append them in the same order as the SQL list. |
| Labels | `src/ui/copy/points.ts:179-202` is a `Record<PointsSource, string>`, so typecheck fails without them |
| Seed | `map_items_seed`: start from `20261223130000_map_items_tet_more.sql` (101 rows). New row goes right after `kiosk.lottery`: `'table.xidach', 'table xidach', 'games', 3, 2`. Plus a backfill. |
| Registry | A key constant, `src/lib/sprites/keys.json`, `FIXED_SIZE_FIXTURES` in `src/lib/map-items/library.ts:20` |
| AI generator | `itemRole` in `src/lib/layout-ai/brief.ts:30-31` |
| Atlas | `public/sprites/office.{png,json}` via `pnpm sprites:pack --keep-atlas` (placeholder), and `src/ui/announcements/officeScene.ts` |
| Counts 101 → 102 | `scripts/schema-check.mjs:1712-1726`; `library.test.ts:55-57,246`; `item-spec.test.ts:56-57`; `placement.golden.test.ts:93`; `layout.golden.test.ts:141`; `map-items.db.test.ts:643`. Golden snapshots change too. |
| Frozen key lists | `src/server/map-items/sql-sync.test.ts:147-157`; `schema-check.mjs:1767` and `:7269`; `scripts/sprites/committed-atlas.test.ts:108,961` |
| Docs | `db/migrations/README.md` |

**No change needed:** `balance.ts` (uses the constants), the Top Hoa Hậu and Kẻ hủy diệt queries in `ranking.ts` (they list included sources), `celebration.ts` (explicit list). The history join is SIM-288.

## Recommendations
1. **AC 1:** create the tables first and widen the ledger checks last, with `lock_timeout 5s`, as SIM-260 did.
2. **AC 2:** use the participants table and both triggers. Test all four role crossings, plus parallel inserts.
3. **AC 3:** put `org_id` in every key and FK; no FK on `room_id`.
4. **AC 4:** extend `sources.test.ts`, `points.db.test.ts`, `ranking.db.test.ts` and `reversals.db.test.ts`, and add a schema-check section like 50 and 51.
5. **AC 5:** add the AI exclusion here, not in SIM-282.
6. **Indexes now:** (org, banker, opened_at) for the opening limit, and (org, room, ended_at) where finished for the 10 s reveal. Pet battles needed a second migration for the same two (`20261223170000`).
7. **GAM-17 (R3):** comment `deck` and `cards` as secret in the migration. Never `select *` them, and log only the SQLSTATE and round id.
8. **Leave for later tickets:** the signal kind (SIM-283), `xidach_table_limit` (SIM-282), the hold check (SIM-284).

### Release order
Merging to `main` does not deploy; a `release/*` branch does (`.github/workflows/release.yml:23-25`).
1. Merge SIM-280 (SIM-279, SIM-281 and SIM-282 may join), cut a release and confirm it is live.
2. Then merge SIM-283 and SIM-284, with no release cut between them.
3. SIM-285 to SIM-287, then SIM-288 shows the switch.

## Risks

| Risk | Mitigation |
|---|---|
| Batch `2026-12-29-1` holds SIM-283 but not SIM-284, so `main` could hold a game that takes bets and never deals | Hold the SIM-283 merge until the SIM-280 release is live, then let no release go out before SIM-284 |
| The switch is only hidden in the UI (SIM-282), so an Admin could still call the settings API | Refuse enabling on the server until SIM-288 |
| Rolling back below SIM-280 after round rows exist counts returns as earned | State it in the migration header; roll forward only |
| An older image drops a placed table on read and deletes it at that room's next save | Same as the arena; document it |
| Another map item ticket replaces `map_items_seed` in parallel | Recheck `origin/main` and open PRs just before merge |
| Between SIM-280 and SIM-282 an Admin can place two tables in a room, with placeholder art | Accept, as with the arena. SIM-282 must let a room with two delete one. |

## Open questions
None blocks SIM-280. Defaults:
1. **Overdue reveal:** if nobody reads the round until after its theoretical end + 10 s, the table shows no reveal. Default: the player still sees the result in their own latest round (SIM-284, SIM-286).
2. **"Banker has ended" in spec §4:** default is to express it through `status` and note it in the plan. No spec change.
3. **Order the member lock in `sync.ts`?** Default: keep it a separate follow-up, done before or with SIM-284.
