Status: READY

# Plan — SIM-280: Xì dách schema, ledger sources and table item (GAM-13, GAM-15, GAM-17)

**For plan approval (High path: `db/migrations/**`).** To confirm:
1. Four new tables. `xidach_participants` and the column `bet_total` are not in spec §4: they are technical (one round per member; the bank covers the bets).
2. The spec's "whether the banker has ended" is not a column: `status = 'finished'` says it.
3. SIM-280 and SIM-284 must both be live in production one release before SIM-288 (approved 2026-12-29); until then the server refuses to switch the game on, so no xì dách ledger row can exist.

## Scope summary
`docs/spec-v1.md`:
- §4 XidachSettings (185): "org (one per org), enabled (default off), updated by, updated at"; "No row = off. No bet limits (D254). Expand-only migration (R2)."
- §4 XidachRound (186): "room (plain value, so a deleted room keeps the record)"; "At most one unfinished per (org, room). A member is in at most one unfinished round per org, as banker or player. Bank ≥ 2 × highest bet and ≥ 2 × the sum of the bets. The deck never leaves the server."; "Kept indefinitely."
- §4 XidachHand (187): "seat (1–6), bet, cards, whether the player has ended, result (win / lose / tie), amount won or lost, request id (D168)"; "Unique (org, round, seat) and (org, round, member); the member is not the round's banker."
- GAM-13 *Fixture* (4111): "`table.xidach`, a library key seeded per org by an expand-only migration (R2, like `arena.pet`): palette group "games", 3 × 2, blocking, not directional, not sittable, fixed size [...] The LAY-08 AI generator never places it."
- GAM-15 *Number size* (4191): "A bank is at most 1,000,000,000 so that every ledger row fits its 32-bit `integer`."
- GAM-17 *Server deals* (4218): "stores the order, and never reshuffles."
- GAM-17 *Ledger* (4225): "`xidach_hold` (− the bank, or − 2 × the bet) and `xidach_return` (+ what is left after the result; no row when nothing is left), ref = round id for the banker and hand id for a player. [...] They are never earned, never reversed (PTS-03)".
- GAM-17 *Boards* (4229): "They change the balance, and so **Top đại gia**. They never count in **Top Hoa Hậu** or **Kẻ hủy diệt cookie**."

D254, D255; rules R2, R6, D3.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Forward-only, expand-only; the previous image keeps working; `pnpm schema:check` covers it | Read the migration: only new tables, functions, triggers and indexes, wider checks, replaced function bodies, inserted rows. `pnpm schema:check` with the new section. **Previous-build check** (Approach 7), output in `impl-log.md` |
| 2 | No second open or running round in a room; no member in two open or running rounds of an org, as banker or player | `pnpm test:db`: `src/server/xidach/schema.db.test.ts` › "one live round per room", "one live round per member: all four role crossings", "parallel transactions" |
| 3 | Every table has `org_id` and org-scoped keys; deleting a room keeps the round | Same file › "org scope", "a deleted room keeps the round"; schema:check section 2 already tests `org_id` on every table, FK and unique key |
| 4 | Ledger takes the two sources once per member and reference; never earned, on Top Hoa Hậu or Kẻ hủy diệt cookie; never reversed | `points.db.test.ts` › "xidach sources (db)"; `ranking.db.test.ts` › "xì dách rows on the boards"; `reversals.db.test.ts` › "xidach rows -> 422 not_reversible"; `sources.test.ts` |
| 5 | Existing and new orgs get `table.xidach`: games, 3 × 2, blocking, fixed size; the AI generator never places it | `map-items.db.test.ts` › the two SIM-280 tests; `sql-sync.test.ts`; `library.test.ts` and `item-spec.test.ts` rows; `walk-path.test.ts` › table blocks 6 tiles, no sit spot; `brief.test.ts` and `compile.test.ts` › never offered, never placed |

## Ming verification after merge
- Before the production deploy: take the pre-release backup and run the name-clash query from the migration header (expected: no org listed).
- Cut a release with SIM-280 and confirm it is live **one release before SIM-288**.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261229100000_xidach.sql` | Create | Tables, triggers, seed, backfill, ledger | **Yes** |
| `db/migrations/README.md` | One entry at the end (pattern: lines 578-591) | Repo convention | **Yes** (path) |
| `src/lib/points/sources.ts` | Two sources (Approach 3) | AC 4 | No |
| `src/ui/copy/points.ts` | Two labels after 201: "Xì dách held", "Xì dách returned" | `satisfies Record<PointsSource, string>`; GAM-17 *History* | No |
| `src/lib/sprites/xidach.ts` | Create: `export const XIDACH_TABLE_KEY = "table.xidach";` | One key constant, reused by SIM-282/283/287 | No |
| `src/lib/sprites/keys.json` | Add `table.xidach` next to `arena.pet` (4568), same values | Registry entry | No |
| `src/lib/map-items/library.ts` | `XIDACH_TABLE_KEY` in `FIXED_SIZE_FIXTURES` (20) and its comment | Fixed size | No |
| `src/lib/layout-ai/brief.ts` | Return null after `ARENA_KEY` (31); comment at 24 | AC 5 | No |
| `public/sprites/office.png`, `public/sprites/office.json` | `pnpm sprites:pack --keep-atlas` | Placeholder frame | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` (8) and the x/y at 27-31, from the new `office.json`; values only | Its tests fail after a re-pack | No |
| `scripts/schema-check.mjs` | Counts, key lists, new section | AC 1 to 5 | No |
| `src/server/xidach/schema.db.test.ts` | Create | AC 2, 3 | No |
| `src/server/points/{points,ranking,reversals}.db.test.ts` | Add cases | AC 4 | No |
| `src/server/map-items/map-items.db.test.ts`, `src/server/map-items/sql-sync.test.ts` | Counts, new row, backfill | AC 5 | No |
| `src/lib/points/sources.test.ts`, `src/ui/points/history-format.test.ts` | Add cases | AC 4, labels | No |
| `src/lib/map-items/library.test.ts`, `src/lib/sprites/item-spec.test.ts`, `src/lib/sprites/walk-path.test.ts`, `src/lib/layout-ai/brief.test.ts`, `src/lib/layout-ai/compile.test.ts`, `src/lib/layout-editor/palette.test.ts` | Counts and table cases | AC 5 | No |
| `src/lib/sprites/placement.golden.test.ts` (93), `src/lib/validate/layout.golden.test.ts` (141) | Library count | Counts | No |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` | Update; only `table.xidach` lines may be added | Goldens iterate over the library | No |
| `scripts/sprites/committed-atlas.test.ts`, `scripts/sprites/placeholders.test.ts` | `SIM_280_KEYS`; one placeholder row | Atlas tests pin the frames | No |

No edit needed: `balance.ts` and `ranking.ts` (SQL built from `sources.ts` or explicit lists), `celebration.ts` (explicit list), `placeholders.mjs` (the `games` drawer takes any size).

## Data model / migration
Written from reading only; none of this SQL has been run yet. Check the version against `origin/main` and open PRs just before the PR. Sections in this order.

**Header must state** (model: `20261223120000_pet_battles.sql:1-17`): expand-only; what the previous image does (ignores the tables and the unknown catalog key; never writes the sources; drops a placed table on read and deletes it at that room's next save); rolling back below this file after round rows exist counts returns as earned, so roll forward only; `deck` and `cards` are secret (GAM-17): never `select *` into an answer, never log, and since a failed check puts the row in Postgres `DETAIL`, the app logs only SQLSTATE and id; later seed and ledger changes keep these entries; pre-check query for names `('table xidach', 'table xidach (built-in)')`.

```sql
set local lock_timeout = '5s';

-- 1. Settings: no row = off (GAM-13). Not used for authorization.
create table xidach_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  updated_by uuid null,                       -- actor sub
  updated_at timestamptz not null default now(),
  constraint xidach_settings_pkey primary key (org_id)
);

-- 2. Rounds. `id` is the banker's ledger ref. `room_id` has no FK, so a deleted room keeps the record.
--    `deck` is all 52 cards in dealt order, set at the deal and never changed; the next card is
--    deck[1 + cards already dealt]. `bet_total` is written only by the xidach_hands trigger.
create table xidach_rounds (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  room_id uuid not null,
  banker_id uuid not null,
  min_bet integer not null,
  max_bet integer not null,
  bank integer not null,
  bet_total integer not null default 0,
  status text not null default 'betting',
  deck text[] null,
  banker_cards text[] not null default '{}',
  deadline_at timestamptz null,
  request_id uuid not null,
  opened_at timestamptz not null default now(),
  dealt_at timestamptz null,
  ended_at timestamptz null,
  constraint xidach_rounds_pkey primary key (org_id, id),
  constraint xidach_rounds_banker_fkey foreign key (org_id, banker_id) references members (org_id, id),
  constraint xidach_rounds_request_key unique (org_id, banker_id, request_id),
  constraint xidach_rounds_range_check check (min_bet >= 1 and max_bet >= min_bet),
  -- Division, not 2 * x: no int4 overflow.
  constraint xidach_rounds_bank_check check (bank <= 1000000000 and max_bet <= bank / 2),
  constraint xidach_rounds_bet_total_check check (bet_total between 0 and bank / 2),
  -- 52 cards that contain all 52 = a permutation.
  constraint xidach_rounds_deck_check check (deck is null or (
    array_ndims(deck) = 1 and cardinality(deck) = 52 and deck @> '{<the 52 cards>}'::text[])),
  -- Also the list of allowed statuses.
  constraint xidach_rounds_state_check check (
    (status in ('betting', 'cancelled')
      and deck is null and dealt_at is null and cardinality(banker_cards) = 0
      and (status = 'betting' or bet_total = 0))
    or (status in ('players', 'banker', 'finished')
      and deck is not null and dealt_at is not null and bet_total > 0
      and cardinality(banker_cards) between 2 and 5 and banker_cards <@ deck)),
  constraint xidach_rounds_live_check check (
    case when status in ('betting', 'players', 'banker')
      then ended_at is null and deadline_at is not null
      else ended_at is not null and deadline_at is null end)
);
-- One open or running round per room; also serves the org's overdue scan.
create unique index xidach_rounds_org_room_live_key on xidach_rounds (org_id, room_id)
  where status in ('betting', 'players', 'banker');
-- The opening limit (GAM-15 `too_many_rounds`).
create index xidach_rounds_org_banker_opened_idx on xidach_rounds (org_id, banker_id, opened_at);
-- The 10 s reveal: a room's latest finished round.
create index xidach_rounds_org_room_finished_idx on xidach_rounds (org_id, room_id, ended_at)
  where status = 'finished';

-- 3. Hands. `id` is the player's ledger ref. `amount` is from the player's side.
create table xidach_hands (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  round_id uuid not null,
  member_id uuid not null,
  seat smallint not null,
  bet integer not null,
  cards text[] not null default '{}',
  ended boolean not null default false,
  result text null,
  amount integer null,
  request_id uuid not null,
  constraint xidach_hands_pkey primary key (org_id, id),
  constraint xidach_hands_round_fkey foreign key (org_id, round_id) references xidach_rounds (org_id, id),
  constraint xidach_hands_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint xidach_hands_round_seat_key unique (org_id, round_id, seat),
  constraint xidach_hands_round_member_key unique (org_id, round_id, member_id),
  constraint xidach_hands_request_key unique (org_id, member_id, request_id),
  constraint xidach_hands_seat_check check (seat between 1 and 6),
  constraint xidach_hands_bet_check check (bet between 1 and 500000000),
  constraint xidach_hands_cards_check check (
    cardinality(cards) in (0, 2, 3, 4, 5) and cards <@ '{<the 52 cards>}'::text[]),
  constraint xidach_hands_result_check check (
    case when result is null then amount is null
         when result = 'win' then amount is not null and amount in (bet, 2 * bet)
         when result = 'lose' then amount is not null and amount in (-bet, -2 * bet)
         when result = 'tie' then amount is not null and amount = 0
         else false end)
);

-- 4. Who is in a live round. The primary key holds a member to one open or running round, as banker or player.
--    Filled only by the triggers. No `on conflict do nothing`: the 23505 is the guarantee.
create table xidach_participants (
  org_id uuid not null,
  member_id uuid not null,
  round_id uuid not null,
  constraint xidach_participants_pkey primary key (org_id, member_id),
  constraint xidach_participants_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint xidach_participants_round_fkey foreign key (org_id, round_id) references xidach_rounds (org_id, id)
);
create index xidach_participants_round_idx on xidach_participants (org_id, round_id);

create function xidach_rounds_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if old.status in ('finished', 'cancelled')
       or (new.org_id, new.id, new.room_id, new.banker_id, new.min_bet, new.max_bet, new.bank, new.request_id)
          is distinct from
          (old.org_id, old.id, old.room_id, old.banker_id, old.min_bet, old.max_bet, old.bank, old.request_id)
       or (old.deck is not null and new.deck is distinct from old.deck)
       or (new.banker_cards)[1:cardinality(old.banker_cards)] is distinct from old.banker_cards then
      raise exception 'xidach_rounds: ended rounds, terms, the deck and dealt cards never change'
        using errcode = '55000', constraint = 'xidach_rounds_fixed';
    end if;
  end if;
  if new.status in ('finished', 'cancelled') then
    delete from xidach_participants where org_id = new.org_id and round_id = new.id;
  elsif tg_op = 'INSERT' then
    insert into xidach_participants (org_id, member_id, round_id) values (new.org_id, new.banker_id, new.id);
  end if;
  return null;
end $$;
create trigger xidach_rounds_guard_trg after insert or update on xidach_rounds
  for each row execute function xidach_rounds_guard();

-- The update takes the round's row lock: a late bet finds no 'betting' row, and parallel bets cannot pass the bank.
create function xidach_hands_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    update xidach_rounds set bet_total = bet_total + new.bet
     where org_id = new.org_id and id = new.round_id and status = 'betting'
       and new.bet between min_bet and max_bet;
    if not found or cardinality(new.cards) > 0 or new.ended or new.result is not null then
      raise exception 'xidach_hands: a bet needs an open round, a bet in its range and no cards'
        using errcode = '55000', constraint = 'xidach_hands_round_open';
    end if;
    insert into xidach_participants (org_id, member_id, round_id) values (new.org_id, new.member_id, new.round_id);
  elsif old.result is not null
     or (new.org_id, new.id, new.round_id, new.member_id, new.seat, new.bet, new.request_id)
        is distinct from
        (old.org_id, old.id, old.round_id, old.member_id, old.seat, old.bet, old.request_id)
     or (new.cards)[1:cardinality(old.cards)] is distinct from old.cards
     or (old.ended and (not new.ended or new.cards is distinct from old.cards)) then
    raise exception 'xidach_hands: bets, dealt cards, ended hands and results never change'
      using errcode = '55000', constraint = 'xidach_hands_fixed';
  end if;
  return null;
end $$;
create trigger xidach_hands_guard_trg after insert or update on xidach_hands
  for each row execute function xidach_hands_guard();
```

`<the 52 cards>` = `AS,2S,…,KS,AH,…,KH,AD,…,KD,AC,…,KC` (SIM-279 `newDeck()` order, `10` not `T`), written out in both places.

- `-- 5.` **`map_items_seed`**: copy the **101-row** body of `20261223130000_map_items_tet_more.sql` (not the pet battles one), plus `(p_org, 'table.xidach', 'table xidach', 'games', 3, 2),` directly after `kiosk.lottery` (= `LIBRARY_ITEMS` order): **102 rows**.
- `-- 6.` **Backfill**: the statement at `20261223120000_pet_battles.sql:258-268` with the one row `('table.xidach', 'table xidach', 'games', 3, 2)`. The section comment starts `-- 6.` so tests can slice on it.
- `-- 7.` **Ledger, last** (ACCESS EXCLUSIVE and a scan until commit). Start from `20261223150000_points_event_hold.sql:7-43` (not the pet battles file, or the event hold sources are lost):
  - `points_ledger_source_check`: append `'xidach_hold', 'xidach_return'`.
  - `points_ledger_sign_check`: `'xidach_hold'` in **both** negative lists.
  - `points_ledger_before_insert()`: same body, both added to the refused `r.source in (...)`.
  - "Once per member and reference" is the existing `points_ledger_org_member_source_ref_key`. No new index. Keep the text shape that `sources.test.ts:31-50` parses.

**Number size.** Largest banker return `bank + 2 × bet_total` ≤ 2,000,000,000; largest player return `4 × bet` ≤ 2,000,000,000; both fit `integer`.

**Downgrade.** None (R2). A later migration drops the triggers, functions and four tables, restores the then-current seed body and deletes the `table.xidach` rows (placed fixtures first); the ledger checks stay wide while rows exist.

## API contract
None. Error mapping for SIM-283 and SIM-284 (the service checks first, under the locks; the database is the backstop):

| SQLSTATE, constraint | Meaning | API code |
|---|---|---|
| 23505 `xidach_rounds_org_room_live_key` | Room has a live round | 409 `table_busy` |
| 23505 `xidach_participants_pkey` | Member is in a live round (also a banker betting on their own round) | 409 `already_playing` |
| 23505 `xidach_hands_round_member_key` | Member already bet in this round | 409 `already_playing` (or the replay answer) |
| 23505 `xidach_hands_round_seat_key` | Seat taken in parallel | Pick the next seat under the round lock; none left: 409 `table_full` |
| 23505 `xidach_rounds_request_key`, `xidach_hands_request_key` | Re-sent request | Return the first result (D168); look the id up before inserting |
| 23514 `xidach_rounds_bet_total_check` | The bank cannot cover the bet | 422 `bank_limit` |
| 23514 `xidach_rounds_range_check` / `xidach_rounds_bank_check` | Bad range / bank | 422 `invalid_range` / `bank_too_small` |
| 55000 `xidach_hands_round_open` | Round not betting, or bet out of range | 409 `round_started` or `round_gone`, 422 `bet_out_of_range` (service decides before the insert) |
| 55000 `xidach_rounds_fixed`, `xidach_hands_fixed`; other 23514 | Bug | 500; log SQLSTATE and id only |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `xidach/schema.db.test.ts` › one live round per room | Second round refused in `betting`, `players` and `banker`; allowed after `cancelled` and `finished`; another room or org allowed |
| › one live round per member: all four role crossings | Banker or player in one round, then banker or player in another: `xidach_participants_pkey`; banker betting on their own round refused; free after the first ends; the slot table is empty after the end |
| › parallel transactions | With `waitForLockWait`: one member opens in two rooms; one member opens in one room and bets in another; two bets for the last of the bank (second gets `xidach_rounds_bet_total_check`); a bet waiting on a cancel gets `xidach_hands_round_open` |
| › bets | `bet_total` adds up; below min, above max, seat 0 and 7, same seat, same member, seventh player, a bet on a dealt, finished or cancelled round, a bet inserted with cards |
| › terms and number size | min 0; max < min; bank 1,000,000,001; bank 1,000,000,000 with max bet 500,000,000 accepted; max bet over half an odd bank refused |
| › deck | 52 distinct accepted; 51 cards, a duplicate, an unknown card (`1S`), a null and a nested array refused; a set deck never changes or clears |
| › state and live checks | Unknown status; `players` without deck, `dealt_at`, bets or banker cards; banker card not in the deck; `cancelled` with bets; live with `ended_at` or without deadline; ended with a deadline |
| › hands: cards and results | One card and six cards refused; append accepted, replace and remove refused; no card after `ended`; `ended` never undone; win/lose 1 × and 2 ×, tie 0 accepted; wrong sign, 3 ×, result without amount refused; nothing changes after a result |
| › request ids | Same request id twice per banker and per player refused; another member may use it |
| › settings | Default `enabled` false |
| › org scope; a deleted room keeps the round | Banker, player and round of another org refused by the FKs; deleting the room succeeds and the row stays |
| `points.db.test.ts` › xidach sources (db) | Right sign inserts, wrong sign refused; same source and ref twice refused; reversal refused; spend balance changes, earned does not; ±2,000,000,000 fits |
| `ranking.db.test.ts` › xì dách rows on the boards | Richest includes them; earners, event earners and spenders do not |
| `reversals.db.test.ts` › xidach rows -> 422 not_reversible | Nothing written |
| `sources.test.ts` › SIM-280 | Both not earned, not reversible, not spends; only `xidach_hold` negative |
| `history-format.test.ts` | Two label rows (as 190) |
| `map-items.db.test.ts` › SIM-280 new org; SIM-280 backfill | Copies of 261-307 |
| `sql-sync.test.ts` | `table.xidach` in `later` (147); backfill row equals the library row; both 52-card literals equal the full deck |
| `library.test.ts`, `item-spec.test.ts`, `palette.test.ts`, `walk-path.test.ts`, `brief.test.ts`, `compile.test.ts` | Copies of the arena cases |
| `placeholders.test.ts` | `["table.xidach", 96, 80, [0, -16]]` |
| `schema-check.mjs`, next free section | Table, constraint and index names; one refusal per rule in AC 2 and 4 (pattern: section 50, 8222-8371) |

Postgres evaluates checks in name order, so vary one rule at a time and expect the first failing name (e.g. an unknown status fails `xidach_rounds_live_check` first when `ended_at` is null).

## Approach
1. Re-check `origin/main` and open PRs for a newer migration or another `map_items_seed` change. Write the migration, then the DB tests against it (R2, D3).
2. If any trigger or check above does not behave as described when run, fix it within the same names and rules and record it in `impl-log.md`.
3. `sources.ts`: append both to `POINTS_SOURCES` in the check's order; both to `NOT_EARNED_SOURCES`; `xidach_hold` to `NEGATIVE_SOURCES`; **not** to `SPEND_SOURCES` (it feeds the spenders board). Update the doc comments.
4. Key constant, `keys.json`, `library.ts`, `brief.ts`; then `pnpm sprites:pack --keep-atlas` and `officeScene.ts`. The frame is the existing `games` placeholder; SIM-281 draws the final art.
5. `committed-atlas.test.ts`: `SIM_280_KEYS = ["table.xidach"]` in `LATER_KEYS` (108) and in the four own filters at 961, 1242, 1284 and 1312.
6. Counts:

   | Where | From | To |
   |---|---|---|
   | Library rows (`library.test.ts` 55-57, 246; `item-spec.test.ts` 56-57; both golden tests) and seed | 101 | 102 |
   | Library fixtures (`library.test.ts` 66) | 75 | 76 |
   | `map-items.db.test.ts` 642 / 643 | 83 / 101 | 84 / 102 |
   | `schema-check.mjs` 1712-1726 | 101 | 102 |
   | `schema-check.mjs` 1715 (`stage2Org`) and 1744 | 100 | 101 |

   In `schema-check.mjs` also add the key to `newKeys` (1767) and to the exclusion at 7269.
7. **Previous-build check** (criterion 1), as in `work/tickets/SIM-260/impl-log.md` "Previous-build check": latest release tag in the scratchpad with its own local database; migrate with the ticket's files; old server `/api/readyz` 200; old `pnpm test:db` against the new schema, where only map item count tests may fail. List each.
8. Run all Checks, `pnpm schema:check`, `pnpm migrate:smoke`, `pnpm test:db`. In the snapshot diff only `table.xidach` lines may appear.
9. PR body: `src/ui/**` changes only in labels and atlas offsets, so say why there is no screenshot, or show the palette with the placeholder.

Rules: R1 (constants in `src/lib`), R2, R3 (no card in a message: both `raise` texts are fixed strings), R4, R5, R6 (`org_id` leads every key and FK). R7 does not apply (no routes).

## Specialist input used
Both consults:
- **Adopted:** settings, rounds, hands and a trigger-filled slot table; `bet_total` raised by the hand trigger under the round lock; no room FK; signed `amount`; division in the bank checks; deck permutation check and immutability; dealt cards only grow; the two extra indexes now; AI exclusion here; ledger last, from the event hold file.
- **Decided by the orchestrator:** cards as SIM-279 strings in `text[]`, not `smallint[]`; no `banker_ended`, no version column; `xidach_table_limit` stays in SIM-282; no room signal kind (SIM-283).
- **Name:** `xidach_participants` (architect), not `xidach_seats`: "seat" already means a hand's place and a network port.

`consult-database-optimizer.md`:
- **Not adopted, no-delete triggers:** not asked for and not in the pet battle pattern. The FKs already block deleting a round with hands or a live round.
- **Not adopted, fixed `opened_at`:** no rule needs it, and SIM-283 tests must move it.

`consult-software-architect.md`: lock order, the shared event hold key, the "stand sends no signal" leak and refusing the switch on the server are for SIM-282 to SIM-284; nothing here blocks them.

## Assumptions
- **The same card in two hands is not refused by the database.** A guard would have to compare hands and banker cards across two tables, on both sides, at every draw: not cheap. SIM-284 tests that all dealt cards of a round are distinct and equal the start of the deck.
- **Callers slice the deck.** SIM-279's functions take the undealt cards, so SIM-284 passes `deck.slice(dealt)` and never stores the shorter deck they return.
- Hand values, results, payouts and "rows sum to 0" are service rules (SIM-284), not constraints. When the banker has a special hand, hands may get a result with `ended` still false.
- `deadline_at` is null once a round has ended; `ended_at` holds the end, from which the 10 s reveal is derived.
- Whoever ends a live round must update its status, or its members stay blocked. An overdue round is resolved by SIM-283/284; that must not join `rooms`.
- Until SIM-282 an Admin can place two tables in a room, as with the arena before SIM-263. Harmless: no round can start. SIM-282 then refuses the room's next save until one is removed.
- "Not sittable" needs no data: sit spots come from `chair.public` and `sofa`.
- **SIM-279 runs in parallel** and shares no file. If `src/lib/xidach/rules.ts` is on `main` when this is built, the deck tests use its `newDeck()`; if not, they build the 52 strings and SIM-283 adds the comparison.
- **Hotspots:** SIM-281 changes the same atlas files, `officeScene.ts` and `committed-atlas.test.ts`, and depends on this ticket; it must run after the merge. No other open ticket on the board is known to change the seed. After a rebase take main's atlas and re-pack; never merge it by hand.

## Blocking questions
None

## Split proposal
None. About 1,100 changed lines without the generated atlas and snapshots, over the 400-line guide. About 110 are the copied seed body and about 700 are tests; the new logic is one migration and a few one-line source edits. All of it must be live before SIM-283, so splitting would add a second High-path review without lowering the risk.
