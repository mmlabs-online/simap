Status: READY

> **Amended 2026-12-16 after the approval round** (batch 2026-12-16-2; `ticket.md` Notes, spec §4 Lottery rows, OQ-257,
> OQ-261, changelog 2026-12-16, D210 (h)–(k)). Q1 accepted (no one-open-draw index); sales close is now **1 minute**
> before the draw (engine only). Q2: **no ticket-cap setting and no per-draw limit**: `ticket_cap` and its checks are
> dropped from `lottery_settings` and `lottery_draws` (and from the DB tests and schema-check); the fixed limit of 500
> tickets per member per draw is enforced by the buy engine (SIM-217) under the lottery lock, not by the DB. Other
> defaults accepted. `price_changed` kept (not schema). Ming allows the agent to merge this ticket under D19.

# Plan — SIM-214: SiLoteri schema: settings, draws, tickets, ledger sources, kiosk seed

## Scope summary
Sources: `docs/spec-v1.md` §4 data rows (lines 167, 172-174), LAY-07 *SiLoteri kiosk* (765-772), GAM-01..GAM-07
(3129-3274), NTF-01 *SiLoteri result* (1500-1504), OQ-257..OQ-279 (4477-4575); `work/decisions.md` D210 (amended
2026-12-16). Where the ticket or a consult disagrees with the spec, the spec wins (CLAUDE.md). The deviations are
listed under Assumptions.

- §4 LotterySettings (172): "org (one per org), enabled (default off), draw interval (hours: 1, 2, 3, 4, 6, 8, 12 or 24;
  default 4), ticket price (default 10), starting jackpot (default 1000), show winner names (default on, OQ-265),
  carried jackpot (… at most 99,999,999, GAM-02), updated by, updated at … No row = off. Expand-only migration (R2).
  Ranges OQ-277." (No ticket cap: removed 2026-12-16.)
- §4 LotteryDraw (173): "org, draw no. (1, 2, … per org), opened at, sales close at, draw at …, price (copied from the
  settings when the draw opens, OQ-268), seed added …, carry in, commitment (SHA-256 hash, OQ-262), drawn number and
  salt (secret until draw at), status (open / settled), jackpot (≤ 99,999,999, GAM-02), winning ticket count, prize per
  winning ticket, remainder carried, settled at | Unique (org, draw no.). The drawn number and salt never leave the
  server before `draw at` (no API, log or audit returns them)."
- §4 LotteryTicket (174): "org, draw, member, number (0–999 …), price paid, purchase request id (D168), status (active /
  won / lost), created at | Unique (org, draw, member, number): a member holds a number at most once per draw, and at
  most 500 tickets per draw (OQ-257). Each ticket has one `lottery_ticket` ledger row (ref = ticket id)."
- OQ-257 (4482-4484, answered 2026-12-16): "no limit on the tickets a draw sells and no Admin cap setting; a fixed limit
  of 500 tickets per member per draw, and a member holds each number at most once per draw." The 500 limit is a buy-engine
  rule (SIM-217, GAM-03 3210: 422 `ticket_cap`), checked under the lottery lock; the DB only enforces the per-number key.
- §4 PointsLedger (167): "SiLoteri per GAM-03 (D210): `lottery_ticket` (−price, ref = ticket id) and `lottery_prize` (+,
  ref = draw id); there is no lottery refund source (OQ-263, OQ-274)".
- GAM-02 Schedule (3156-3160): "Sales close **1 minute** before the draw time (OQ-261, answered 2026-12-16); at that moment the next draw
  opens for sales, so a purchase after the close goes to the next draw." GAM-02 ceiling (3171-3176): "every jackpot value
  (carry in, seed plus remainder, the draw's jackpot and the carried jackpot) is capped there … no column needs
  `bigint`." GAM-02 commit-reveal (3160-3164): commitment = SHA-256(`<org id>:<draw no.>:<number as 3 digits>:<salt hex>`).
- GAM-03 (3216-3218): "Ticket and prize rows count in the spend balance only, never in earned totals or the ranking
  (PTS-01, PTS-08, OQ-272), and are never reversed (OQ-273)."
- LAY-07 (765-770): "`kiosk.lottery` is a new library key seeded as a fixture row per org (like `jukebox` …): group
  "games", 1 × 1 … At most **one per org** … backed by a DB uniqueness rule (OQ-270)."
- NTF-01 (1500-1501) / GAM-06 (3263): one result notification per ticket holder per draw, win or no win (OQ-271, D210).
- OQ-277 (4573, accepted 2026-12-16): "ticket price 1–1000 …; starting jackpot 0–100,000" (the cap range was removed
  with the cap).
- D210 (f): "Jackpot ceiling (Ming: "trần là 99999999") … every amount fits the ledger's 32-bit `integer`."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | One forward-only migration `db/migrations/20261216110000_lottery_schema.sql`; expand-only; no `begin`/`commit`, no `concurrently`; header carries the R2 note, previous-image note, prod pre-checks and rollback note (R2). | Read the file; `pnpm migrate:smoke` green; `pnpm schema:check` check "1 later run applies lottery_schema". |
| 2 | Previous image keeps working: every widened check accepts a superset; old ledger sources/signs and the 18 old notification kinds are still accepted; the previous image never writes the new sources, kind or sprite; unknown `kiosk.lottery` catalog row is ignored. | `pnpm schema:check` §45 "all 13 old sources accepted with the right sign" + "all 18 old kinds accepted"; `points.db.test.ts › idempotency key (db)` (loops all `POINTS_SOURCES`); `map-items.db.test.ts › list: all library items …` still lists exactly `LIBRARY_ITEMS`. |
| 3 | Settings checks: interval ∈ {1,2,3,4,6,8,12,24}; price 1–1000; starting jackpot 0–100,000; carried jackpot 0–99,999,999; defaults off/4/10/1000/on/0. Neither `lottery_settings` nor `lottery_draws` has a `ticket_cap` column (OQ-257 answered). | `schema.db.test.ts › lottery_settings (db)` (boundaries listed below); schema-check §45 settings checks. |
| 4 | Draw checks: number 0–999; status open\|settled; open draw has no result columns, settled draw has all of them; jackpot, carry in and remainder ≤ 99,999,999; carry in + seed added ≤ 99,999,999; 32-byte commitment; unique (org, draw no.) and (org, draw at); two unsettled draws in one org allowed. | `schema.db.test.ts › lottery_draws (db)`; schema-check §45 draws. |
| 5 | Ticket checks: number 0–999; price 1–1000; status active\|won\|lost; unique (org, draw, member, number); unique (org, member, request id, number); one ticket per ledger row; guard: no delete/truncate, update only `status` active→won\|lost. | `schema.db.test.ts › lottery_tickets (db)`; schema-check §45 tickets. |
| 6 | Two placed kiosks in one org are refused by the DB (23505 `layout_fixtures_org_kiosk_lottery_key`), also under two concurrent transactions; another org may place its own; a move (delete then insert in one transaction) works. | `schema.db.test.ts › kiosk (db)`; schema-check §45 kiosk. |
| 7 | R6: every new table has `org_id`; every FK and unique key leads with `org_id`; a ticket pointing at another org's draw, member or ledger row is 23503; org-scoped reads return nothing for another org; equal draw no. / draw at / number across orgs are fine. | `pnpm schema:check` §2 catalogue checks (automatic) + §45; `schema.db.test.ts › R6 org isolation (db)`. |
| 8 | Ledger widened with `lottery_ticket` (−) and `lottery_prize` (+); reversal of either refused by the trigger; existing sources and signs unchanged; lottery rows count in the spend balance only (not earned, not ranking, not reversible). | `points.db.test.ts › lottery sources (db)`; `ranking.db.test.ts › lottery rows in the ranking (db)`; `reversals.db.test.ts › reversePoints lottery rows (db)`; `sources.test.ts` (TS lists = latest SQL lists). |
| 9 | `notifications_kind_check` accepts `lottery_result` (entity type `points`, unchanged) plus the 18 previous kinds; a bogus kind refused. | `schema.db.test.ts › notifications kind (db)`; schema-check §45. |
| 10 | `map_items_seed` gives every new org a `kiosk.lottery` row (name `kiosk lottery`, group `games`, 1×1, not hidden, custom columns null); orgs seeded before the migration get it by backfill; a name clash gets ` (built-in)`. | schema-check §11 counts (85) and §45 kiosk (stage 6 clash org); `sql-sync.test.ts` new backfill test; `schema.db.test.ts › kiosk (db) › map_items_seed gives kiosk.lottery`. |
| 11 | `db/migrations/README.md` has the SIM-214 bullet (tables, checks, keys, sources, kind, kiosk row, partial index, R2 and rollback notes). | Read the README diff. |
| 12 | All checks green: `pnpm typecheck`, `pnpm check:layers`, `pnpm format:check`, `pnpm test`, `pnpm test:db`, `pnpm migrate:smoke`, `pnpm schema:check`. | Run them; paste results in impl-log. |

## Ming verification after merge
- Before the release that carries this migration (High, D19): take the pre-release DB backup.
- Run the kiosk name-clash pre-check on production (from the migration header):
  `select org_id, name from map_items where device_type_key(name) in ('kiosk lottery', 'kiosk lottery (built-in)');`
  Expected: no rows (a row means that org's backfilled item gets ` (built-in)`; two rows in one org abort the deploy by
  design).
- Duplicate placed kiosks cannot exist before the release (the FK `layout_fixtures_map_item_fkey` needs a `map_items`
  row with that key, which does not exist yet), so no layout pre-check is needed.
- After deploy: the app behaves as before (no lottery UI yet; the palette does not show the kiosk until SIM-218).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261216110000_lottery_schema.sql` | **New.** The whole schema below, in the order of "Data model / migration". | Ticket scope; GAM §4 rows; R2. | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `db/migrations/README.md` | Append bullet "SiLoteri schema (SIM-214, …)" after the SIM-213 bullet (line 397-403). | Ticket scope; README convention. | **Yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | Stage 6 before the final run (after stage 5, lines 225-233); `laterOnly` (275) includes stage 6; §11 counts 84→85 / 83→84 (1115-1129, 1147) and `newKeys` (1164) gets `'kiosk.lottery'`; new check "1 later run applies lottery_schema"; new section **45 lottery (SIM-214)** after §44 (starts 5458), before `} finally` (5663). | Ticket scope; AC 1-10. | No |
| `src/lib/points/sources.ts` | Append `lottery_ticket`, `lottery_prize` to `POINTS_SOURCES` (2-16, same order as SQL); add `lottery_ticket` to `SPEND_SOURCES` (28-33); `NOT_EARNED_SOURCES = [...SPEND_SOURCES, "music_refund", "lottery_prize"]` (36); update the doc comments. `NEGATIVE_SOURCES`, `NOT_REVERSIBLE_SOURCES`, `EARNING_SOURCES` derive. | Orchestrator decision 7; GAM-03 / OQ-272 / OQ-273; `sources.test.ts` binds TS to the latest SQL lists. | No |
| `src/lib/points/sources.test.ts` | Extend the partition, spend and reversible tests (52-88) with the two lottery sources. | R5. | No |
| `src/ui/copy/points.ts` | Add `lottery_ticket: "SiLoteri ticket"`, `lottery_prize: "SiLoteri prize"` to `sources` (129-143). | Typecheck: `satisfies Record<PointsSource, string>` (143); `history-format.test.ts:54-58` needs a real label. SIM-221 adds the "· draw #12" detail (spec 2720). | No |
| `src/server/map-items/sql-sync.test.ts` | Exempt `kiosk.lottery` as "seeded ahead of the registry (SIM-218)" in the latest-seed test (91-94); add a frozen `KIOSK_ROW` and a test that the SIM-214 backfill equals `[KIOSK_ROW]` and that the latest seed contains it right after `door`. | Orchestrator decision 6 (no `src/lib/map-items/*` change, R4). | No |
| `src/server/map-items/map-items.db.test.ts` | Raw `map_items` counts get `+ SEEDED_AHEAD` (`const SEEDED_AHEAD = 1; // kiosk.lottery, seeded by SIM-214 ahead of the registry; SIM-218 removes this`): lines 48, 54, 132, 133, 156; lines 393-394 (66→67, 84→85). The `list(...)` lengths stay `LIBRARY_ITEMS.length` (listing drops unknown keys). | The seed row is real but not in `LIBRARY_ITEMS` yet. | No |
| `src/server/layout/layout.db.test.ts` | Line 570: `LIBRARY_ITEMS.length + 1` with the same comment. | Same. | No |
| `src/server/layout/custom-items.db.test.ts` | Line 451: compare with `total - 1` (the kiosk row is not listed) with the same comment. | Same. | No |
| `src/lib/notifications/notifications.test.ts` | Line 354: compare the DB list minus `lottery_result` with `NOTIFICATION_KINDS`, and assert the DB list contains `lottery_result` ("allowed by the DB ahead of the TS list; the ticket that writes it adds it to `NOTIFICATION_KINDS` with copy and payload"). | The test binds TS kinds to the latest SQL check; adding the TS kind now would force copy/payload work owned by SIM-215/SIM-221 (R4). | No |
| `src/server/lottery/schema.db.test.ts` | **New.** DB tests listed below. | R5; AC 3-7, 9, 10. | No |
| `src/server/points/points.db.test.ts` | New `describe("lottery sources (db)")` after "music costs (db)" (363-436). | AC 8. | No |
| `src/server/points/ranking.db.test.ts` | New `describe("lottery rows in the ranking (db)")` after line 259; update the comment at 266-268 (the cascade now also drops `lottery_tickets_ledger_fkey`, inside the rolled-back transaction). | AC 8. | No |
| `src/server/points/reversals.db.test.ts` | New `describe("reversePoints lottery rows (db)")` after 145-…, copying the music test. | AC 8. | No |

No other file. In particular **not** touched: `src/lib/map-items/*` (registry, `FIXTURE_GROUPS`, `library.test.ts`, SIM-218),
`src/lib/notifications/types.ts` and `src/ui/copy/notifications.ts` (SIM-215/SIM-221), `src/lib/points/celebration.ts`
(SIM-221), `src/lib/realtime/signal.ts` (SIM-215), `src/server/layout/save.ts` (SIM-218).

## Data model / migration
One file `db/migrations/20261216110000_lottery_schema.sql`. The latest migration in the worktree and in `/home/user/simap`
is `20261216100000_points_limits_weekly.sql`; re-check `main` for a newer timestamp right before the PR and pick the next
free one if needed (then also rename it in README, schema-check `LOTTERY_VERSION` and `sql-sync.test.ts`).

**Header comment** (required content):
- `SIM-214 (GAM-01..GAM-07, LAY-07, NTF-01; D210; OQ-257, OQ-261, OQ-262, OQ-267, OQ-268, OQ-270..OQ-273, OQ-277)`.
- Expand-only: three new tables, a widened kind check, a redefined `map_items_seed` + one backfilled row, a partial
  unique index on `layout_fixtures`, widened ledger source/sign checks and a redefined `points_ledger_before_insert()`.
- Previous image: never reads the three tables, never writes `lottery_ticket`, `lottery_prize` or `lottery_result`,
  ignores the unknown `kiosk.lottery` catalog row (`libraryItem` returns null) and can never place it. A kiosk placed by a
  later image is dropped on read by an older image and deleted by its next save of that room (`save.ts:211`
  delete-and-reinsert): the Admin re-places it after a roll-forward.
- Pre-checks for Ming: pre-release backup; the kiosk name-clash query (see Ming verification).
- No ticket cap column (OQ-257): the fixed 500 tickets per member per draw is enforced by the buy engine (SIM-217)
  under the `simap.lottery:<org>` lock; the DB enforces only one ticket per (member, number) per draw.
- Secrets: `lottery_draws.number` and `salt` are stored from opening; never `select *` from `lottery_draws`, never log
  either column (GAM-07, R3).
- Later-widening rule: any later `points_ledger_source_check` / `_sign_check` widening keeps `checkin`, the four music
  sources and the two lottery sources; any later `notifications_kind_check` widening keeps `kudos_received` and
  `lottery_result`.
- Rollback: forward-only. If withdrawn, a later migration drops the guard triggers/function, `lottery_tickets`,
  `lottery_draws`, `lottery_settings`, the partial index, restores the SIM-178 seed body and deletes the `kiosk.lottery`
  rows (placed fixtures first: `on delete restrict`); it narrows the kind check only after deleting `lottery_result` rows,
  and the ledger checks must stay wide while lottery rows exist (append-only). Rolling the app back past SIM-215/SIM-217
  after lottery rows exist makes the older image count them as earned (its `NOT_EARNED_SOURCES` lacks them); rolling back
  this release alone is clean.

**Statement order** (DB consult §5, keeps the ACCESS EXCLUSIVE holds short):

1. `set local lock_timeout = '5s';`
2. `lottery_settings` (DB consult §1 DDL verbatim, minus `ticket_cap` and its check, OQ-257 answered):
   `org_id uuid not null` (pk `lottery_settings_pkey (org_id)`, no FK: orgs live in Identity), `enabled boolean not null
   default false`, `draw_interval_hours integer not null default 4`, `ticket_price integer not null default 10`,
   `starting_jackpot integer not null default 1000`, `show_winner_names boolean
   not null default true`, `carried_jackpot integer not null default 0`, `updated_by uuid null` (actor sub, no FK; D86
   grant has no member row), `updated_at timestamptz not null default now()`. Checks:
   `lottery_settings_interval_check (draw_interval_hours in (1,2,3,4,6,8,12,24))`,
   `lottery_settings_price_check (ticket_price between 1 and 1000)`,
   `lottery_settings_jackpot_check (starting_jackpot between 0 and 100000)`,
   `lottery_settings_carried_check (carried_jackpot between 0 and 99999999)`.
   `carried_jackpot` is the source of truth for the carry (spec §4); SIM-215 writes it in the settlement transaction.
3. `lottery_draws` (DB consult §1 DDL verbatim, minus `ticket_cap` and its check): `id uuid default gen_random_uuid()`,
   `org_id`, `draw_no integer`, `opened_at`, `sales_close_at`, `draw_at` (timestamptz, not null), `ticket_price` (copied
   at opening, OQ-268), `seed_added integer not null default 0`, `carry_in integer not null default 0`, `commitment bytea not null`,
   `number smallint not null`, `salt bytea not null`, `status text not null default 'open'`, nullable result columns
   `jackpot`, `winning_ticket_count`, `prize_per_ticket`, `remainder_out` (integer) and `settled_at` (timestamptz).
   Constraints: `lottery_draws_pkey (org_id, id)`, `lottery_draws_org_draw_no_key unique (org_id, draw_no)`,
   `lottery_draws_org_draw_at_key unique (org_id, draw_at)`, `lottery_draws_draw_no_check (draw_no >= 1)`,
   `lottery_draws_times_check (opened_at <= sales_close_at and sales_close_at <= draw_at)`,
   `lottery_draws_price_check (1..1000)`, `lottery_draws_seed_check (seed_added
   between 0 and 100000)`, `lottery_draws_carry_check (carry_in between 0 and 99999999 and carry_in + seed_added <=
   99999999)`, `lottery_draws_number_check (number between 0 and 999)`, `lottery_draws_commitment_check
   (octet_length(commitment) = 32)`, `lottery_draws_salt_check (octet_length(salt) between 16 and 64)`,
   `lottery_draws_status_check (status in ('open','settled'))`, `lottery_draws_result_check` (open: all five result
   columns `is null`; settled: `jackpot between 0 and 99999999`, `winning_ticket_count >= 0`, `prize_per_ticket >= 0`,
   `remainder_out between 0 and 99999999`, `settled_at is not null`, `prize_per_ticket::bigint * winning_ticket_count +
   remainder_out <= jackpot`; explicit `is null` / `is not null` terms so NULL cannot pass).
   Index `lottery_draws_org_open_idx on lottery_draws (org_id, draw_at) where status = 'open'`.
   **No** `unique (org_id) where status = 'open'` (Assumption A1).
4. `lottery_tickets` (DB consult §1 DDL, one index changed): `id uuid default gen_random_uuid()` (= the ledger row's
   `ref`), `org_id`, `draw_id`, `member_id`, `number smallint`, `price_paid integer`, `request_id uuid` (D168), `ledger_id
   uuid`, `status text not null default 'active'`, `created_at timestamptz not null default now()`, all not null.
   Constraints: `lottery_tickets_pkey (org_id, id)`; FKs `lottery_tickets_draw_fkey (org_id, draw_id) → lottery_draws
   (org_id, id)`, `lottery_tickets_member_fkey (org_id, member_id) → members (org_id, id)`, `lottery_tickets_ledger_fkey
   (org_id, ledger_id) → points_ledger (org_id, id)` (target `points_ledger_org_id_key`), all NO ACTION, no cascade;
   `lottery_tickets_org_draw_member_number_key unique (org_id, draw_id, member_id, number)`,
   `lottery_tickets_org_member_request_number_key unique (org_id, member_id, request_id, number)`,
   `lottery_tickets_org_ledger_key unique (org_id, ledger_id)`, `lottery_tickets_number_check (0..999)`,
   `lottery_tickets_price_check (price_paid between 1 and 1000)`, `lottery_tickets_status_check (status in
   ('active','won','lost'))`.
   Indexes: `lottery_tickets_org_draw_number_idx (org_id, draw_id, number)` (winner lookup) and
   `lottery_tickets_org_member_created_idx (org_id, member_id, created_at desc)` (own history; replaces the consult's
   `(org_id, member_id, draw_id desc)`, see Specialist input).
5. Guard (orchestrator decision 8; kudos/announcements precedent):
   ```sql
   create function lottery_tickets_guard() returns trigger language plpgsql as $$
   begin
     if tg_op = 'UPDATE' then
       if old.status = 'active' and new.status in ('won', 'lost')
          and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
         return new;
       end if;
     end if;
     raise exception 'lottery_tickets: only status active -> won or lost may change'
       using errcode = '55000', constraint = 'lottery_tickets_append_only';
   end $$;
   create trigger lottery_tickets_guard_trg before update or delete on lottery_tickets
     for each row execute function lottery_tickets_guard();
   create trigger lottery_tickets_no_truncate_trg before truncate on lottery_tickets
     for each statement execute function lottery_tickets_guard();
   ```
   Nested `if` on purpose (PL/pgSQL does not promise short-circuit; `old` is unset for TRUNCATE). A future org purge must
   drop or disable it in its own migration (README note).
6. `notifications_kind_check`: `alter table notifications drop constraint notifications_kind_check;` then add it with the
   18 kinds of `20261211090000_kudos.sql:53-61` plus `'lottery_result'`, written as `check (kind in ( … ))` on its own
   so the regex in `notifications.test.ts:351` still parses it. `notifications_entity_type_check` unchanged (entity type
   `points`, entity id = draw id; payload shape is SIM-215's).
7. `create or replace function map_items_seed(p_org uuid)`: the 84-row body of `20261209140000_map_items_decor.sql:12-103`
   unchanged, plus `(p_org, 'kiosk.lottery', 'kiosk lottery', 'games', 1, 1),` inserted right after the `door` row (line
   26; group order counter < door < games < label). Then the backfill copied from `20261209140000_map_items_decor.sql:108-122`
   with the single `values` row `('kiosk.lottery', 'kiosk lottery', 'games', 1, 1)`, the `device_type_key` clash →
   ` (built-in)` rule and `on conflict (org_id, builtin_key) do nothing`. Do not redefine `seat_sets_seed` (README:123-127).
8. `create unique index layout_fixtures_org_kiosk_lottery_key on layout_fixtures (org_id) where sprite_key =
   'kiosk.lottery';` (plain, not concurrent: the runner forbids it; table is small, SHARE lock for milliseconds). No
   pre-check: duplicates are impossible before the catalog row exists (FK), and the build fails loudly otherwise.
9. Ledger, last (ACCESS EXCLUSIVE + scan, held to commit): drop/add `points_ledger_source_check` with the 13 sources of
   `20261211120000_points_music_costs.sql:13-15` plus `'lottery_ticket', 'lottery_prize'` (same order as
   `POINTS_SOURCES`); drop/add `points_ledger_sign_check` with `lottery_ticket` added to both negative lists
   (`lottery_prize` falls into the positive branch); keep the exact text shape `points_ledger_sign_check check (\n (source
   in (` so `sources.test.ts:40` parses it. `create or replace function points_ledger_before_insert()` copied from
   `20261211120000_points_music_costs.sql:23-42`, only the refused list becomes `('purchase', 'reversal',
   'music_upload', 'music_queue', 'music_skip', 'music_refund', 'lottery_ticket', 'lottery_prize')`; message and the
   `points_ledger_reversal_rule` constraint name unchanged. Triggers untouched.

Downgrade: none (forward-only, R2); see the rollback note above.

## API contract
None (no endpoint in this ticket; SIM-215 onward).

## Tests to write
Unit (`pnpm test`):
| Test (file › name) | Covers |
|---|---|
| `src/lib/points/sources.test.ts` › existing "POINTS_SOURCES equals the list in the latest points_ledger_source_check", "NEGATIVE_SOURCES equals …", "NOT_REVERSIBLE_SOURCES equals …" | Now bind to the SIM-214 migration (pass unchanged once both sides are updated). |
| `sources.test.ts` › "EARNING_SOURCES and NOT_EARNED_SOURCES partition POINTS_SOURCES" (extend) | `lottery_ticket`, `lottery_prize` not earning. |
| `sources.test.ts` › "SPEND_SOURCES are purchase, the three negative music sources and lottery_ticket; music_refund and lottery_prize are not-earned but not spends" (rename + extend) | Spend vs not-earned split; `NEGATIVE_SOURCES` lacks `lottery_prize`. |
| `sources.test.ts` › "isNotReversible: …" (extend) | Both lottery sources not reversible. |
| `src/ui/points/history-format.test.ts` › existing label tests (54-58) | Loop over `POINTS_SOURCES` now covers the two labels (no edit). |
| `src/server/map-items/sql-sync.test.ts` › "the latest map_items_seed equals LIBRARY_ITEMS plus kiosk.lottery seeded ahead of the registry (SIM-218)" | Latest seed minus `kiosk.lottery` = `LIBRARY_ITEMS`; seed contains `KIOSK_ROW` right after `door`. |
| `sql-sync.test.ts` › "the SIM-214 backfill row equals the frozen kiosk.lottery row" | `backfillRows(20261216110000_lottery_schema.sql)` = `[{builtinKey:'kiosk.lottery', name:'kiosk lottery', group:'games', w:1, h:1}]`. |
| `src/lib/notifications/notifications.test.ts` › "kinds and entity types equal the lists in the migration's checks" (amend) | DB list = `NOTIFICATION_KINDS` + `lottery_result`. |

DB (`pnpm test:db`), new file `src/server/lottery/schema.db.test.ts` (fixtures from `@/test/db/fixtures`: `testPool`,
`assertTestDb`, `newOrg`, `addMember`, `addRoom`, `waitForLockWait`; helper `draw(org, o)` inserting a valid open draw
with `Buffer.alloc(32)` commitment and `Buffer.alloc(16)` salt, `ledger(org, member, ticketId, price)` inserting the
`lottery_ticket` row, `ticket(...)`; an `expectRefused(promise, code, constraint)` helper as in `points.db.test.ts`):
| Test (file › name) | Covers |
|---|---|
| `lottery_settings (db)` › "insert (org_id) gives enabled false, interval 4, price 10, starting 1000, show names true, carried 0" | Defaults (§4, GAM-01). |
| › "lottery_settings and lottery_draws have no ticket_cap column" (`information_schema.columns`) | OQ-257 answered: no cap setting, no per-draw limit. |
| › "interval 1,2,3,4,6,8,12,24 accepted; 0,5,7,25 → 23514 lottery_settings_interval_check" | OQ-267. |
| › "price 1 and 1000 accepted; 0 and 1001 refused (lottery_settings_price_check)" | OQ-277. |
| › "starting jackpot 0 and 100000 accepted; -1 and 100001 refused" | OQ-277, OQ-258. |
| › "carried jackpot 99999999 accepted; -1 and 100000000 refused" | GAM-02 ceiling. |
| › "a second row for one org → 23505 lottery_settings_pkey" | One per org. |
| `lottery_draws (db)` › "a valid open draw inserts; draw_no 0 refused" | Base row. |
| › "number -1 and 1000 refused; 0 and 999 accepted" | `lottery_draws_number_check`. |
| › "commitment 31 or 33 bytes refused; salt 15 or 65 bytes refused" | Commitment / salt checks. |
| › "sales_close_at after draw_at refused; opened_at after sales_close_at refused" | `lottery_draws_times_check`. |
| › "status 'cancelled' refused" | Status set. |
| › "open draw with jackpot (or settled_at) set refused; settled draw without settled_at or with null jackpot refused" | `lottery_draws_result_check`. |
| › "settled jackpot 99999999 accepted, 100000000 refused; carry_in 99999999 + seed 1 refused; prize × winners + remainder > jackpot refused" | Ceiling and split. |
| › "update open → settled with valid results accepted (no winner: 0, 0, remainder = jackpot; winners: 2 × 500 + 1 = 1001)" | Settlement write shape. |
| › "duplicate (org, draw_no) → 23505 lottery_draws_org_draw_no_key; duplicate (org, draw_at) → 23505 lottery_draws_org_draw_at_key" | Unique keys. |
| › "two open draws in one org (N closing, N+1 selling) are accepted" | Assumption A1 (GAM-02 sales close). |
| `lottery_tickets (db)` › "a valid ticket with its lottery_ticket ledger row (ref = ticket id) inserts" | Base row, insert order ledger → ticket. |
| › "number -1 and 1000 refused; price_paid 0 and 1001 refused; status 'void' refused" | Checks. |
| › "same member and number twice in one draw → 23505 lottery_tickets_org_draw_member_number_key; another member same number accepted" | OQ-257 (the 500 per member limit is not a DB rule; SIM-217 tests it). |
| › "same (member, request_id, number) twice → 23505 lottery_tickets_org_member_request_number_key; same request with another number accepted" | D168 replay key. |
| › "two tickets on one ledger row → 23505 lottery_tickets_org_ledger_key" | One ledger row per ticket. |
| › "guard: delete → 55000 lottery_tickets_append_only; truncate (in a rolled-back transaction) → 55000" | Decision 8. |
| › "guard: active → won and active → lost accepted; won → lost, active → active, and changing number or price_paid refused 55000" | Decision 8. |
| `R6 org isolation (db)` › "a ticket on another org's draw / member / ledger row → 23503 lottery_tickets_draw_fkey / _member_fkey / _ledger_fkey" | R6. |
| › "org-scoped selects of settings, draws and tickets return nothing for another org" | R6. |
| › "the same draw_no, draw_at and ticket number in two orgs are accepted" | Keys lead with org. |
| `kiosk (db)` › "map_items_seed gives a kiosk.lottery row: name kiosk lottery, group games, 1×1, not hidden, origin library, custom columns null" | LAY-07 seed. |
| › "two placed kiosk.lottery fixtures in two rooms of one org → 23505 layout_fixtures_org_kiosk_lottery_key; another org places its own" | OQ-270. |
| › "delete then insert in one transaction (the move) succeeds" | Save delete-and-reinsert. |
| › "two concurrent transactions place a kiosk in two rooms: exactly one commits, the other gets 23505" (two `pool.connect()` clients, `waitForLockWait`) | Race in OQ-270. |
| › "other sprite keys (two jukeboxes in two rooms) and legacy fixtures (null sprite_key) are unaffected" | Index predicate. |
| `notifications kind (db)` › "lottery_result with entity type points accepted; kudos_received accepted; 'lottery_other' refused 23514 notifications_kind_check" | Kind widen. |
| `src/server/points/points.db.test.ts` › `lottery sources (db)` › "lottery_ticket -10 and lottery_prize +25 insert; wrong signs → points_ledger_sign_check" | Sign check. |
| › "reversal of a lottery_ticket or lottery_prize row → 23514 points_ledger_reversal_rule; a grant reversal still works and keeps earn_month" | Trigger list (OQ-273). |
| › "duplicate (org, member, lottery_prize, ref = draw id) → 23505 points_ledger_org_member_source_ref_key" | Prize idempotency. |
| › "grant 10, lottery_ticket -10, lottery_prize +25 → spend 25, earned all time 10, earned this month 10" | `readMemberBalance` (OQ-272). |
| `src/server/points/ranking.db.test.ts` › `lottery rows in the ranking (db)` › "lottery rows never change the rank; a member with only a lottery_prize is not listed" | PTS-08, OQ-272. |
| `src/server/points/reversals.db.test.ts` › `reversePoints lottery rows (db)` › "lottery rows → 422 not_reversible, nothing written" | OQ-273 at the service. |
| Existing `points.db.test.ts › idempotency key (db) › each source …` | Loops `POINTS_SOURCES`, so it covers both new sources with no edit. |

Scripted (`pnpm schema:check`), DB consult §7 as the base:
- **Stage 6** (new, after stage 5): `const LOTTERY_VERSION = "20261216110000";` copy files `< LOTTERY_VERSION` into
  `stageDir`, run; create `kioskClashOrg` (a member; then `update map_items set name = 'Kiosk  Lottery' where org_id = $1
  and builtin_key = 'plant.small'`) and `kioskPlainOrg` (a member); insert an old-kind notification and a `grant` ledger
  row there (previous-image writes). `laterOnly` = `[...stage4Lines, ...stage5Lines, ...stage6Lines, ...(await run())]`.
- **§1**: "1 later run applies lottery_schema".
- **§11**: 84→85 at 1115-1129 (titles and values), `stage2Org` 83→84 (1118), deleted-item 83→84 (1147); `newKeys` (1164)
  gets `'kiosk.lottery'`.
- **§45 lottery (SIM-214)**: tables and named constraints/indexes/triggers exist (catalogue query); no `ticket_cap`
  column and no `*_cap_check` constraint on `lottery_settings` / `lottery_draws`; settings,
  draws, tickets checks as in the DB tests (boundaries above); two open draws accepted; R6 23503 for cross-org draw /
  member / ledger; ledger loop like 3683-3702 for `lottery_ticket` (−) and `lottery_prize` (+) (right sign accepted,
  wrong sign refused, reversal refused) plus all 13 old sources accepted with their sign; notifications: `lottery_result`
  + `points` accepted, all 18 old kinds accepted, unknown refused (pattern of 4404-4429); kiosk: fresh org's seed row,
  `stage2Org`/`oldMemberOrg` have the backfilled row, `kioskClashOrg` row is `kiosk lottery (built-in)` and its renamed
  `plant.small` stays `Kiosk  Lottery`, `kioskPlainOrg` row is `kiosk lottery`; partial index refuses a second placed
  kiosk in one org, accepts another org, accepts after deleting the first; ticket guard 55000 on delete/update.

## Approach
1. Re-check `db/migrations` on `main` for a newer timestamp; write the migration in the order above, copying the three
   bodies (seed, backfill, ledger function) from the cited lines rather than retyping.
2. `src/lib/points/sources.ts` + `src/ui/copy/points.ts` labels; update `sources.test.ts`. Run `pnpm typecheck` and
   `pnpm test` (sources, sql-sync, notifications tests will show what still differs).
3. `sql-sync.test.ts` and `notifications.test.ts` exemptions (comments name SIM-218 / the kind's writer).
4. `pnpm migrate` on the local DB (`docker compose -f compose.dev.yml up -d`), then write `schema.db.test.ts`, the three
   points db test additions and the `+1` count fixes; `pnpm test:db`.
5. `scripts/schema-check.mjs` stage 6, §1, §11, §45; `pnpm migrate:smoke`, `pnpm schema:check`.
6. README bullet; `pnpm format`; full check list.

Rules: **R2** expand-only, one transaction, `lock_timeout`, rollback note in header + README, previous image verified by
schema-check (old sources/kinds) and the ignored catalog row. **R6** every table has `org_id`, every FK/unique key leads
with it (schema-check §2 enforces), cross-org 23503 tested. **R3** no secrets; the header and tests never print
`number`/`salt`; test data uses zero buffers. **R4** only the files listed; registry, notification TS kinds, celebration
and save mapping are left to SIM-215/218/221 with explicit exemptions. **R5** tests above. R1 and R7 are not affected (no
route, no import change outside tests/lib/ui copy; `src/ui/copy/points.ts` imports only `@/lib`).

## Specialist input used
- `consult-db.md` §0.1 (no "one open draw" partial index; `unique (org_id, draw_no)` + `(org_id, draw_at)`): **adopted**
  (orchestrator decision 1).
- §0.2 names `lottery_prize`, `kiosk.lottery`, no refund source: **adopted** (spec 167, 765).
- §0.3 one ledger row per ticket, `request_id` on tickets: **adopted** (spec 174, GAM-03 *Pay*; decision 3).
- §0.4 `carried_jackpot` in settings, ticket `status`: **adopted** (spec 172, 174; decision 4).
- §0.5 sql-sync: **exemption option adopted** (decision 6); the consult's registry option rejected (SIM-218 scope, R4).
  Extended: the raw `map_items` counts in three db test files also need `+1` (the consult did not list them).
- §0.6 previous image drops a placed kiosk: **adopted** as header/README note.
- §1 DDL: **adopted verbatim**, except `ticket_cap` (and `lottery_settings_cap_check` / `lottery_draws_cap_check`)
  dropped from both tables after Ming's OQ-257 answer, and `lottery_tickets_org_member_draw_idx (org_id, member_id, draw_id desc)` replaced
  by `lottery_tickets_org_member_created_idx (org_id, member_id, created_at desc)`: `draw_id` is a random uuid so its
  order means nothing; the own "last 10 draws" read (OQ-278) walks newest tickets; the per-draw "my tickets" and
  500-per-member count reads
  already use the `(org_id, draw_id, member_id, number)` unique key.
- §1 guard trigger: **adopted** (decision 8), written with nested `if` and a `to_jsonb(...) - 'status'` comparison.
- §2 kiosk index + seed/backfill: **adopted**.
- §3 ledger widening (plain drop/add under `lock_timeout`, not the NOT VALID split): **adopted**.
- §4 kind `lottery_result`, entity `points`: **adopted** (decision 2).
- §5 one file, statement order: **adopted** (decision 9).
- §7 schema-check §45 list and §11 count update: **adopted**, plus a stage 6 for the name-clash and previous-image rows.
- §8 db tests: **adopted**.
- `consult-architecture.md`: names `lottery_win`, `lottery_kiosk`, `seed`/HMAC, one ledger row per request, the partial
  "one open" index: **rejected** (spec wins). Three tables with composite org keys, separate settings table, guard-like
  append-only tickets: **adopted**.
- `consult-api.md`: `request_id` + `unique (org_id, member_id, request_id, number)`, all lottery schema in one ticket
  so SIM-215/217 need no migration, "one open" index conflicts with sales close: **adopted**. Kind widening owned here
  (its open question 4) rather than in the results ticket: **adopted** (decision 7).

## Assumptions
- **A1 (deviation from the ticket's "one open draw per org"; accepted by Ming 2026-12-16, Q1).** GAM-02 opens the next
  draw at sales close (1 min before the draw time, OQ-261) while the closing draw is still `open` (status set is open|settled), so up to two unsettled draws
  coexist. No `unique (org_id) where status='open'` index; uniqueness is `unique (org_id, draw_no)` +
  `unique (org_id, draw_at)`, and SIM-215 enforces "one draw selling" under the `simap.lottery:<org>` advisory lock. The schema
  does not encode the 1-minute close (only `opened_at <= sales_close_at <= draw_at`); no comment or test says 5 minutes.
- **A2 (names per spec).** Sources exactly `lottery_ticket` (−) and `lottery_prize` (+); sprite key `kiosk.lottery`;
  notification kind `lottery_result` (one per ticket holder, win or not), entity type `points`.
- **A3** One ledger row per ticket (ref = ticket id); `request_id uuid` on tickets with unique `(org_id, member_id,
  request_id, number)` for replay.
- **A4** `carried_jackpot` lives in `lottery_settings` and is the carry's source of truth; SIM-215 writes it in the
  settlement transaction. Ticket status active|won|lost.
- **A5** Commitment = SHA-256(`orgId:drawNo:number3:saltHex`) computed in Node (SIM-215); the DB checks only the 32-byte
  length. `number` and `salt` are stored from opening; never `select *` from `lottery_draws`, never logged.
- **A6 (kiosk ahead of the registry).** SIM-214 seeds the `map_items_seed` row, the backfill and the partial unique index
  only. SIM-218 adds the registry/palette entry (group `games`, `FIXTURE_GROUPS`, `library.test.ts` counts), the
  `kiosk_limit` validator and the 23505 → 422 mapping in `save.ts`, and **removes** the exemptions added here
  (`sql-sync.test.ts`, the `SEEDED_AHEAD`/`+1` counts in `map-items.db.test.ts`, `layout.db.test.ts:570`,
  `custom-items.db.test.ts:451`) and adds `kiosk.lottery` to the `later` set in `sql-sync.test.ts:98`. Until then the
  row exists in every org but is invisible (listing and layout read drop unknown keys), so this release changes nothing
  users see.
- **A7** SIM-214 owns all lottery schema; SIM-215/216/217/218 need no migration. The TS notification kind
  (`NOTIFICATION_KINDS`, copy, payload, href) is added by whichever ticket first writes the kind (SIM-215 settlement per
  GAM-02 "in one transaction with … notifications"); it removes the `notifications.test.ts` exemption. History labels get
  their "· draw #12" detail in SIM-221; SIM-214 adds only the plain labels the type forces.
- **A8** Guard trigger on `lottery_tickets` only. `lottery_draws` gets no guard: settlement updates many columns, the
  status/result check and SIM-215's `where status = 'open'` guard cover it, and a draw with tickets cannot be deleted
  (ticket FK, no cascade).
- **A9** `lottery_draws_times_check` requires `opened_at <= sales_close_at <= draw_at`. SIM-215 records `opened_at` as
  the opening moment of a draw whose sales close is still ahead (GAM-02 "first slot more than 1 minute away"; the next
  draw opens at the previous sales close). If SIM-215's planner needs back-dated rows for missed slots, the check must
  be relaxed in this PR's review, not later (A7).
- **A10** OQ-257 and OQ-261 answered; OQ-267, OQ-270, OQ-272, OQ-273, OQ-277 accepted with their defaults (Ming,
  2026-12-16; D210 (h)–(k)) and built into DB checks here. No ticket cap in the schema: the fixed 500 tickets per member
  per draw is a SIM-217 buy-engine rule under the lottery lock. `price_changed` (Q3) is engine/API, not schema.
- **A14 Merge.** Ming allows the agent to merge SIM-214 under D19 (Q4); the pre-release backup and the kiosk name-clash
  pre-check under "Ming verification after merge" still apply before the release.
- **A11** The 32-bit `integer` holds every amount (D210 (f)); no `bigint` columns. The split check casts to `bigint`.
- **A12 Hotspots.** SIM-213 (state DONE, not yet MERGED) also edited `db/migrations/README.md` and
  `scripts/schema-check.mjs` (its migration `20261216100000_points_limits_weekly.sql` is already in this worktree);
  expect a rebase if SIM-213's PR changes before merge. No other open ticket is IN_PROGRESS or REVIEW.
- **A13** The `ranking.db.test.ts` EXPLAIN tests drop `points_ledger_org_id_key cascade` inside a rolled-back
  transaction; that now also drops `lottery_tickets_ledger_fkey` for the duration (comment updated, no behaviour change).

## Blocking questions
None. Resolved in the 2026-12-16 approval round (batch 2026-12-16-2, `ticket.md` Notes, D210 (h)–(k)):
- **Q1 (A1) answered: accepted.** No one-open-draw index; unique draw no. and draw time per org. Sales close is 1 minute
  before the draw (OQ-261; engine only).
- **Q2 (A10) answered.** No ticket-cap setting and no per-draw limit: `ticket_cap` removed from both tables, checks,
  tests and schema-check; fixed 500 tickets per member per draw enforced by SIM-217 under the lottery lock. All other
  listed defaults accepted.
- **Q3** `price_changed` kept (not schema). **Q4** the agent may merge under D19.

## Split proposal
None. Estimated ~1,000 changed lines, but about three quarters are tests and schema-check; the migration itself is about
220 lines and should be reviewed as one expand step. If the reviewer wants smaller diffs, the DB consult's optional split
is safe in either order: (a) tables, guard, kind, ledger widening; (b) kiosk seed, backfill and partial index (with the
`+1` test fixes). This plan covers both.
