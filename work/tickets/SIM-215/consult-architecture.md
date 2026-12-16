# SiLoteri architecture consult (2026-12-16, /idea)

## SiLoteri consult (read-only)

### Findings (what the code has today)
- **Ledger** (`db/migrations/20261209120000_points_ledger.sql`, widened in `20261211120000_points_music_costs.sql`). It is append-only, with triggers that block update, delete and truncate. The idempotency key is `unique (org_id, member_id, source, ref)` (D168). `amount <> 0`. Signs are fixed per source by `points_ledger_sign_check`. `points_ledger_before_insert()` refuses reversals of spend and refund rows. The source list is mirrored in `src/lib/points/sources.ts` (`SPEND_SOURCES`, `NOT_EARNED_SOURCES`, `NOT_REVERSIBLE_SOURCES`).
- **Balance** is `sum(amount)` over the member's org rows (`src/server/points/balance.ts`). "Earned" leaves out `NOT_EARNED_SOURCES`.
- **SIM-213** (`20261216100000_points_limits_weekly.sql`) only relaxes checks on kudos and Manager budgets. It does not affect a lottery.
- **PTS-12 spend flow** (`src/server/points/music-charge.ts`) is the template to copy:
  1. `lockMemberForCharge` takes `select … from members … for no key update`.
  2. `planOf` reads prices and the balance and checks `expectedPrice`.
  3. `insertLedgerRow` writes with ref = the request id, and throws on conflict.
  4. Refunds use positive rows with ref = the item id and actor `system`, `on conflict do nothing`.
- **Jukebox fixture**:
  - It is a built-in `map_items` row seeded by `map_items_seed()`, redefined in 6 migrations, latest `20261209140000_map_items_decor.sql`, with a backfill for existing orgs.
  - "One per room" is a pure validator rule: `src/lib/validate/layout.ts:170` (`jukebox_limit`). It is also mapped in `src/lib/layout-ai/compile-gate.ts:69` and `src/lib/layout-editor/save-errors.ts`.
  - `src/server/layout/save.ts:211` deletes and re-inserts every sprite fixture on each save, so fixture ids are **not stable**. The kiosk is located by `sprite_key` plus `tile_x/tile_y`.
- **Time-based events**: there is **no cron or scheduler**. The pattern is lazy work under `pg_advisory_xact_lock(hashtextextended('simap.<feature>:'||org_id, 0))`, used in more than 10 places. Notifications also purge lazily. The only timers are in-process sweeps of in-memory state.
- **Realtime**:
  - Postgres `pg_notify` sends "ids + kind" signals (D93) on `simap_room_events` through `notifyRoom()` (`src/server/realtime/notify.ts`), delivered on commit. A process-local `signalRoomLocal()` also exists.
  - Kinds are in `src/lib/realtime/signal.ts` (`presence|chat|positions|emotes|music`).
  - Clients use SSE and refetch the state on a signal, with a polling fallback (`src/ui/checkin/usePositions.ts`, `src/ui/music/useRoomMusic.ts`).
  - Member signals (`simap_member_events`) carry notifications.
- **PRE-09 positions are server-known, but memory only**: `src/server/realtime/positions.ts`, a single instance per §8.
  - The store holds the validated destination tile per `org:room:member`. `setOwnPosition` checks visibility, an active check-in in that room, and that the tile is walkable on the saved layout.
  - No entry means the member is at their own seat (`own_seat` clears the entry). Entries are cleared on check-out, a layout change and the day change.
- **NTF-01** (`src/server/notifications/write.ts`): rows go out with `m.sub <> actorSub`, so a member's own action notifies nobody. Each new kind needs `notifications_kind_check` widened (drop and re-add the full list).
- **PTS-14 celebration** is driven by ledger history (`src/lib/points/celebration.ts`, `CELEBRATED_SOURCES` plus the `CelebrationLine` kinds). It is not driven by notifications.
- **Settings**: there is `org_settings` (season only) and `points_settings` (wide; music prices were added there). Configurations sub-pages live in `src/lib/nav.ts` (`*_PATH` and the Admin item list) and `src/ui/configurations/*`.

### 1. Data model and settlement
**Recommendation (ties to R2, R6):** three new org tables, all with a composite `(org_id, id)` key and composite foreign keys, as in the ledger.

- **`lottery_settings`** (pk `org_id`): `enabled bool default false`, `interval_hours int default 4`, `ticket_price int default 10`, `default_jackpot int default 1000`, `per_draw_cap int default 10`, `updated_at`, `updated_by`.
  - Checks: interval in (1,2,3,4,6,8,12,24), so draws align to UTC+7 midnight boundaries; `ticket_price >= 1` (0 would violate `amount <> 0`); `default_jackpot >= 0`; `per_draw_cap >= 1`.
  - Use a separate table rather than more `points_settings` columns, so the Gaming page and the Points page do not share a writer.
  - Feature gate = `points_settings.enabled AND lottery_settings.enabled`.
- **`lottery_draws`**:
  - Columns: `seq int`, `opens_at`, `closes_at`, `jackpot_start int` (carry-in), `status text check in ('open','settled')`, `commit_hash bytea not null`, `seed bytea not null`, `winning_number smallint null`, `winner_tickets int null`, `share int null`, `carry_out int null`, `settled_at null`.
  - Constraints: `unique (org_id, seq)`; **partial unique index `(org_id) where status = 'open'`** (one open draw per org); `check (status = 'open') = (winning_number is null)`; `closes_at > opens_at`.
  - Index `(org_id, closes_at desc)` for history.
- **`lottery_tickets`**:
  - Columns: `draw_id`, `member_id`, `number smallint check (0..999)`, `price int` (snapshot at purchase), `ledger_id` with a foreign key to `points_ledger (org_id, id)`.
  - It should be append-only, like kudos.
  - Indexes: `(org_id, draw_id, number)` (winner lookup) and `(org_id, draw_id, member_id)` (cap count). Optionally `unique (org_id, draw_id, member_id, number)`; see the open questions.
  - Revenue = `sum(price)` of the draw. No mutable jackpot counter.
- **Ledger sources**:
  - `lottery_ticket`: negative, one row per buy request covering N tickets, ref = request id. Add to `SPEND_SOURCES`.
  - `lottery_win`: positive, ref = draw id, one row per winning member per draw, which makes payouts idempotent by the D168 key.
  - Optionally `lottery_refund`.
  - Put all of them in `NOT_EARNED_SOURCES`, so ranking and "earned" are not inflated, and in `NOT_REVERSIBLE_SOURCES`.
  - Redefine `points_ledger_before_insert()` with the whole body copied, as the music migration did. Keep `checkin` and the music sources in the widened checks (the migration comments require this). Add `lottery_win` to `CELEBRATED_SOURCES` with a new line kind.
- **Kiosk**:
  - Add a `lottery_kiosk` built-in row: redefine `map_items_seed` plus a backfill, copying the jukebox migration pattern including the name-clash note.
  - Add a **partial unique index `layout_fixtures (org_id) where sprite_key = 'lottery_kiosk'`**. A save in room B races with one in room A on the index, and the loser gets 23505. Map that in `save.ts` to 422 `kiosk_limit`, and add the per-room validator rule (`>1`) plus the compile-gate and save-error codes.
  - Within one save the delete runs before the insert, so moving the kiosk inside its room still works.
- **Lazy settlement** in `src/server/lottery/settle.ts`, called at the start of every lottery GET and POST:
  1. A cheap unlocked read; if the open draw has `closes_at > now`, do nothing.
  2. Otherwise take `pg_advisory_xact_lock('simap.lottery:'||org)`, then use `clock_timestamp()` (not `now()`) as the decision time, because the transaction may have waited on the lock.
  3. Re-read the open draw `for update`; if it is already settled, stop (idempotent).
  4. Compute `pot = jackpot_start + revenue`, `n = count(tickets where number = winning)`.
     - If `n > 0`: `share = floor(pot/n)`, `carry = pot - share*n`. Insert one `lottery_win` per member (`share × their winning tickets`, ref = draw id, actor `system`, `on conflict do nothing`), and the next draw starts at `default_jackpot + carry`.
     - If `n = 0`: the next draw starts at `pot`.
  5. Update the draw `where status = 'open'`.
  6. Insert the next draw at the boundary from the current settings:
     - `opens_at = closes_at` if that is still in the future, else the latest boundary ≤ now.
     - Missed periods with no tickets collapse into one; the jackpot is unchanged because there was no revenue.
  7. Write notifications, then `notifyRoom(kioskRoom, 'lottery')` (the new kind), all in one transaction.
  - A GET must not stall the room at T=0: use `pg_try_advisory_xact_lock`. If busy, return the current state with `settling: true`. Clients jitter their refetch by 0–2 s.
- **Buy** (POST, one transaction), lock order: lottery advisory lock → settle if due → member row `for no key update`.
  1. Check gates, the cap (count in this draw plus N ≤ cap), `expectedPrice`, and the balance.
  2. Insert one ledger row (`-price*N`) and N ticket rows with the `ledger_id`, then send the `lottery` room signal.
  3. A replayed request id gets `inserted: false` → `findLedgerRowByKey` → return the same tickets. This avoids a double spend on a retry.
- **Commit-reveal**:
  - When a draw opens, generate `seed = randomBytes(32)` in Node and store `commit_hash = sha256(seed ‖ draw_id)`.
  - `winning = first uint32 of HMAC-SHA256(seed, draw_id‖closes_at)`, reduced to 0–999 by rejection sampling. Do not use a plain `mod`; the bias is tiny but needless.
  - The API returns the seed only for settled draws. Put a pure `verifyDraw()` in `src/lib/lottery/` and unit-test it (R5).
  - Never log the seed (R3).

### 2. Proximity, server-side (feasible)
- **Recommendation:** use a pure helper `src/lib/lottery/near.ts`.
  - "Within 2 tiles" = Chebyshev distance from the member's tile to the kiosk footprint rectangle (w and h from the map-item spec). It must be pinned in the spec.
  - The server:
    1. Finds the kiosk in `layout_fixtures`, giving the room and tile.
    2. Requires the member's active check-in to be in that room (the same query as `setOwnPosition`).
    3. Takes the member's tile from `getPositions().store.get(org, kioskRoom, member)`, or, if there is no entry, from their seat's tile.
  - It refuses with 422 `not_near_kiosk`.
- **Risks:**
  - **This depends on the single-instance §8 assumption.** Positions are per process; a second instance breaks the check.
  - **A restart wipes positions**, so the member falls back to their seat and must walk again. This is benign.
  - **The server stores the destination tile, not the walked path.** A client can "teleport" by posting a target tile directly, within the move rate limit. That is the same trust level the UI already has; accept it and note it.
  - **A buy can be accepted before the sprite visually arrives.** This is cosmetic.
- **Fallback:** client-only proximity is not acceptable. The buy route is a plain API that anyone can call from anywhere.

### 3. Realtime
- **Recommendation:**
  - Add `'lottery'` to `ROOM_SIGNAL_KINDS`. Send it with `notifyRoom` on the kiosk room after each buy (jackpot change) and each settle.
  - Kiosk viewers refetch `GET /api/lottery` (one route group under `src/app/api/lottery/**`; R1). The payload is `serverNow`, the current draw (`seq`, `closesAt`, `jackpot`, `commitHash`, `myTickets`) and the last result (`number`, `seed`, `winnerCount`, `share`, `settledAt`).
  - The LED countdown runs from the `serverNow` offset, the way music sync does.
  - At 0 the client requests a refetch, which triggers the settle. When `last.id` changes, every viewer plays the rolling-digit animation keyed by draw id. A viewer arriving within N seconds of `settledAt` joins mid-roll. Use the existing polling fallback.
  - The Portal → Cookies section fetches on open only.
- **Risk:** if nobody views the kiosk, the draw settles at the first lottery request after `closes_at`, so the winner is notified late. Optionally add a cheap due-check to an endpoint that is hit often, such as the notifications list GET, and settle there.

### 4. Risks
- **R2:**
  - Several High migrations are needed. They are all expand-only: widen the ledger source, sign and trigger; widen the notification kind; redefine the seed; add new tables and indexes.
  - The previous image never writes the new sources or sprite. It refuses `lottery_kiosk` as an unknown sprite, so it cannot place a second one.
  - Copy the full lists in every drop and re-add.
  - The partial unique index on `layout_fixtures` is built under a lock, but the table is small. Check production first for duplicates; there can be none until the item exists.
- **R6:**
  - Every query is scoped by `orgQuery`, and the advisory-lock key includes the org.
  - The cap and the winner queries are per draw, which is per org.
  - There are no cross-org totals; the portal is per-org (D161).
  - Roles come only from `org_roles` for the Gaming settings writer (an Admin guard plus audit).
- **R7:**
  - The buy refusals (`lottery_disabled`, `not_near_kiosk`, `not_checked_in`, `draw_cap_reached`, `insufficient_cookies`, `price_changed`) are 409/422 and are decided before any write.
  - The lazy settle inside a GET is a side effect after auth, which R7 allows. Nothing may return 401/403 after it.
- **Double spend:** prevented by the member row lock plus the request-id ref.
- **Double payout:** the advisory lock, the `status = 'open'` guard and the ledger key `(member, lottery_win, draw_id)` all prevent it.
- **Rounding:** floor shares; the remainder carries over. The jackpot can grow without bound when nobody wins. Ledger `amount` is `int` and the balance is clamped, so cap `jackpot_start + revenue` (for example ≤ 10^8) or use `bigint` in the draw tables. The default seed mints cookies on every win (inflation); it is an economic choice for Ming.
- **Refunds when disabled:**
  - **Recommendation:** disabling only stops new buys; the open draw still settles at `closes_at`, so no refund path is needed.
  - Alternative: "disable = cancel and refund" with `lottery_refund` rows (ref = ticket ledger id), with more code and tests.
- **Config changes mid-draw:**
  - The price is snapshotted per ticket.
  - `closes_at` is fixed when the draw opens, so a new interval and default jackpot apply from the next draw.
  - The cap applies immediately to new buys.
  - All of this must be written in the spec.
- **Deactivated member who wins:** recommend paying anyway; the ledger allows it.
- **Notification actor:** if the winner's own request triggers the settle, passing their sub drops their notification. Pass a non-member sentinel actor, for example the nil UUID, or add a system variant of `writeNotifications`.
- **Fairness:** the server holds the seed during the draw, and a DB operator could read it and buy the winning number. Commit-reveal proves the number was not changed after sales, not that insiders are blind. State this in the spec and treat it as acceptable for an internal game.
- **Layout delete:** removing the kiosk from a layout or disabling its room with an open draw: buying stops, and draws still settle and pay. The kiosk can be re-placed in any room.

### 5. Ticket split
| # | Ticket | Size | Depends on | High |
|---|---|---|---|---|
| L1 | Spec section + decisions (rules, proximity metric, disable semantics, cap, fairness disclaimer) | S | none | no (docs) |
| L2 | `lottery_settings` migration + Admin "Gaming" Configurations sub-page (nav, `src/ui/configurations`, validator in `src/lib/validate/`, audited write) | M | L1 | **yes** (migration) |
| L3 | Kiosk fixture: `map_items_seed` redefine + backfill, partial unique index, validator/compile-gate/save-error `kiosk_limit`, 23505 mapping in `save.ts`, sprite | M | L1 | **yes** (migration, `.sql`) |
| L4 | Draw engine: draws/tickets tables, ledger source/sign/trigger widen, `sources.ts` lists, pure lib (draw math, commit/verify, schedule, near), lazy settle, buy and state routes, proximity check, db tests for concurrent buy/settle, replay and payout idempotency | L | L2, L3 | **yes** (migration) |
| L5 | Kiosk UI: code-drawn LED (jackpot + countdown), buy dialog, `lottery` room signal + refetch/poll, rolling-digit animation synced by `settledAt` | M | L4 | no |
| L6 | Winner notification (`lottery_won` kind widen + system actor) + PTS-14 line kind and `CELEBRATED_SOURCES` + My Portal → Cookies read-only section (my tickets, past results with seed verification) | M | L4 | **yes** (migration for notification kind) |

None of these touch the auth paths (`src/server/http/**`, `src/server/identity/**`). L4 could be split into L4a (schema + engine + settle, M) and L4b (buy + proximity, M) if needed to keep reviews small.

### Open questions for Ming
1. Can a member buy the same number twice in one draw (stacking shares), or are numbers distinct per member?
2. Can Admins play? D187 leaves Admins out of the cookie ranking.
3. When disabled: let the open draw finish (recommended) or cancel and refund?
4. Should the seed money minted on each win come from nothing (inflation), or from a house fund?
5. A jackpot ceiling?
6. Proximity metric: Chebyshev or Manhattan, measured from the footprint edge or its centre?
7. Is late settlement acceptable when no one views the kiosk, or should settlement also be triggered from a common endpoint?

Key files:
- /home/user/simap/db/migrations/20261209120000_points_ledger.sql
- /home/user/simap/db/migrations/20261211120000_points_music_costs.sql
- /home/user/simap/db/migrations/20261208170000_music.sql
- /home/user/simap/db/migrations/20261209140000_map_items_decor.sql
- /home/user/simap/src/lib/points/sources.ts
- /home/user/simap/src/server/points/balance.ts
- /home/user/simap/src/server/points/ledger.ts
- /home/user/simap/src/server/points/music-charge.ts
- /home/user/simap/src/server/layout/save.ts
- /home/user/simap/src/lib/validate/layout.ts
- /home/user/simap/src/lib/layout-ai/compile-gate.ts
- /home/user/simap/src/server/positions/positions.ts
- /home/user/simap/src/server/realtime/positions.ts
- /home/user/simap/src/server/realtime/notify.ts
- /home/user/simap/src/lib/realtime/signal.ts
- /home/user/simap/src/server/notifications/write.ts
- /home/user/simap/src/lib/points/celebration.ts
- /home/user/simap/src/lib/nav.ts
- /home/user/simap/.github/risk-tiers.yml
