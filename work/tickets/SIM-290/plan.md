Status: READY

# Plan — SIM-290: Tug-of-war schema, ledger sources and machine item (GAM-18, GAM-20, GAM-22)

**For plan approval (High path: `db/migrations/**`).** Questions for Ming. None blocks; approving the plan accepts the defaults.
1. **Release rule.** Today: SIM-290 must be live one release before SIM-293. Relax it to "SIM-290 **and** SIM-293 are live one release before SIM-296"? This is safe only if the **server**, not just the hidden section, refuses to switch the game on until SIM-296: then no tug-of-war cookie row can exist earlier. It is the rule already approved for xì dách. **Default: yes, and SIM-292 gets that refusal as an acceptance criterion.** Otherwise the current rule stays. The SQL is the same either way.
2. **"Hold to play" is stored on each play.** Without it the stored input cannot be replayed if a result is disputed. It also records who uses a switch meant for people who cannot tap fast. **Default: store it, never show or export it** (GAM-22).
3. **One player per machine is kept by a server lock in SIM-293, not by a database rule.** If that lock ever failed, two members would share a machine; no cookie would be paid twice. **Default: yes.** Reasons under *Decisions*.
4. **Until SIM-291 and SIM-292 ship, Admins see the machine in the palette** with placeholder art, can place more than 10 in a room, and nobody can play. The xì dách table is in the same situation. **Default: accept.**

## Scope summary
`docs/spec-v1.md`:
- §4 TugSettings (188): "org (one per org), enabled (default off), updated by, updated at"; "No row = off. Fee and rewards are constants in code (OQ-387). Expand-only migration (R2). Not used for authorization."
- §4 TugPlay (189): "org, room and machine tile (plain values, so a removed machine keeps the record), member, opponent (1–5), week (UTC+7 Monday, from the start), fee and reward amounts used, random start value, request id (D168), status (running / won / lost / unfinished), reward paid (yes/no), input list, started at, ended at"; "At most one paid win per (org, member, week, opponent), kept by the DB."; "Owns one `tug_play` row and at most one `tug_reward` row."
- LAY-07 (893): "`machine.tug` is seeded like `arena.pet`: group "games", 2 × 1, blocking, not directional, not sittable, fixed size, never placed by the LAY-08 AI generator. The only game fixture a room may have **several** of".
- GAM-20 *One at a time* (4358): "A machine takes one player at a time and is free again when the result arrives, or when the match time is over. A member has one match at a time in the org; after its match time they may start a new one, which closes the old play as unfinished."
- GAM-20 *No scheduler* (4366): "An unfinished play needs no clean-up: its stored times say when it is over."
- GAM-22 *Ledger* (4389): "Two sources, both with ref = play id: `tug_play` (−50) and `tug_reward` (+ the reward). Never earned, never reversed (PTS-03)".
- GAM-22 *Boards* (4391): "Both change the balance, and so **Top đại gia**. The fee is a spend and counts in **Kẻ hủy diệt cookie**, like a SiLoteri ticket; the reward is not subtracted. Neither counts in **Top Hoa Hậu**."

D256, D257 (OQ-377, OQ-380, OQ-387); D168; rules R2, R6, D3.

## Decisions on the two consult disagreements

**1. Busy machine: a lock in SIM-293. No `machine_held` column and no unique key.**
- "Free when the match time is over" depends on the clock, and an index cannot read the clock. Both consults agree that a unique index on `status = 'running'` is wrong: a late result may still pay for 2 minutes after the machine is free.
- `machine_held` works, but it stores a value that is wrong from the end of the match until someone else starts there. That member must then update another member's play. This goes against GAM-20 *No scheduler*, needs an extra guard rule, and brings the deadlock its own consult lists.
- An exclusion constraint on the time range would state the rule exactly, but needs `create extension btree_gist`, which `db/migrations/README.md:9-10` forbids in a migration.
- No cookies depend on it. The two rules that protect cookies and members (one paid win, one running play) are unique indexes.
- The lock is an existing repo pattern (`lockKudosPair`, `src/server/points/kudos.ts:77`).

**Contract for SIM-293** (Start transaction):
1. The own member row `for no key update`.
2. `pg_advisory_xact_lock(hashtextextended('simap.tug_machine:' || org || ':' || room || ':' || x || ':' || y, 0))`.
3. In a **separate, later statement** (so it sees what the previous holder committed): busy when a row for this org, room and tile has `status = 'running' and match_ends_at > now()`.
4. Close the own overdue play, insert the play, write the fee.

Each start takes one member and one machine lock, always in this order, and never writes another member's play, so two starts cannot deadlock. SIM-293 tests parallel starts on one machine.

**2. Play row columns: spec §4 decides** (CLAUDE.md: the spec wins).

| Column | Decision | Reason |
|---|---|---|
| `fee`, `reward` | Both stored at the start, positive, never changed | §4 and OQ-387: "Each play stores the amounts it used". `reward` is the opponent's reward even when this play will not pay it; the database consult's "0 unless paid" cannot say that |
| `reward_paid` | Boolean, true only when won | §4 lists it; the unique index uses it |
| `input` | `smallint[]`, set with the result | §4 "input list" |
| `hold` | Boolean, set with the result | Needed to replay the input (SIM-289 handoff). Not in §4: question 2 |
| `rules_version` | Stored at the start | Ticket note from SIM-289. Not in §4 |
| `match_ends_at`, `result_until` | Both stored at the start | §4 "result deadline" and "its stored times". A later change of a constant cannot move a running play, and the database can refuse a late win |
| `week` | Column name `week` | §4 and `kudos.week` |

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The database refuses a second paid win for the same member, opponent and week, and a second running play of one member | `pnpm test:db`: `src/server/tug/schema.db.test.ts` › "one paid win per member, opponent and week", "one running play per member", "parallel starts of one member"; `pnpm schema:check` section 53 |
| 2 | `tug_play` rows are negative and `tug_reward` rows positive; neither can be reversed | `points.db.test.ts` › "tug sources (db)"; `reversals.db.test.ts` › "tug rows -> 422 not_reversible"; `sources.test.ts`; section 53 |
| 3 | Neither source counts as earned or in Top Hoa Hậu; the fee counts in Kẻ hủy diệt cookie and the reward is not subtracted | `ranking.db.test.ts` › "tug-of-war rows on the boards"; `points.db.test.ts` › earned unchanged |
| 4 | The xì dách sources and map item from SIM-280 still work after the migration | All SIM-280 tests and `schema:check` section 52 pass unedited; `sql-sync.test.ts` (seed = library, so `table.xidach` is still there); **upgrade check** (Approach 6) in `impl-log.md`; diff of the replaced bodies against `20261229100000_xidach.sql` shows only the additions below |
| 5 | `machine.tug` is 2 × 1, blocking, group "games", in every org, and the AI generator never places it | `map-items.db.test.ts` › the two SIM-290 tests; `sql-sync.test.ts`; `library`, `item-spec`, `walk-path`, `brief`, `compile` and `palette` tests |
| 6 | The previous image keeps working on the new schema (R2) | Read the migration: only new tables, function, trigger and indexes, wider checks, replaced bodies, inserted rows. **Previous-build check** (Approach 7) in `impl-log.md` |

## Ming verification after merge
- Before the production deploy: take the pre-release backup and run the name-clash query from the migration header (expected: no org listed). Deploy at a quiet time.
- Confirm the release order of question 1 before the later ticket is released.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261229110000_tug.sql` | Create | Tables, guard, seed, backfill, ledger | **Yes** |
| `db/migrations/README.md` | One entry at the end (pattern: 635-643) | Repo convention | **Yes** (path) |
| `src/lib/points/sources.ts` | Two sources (Approach 2) | AC 2, 3 | No |
| `src/server/points/ranking.ts` | Comment at 65 only: `tug_reward` is not subtracted | Keeps the comment true | No |
| `src/ui/copy/points.ts` | After 203: `tug_play: "Tug-of-war play"`, `tug_reward: "Tug-of-war won"` | `satisfies Record<PointsSource, string>`; GAM-22 *History* (SIM-296 adds the opponent) | No |
| `src/lib/sprites/tug.ts` | Create, like `xidach.ts`: `export const TUG_MACHINE_KEY = "machine.tug";` | One key constant | No |
| `src/lib/sprites/keys.json` | `machine.tug`, the `kiosk.lottery` values (4584-4591) | Registry entry: 2 × 1, blocking | No |
| `src/lib/map-items/library.ts` | `TUG_MACHINE_KEY` in `FIXED_SIZE_FIXTURES` (21) and its comment | Fixed size | No |
| `src/lib/layout-ai/brief.ts` | Return null after 33; comment at 25 | AC 5 | No |
| `public/sprites/office.png`, `public/sprites/office.json` | `pnpm sprites:pack --keep-atlas` | Placeholder frame; SIM-291 replaces it | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` (8), x/y at 27-31 from the new `office.json` | Its tests fail after a re-pack | No |
| `scripts/schema-check.mjs` | Counts, key lists (1767, 7269), section 53 after 8569 | AC 1, 2, 5 | No |
| `src/server/tug/schema.db.test.ts` | Create | AC 1 | No |
| `src/server/points/{points,ranking,reversals}.db.test.ts` | Add cases (patterns: 549, 390, 244) | AC 2, 3 | No |
| `src/server/map-items/map-items.db.test.ts`, `src/server/map-items/sql-sync.test.ts` | Counts, new org, backfill | AC 5 | No |
| `src/lib/points/sources.test.ts`, `src/ui/points/history-format.test.ts` | Spend list and title (71-81), SIM-290 case; two label rows after 191 | AC 2, 3 | No |
| `src/lib/map-items/library.test.ts`, `src/lib/sprites/item-spec.test.ts`, `src/lib/sprites/walk-path.test.ts`, `src/lib/layout-ai/brief.test.ts`, `src/lib/layout-ai/compile.test.ts`, `src/lib/layout-editor/palette.test.ts` | Counts and machine cases, copied from the `table.xidach` cases | AC 5 | No |
| `src/lib/sprites/placement.golden.test.ts` (93), `src/lib/validate/layout.golden.test.ts` (141) | Library count | Counts | No |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` | Update; only `machine.tug` lines may be added | Goldens iterate over the library | No |
| `scripts/sprites/committed-atlas.test.ts`, `scripts/sprites/placeholders.test.ts` | `SIM_290_KEYS`; one placeholder row | Atlas tests pin the frames | No |

No edit needed: `balance.ts` and the queries in `ranking.ts` (built from `sources.ts` or explicit lists), `celebration.ts` (explicit list), `placeholders.mjs` (the `games` drawer takes any size), `no-literals.test.ts` (no diacritics in the labels).

## Data model / migration
Written from reading only; none of this SQL has been run. Name the file above `20261229100000` and above anything newer on `main`: the migrator refuses a pending file older than the newest applied one (`db/migrator.js:72-77`). If another migration lands first, rename before the merge.

**Header must state** (model: `20261229100000_xidach.sql:1-23`):
- Expand-only, and what the previous image does: ignores the tables and the unknown catalog key, never writes the sources, drops a placed machine on read and deletes it at that room's next save.
- Once tug rows exist, an older image counts rewards as earned and fees as negative earnings, so roll forward only.
- Locks: SHARE ROW EXCLUSIVE on `members` (new FK) and, last, ACCESS EXCLUSIVE with a scan on `points_ledger`.
- One player per machine is not enforced here; SIM-293 takes the lock (contract above).
- Pre-check query for the names `('machine tug', 'machine tug (built-in)')`; the rollback note; later seed and ledger changes keep these entries.

```sql
set local lock_timeout = '5s';

-- 1. Settings: no row = off (GAM-18). Not used for authorization.
create table tug_settings (
  org_id uuid not null,
  enabled boolean not null default false,
  updated_by uuid null,                       -- actor sub
  updated_at timestamptz not null default now(),
  constraint tug_settings_pkey primary key (org_id)
);

-- 2. Plays, one row per paid play. `id` is the ledger ref of both sources. The machine is a room and a tile without
--    FKs: a layout save replaces fixture rows, and a removed machine or room keeps the record.
create table tug_plays (
  id uuid not null default gen_random_uuid(),
  org_id uuid not null,
  room_id uuid not null,
  tile_x integer not null,
  tile_y integer not null,
  member_id uuid not null,
  opponent smallint not null,                 -- TUG_OPPONENTS.no
  week date not null,                         -- UTC+7 Monday of started_at
  fee integer not null,                       -- amounts used, as positive numbers
  reward integer not null,                    -- the opponent's reward, paid or not
  rules_version smallint not null,
  seed bigint not null,                       -- uint32; pg returns a string
  request_id uuid not null,
  status text not null default 'running',
  reward_paid boolean not null default false,
  hold boolean null,                          -- Hold to play; never shown
  input smallint[] null,                      -- ticks: press, release, press, ...
  started_at timestamptz not null default now(),
  match_ends_at timestamptz not null,         -- the machine and the member are free from here
  result_until timestamptz not null,          -- the last moment a result is accepted
  ended_at timestamptz null,
  constraint tug_plays_pkey primary key (org_id, id),
  constraint tug_plays_member_fkey foreign key (org_id, member_id) references members (org_id, id),
  constraint tug_plays_request_key unique (org_id, member_id, request_id),
  constraint tug_plays_tile_check check (tile_x >= 0 and tile_y >= 0),
  constraint tug_plays_opponent_check check (opponent between 1 and 5),
  constraint tug_plays_week_check check (week = date_trunc('week', started_at at time zone 'Asia/Ho_Chi_Minh')::date),
  constraint tug_plays_amounts_check check (fee > 0 and reward > 0),
  constraint tug_plays_setup_check check (rules_version >= 1 and seed between 0 and 4294967295),
  constraint tug_plays_times_check check (match_ends_at > started_at and result_until >= match_ends_at),
  -- Also the list of allowed statuses. A late result never wins; a play is given up only after its match time.
  constraint tug_plays_state_check check (
    (status = 'running' and ended_at is null)
    or (status in ('won', 'lost') and ended_at is not null and ended_at >= started_at and ended_at <= result_until)
    or (status = 'unfinished' and ended_at is not null and ended_at >= match_ends_at)),
  constraint tug_plays_result_check check (
    case when status in ('won', 'lost') then hold is not null and input is not null
         else hold is null and input is null end),
  constraint tug_plays_paid_check check (not reward_paid or status = 'won'),
  -- 1000 = TUG_MAX_EVENTS. `is true` refuses a null entry. Order and the last tick are left to tugReplay.
  constraint tug_plays_input_check check (input is null or (
    coalesce(array_ndims(input), 1) = 1 and coalesce(array_lower(input, 1), 1) = 1
    and cardinality(input) <= 1000 and (0 <= all (input)) is true))
);
-- One running play per member.
create unique index tug_plays_org_member_live_key on tug_plays (org_id, member_id) where status = 'running';
-- One paid win per member, week and opponent (GAM-20 Reward). Also serves this week's ladder.
create unique index tug_plays_org_member_week_paid_key on tug_plays (org_id, member_id, week, opponent)
  where reward_paid;
-- Who is on a machine or in a room (with match_ends_at > now()). Not unique: the match time decides.
create index tug_plays_org_room_running_idx on tug_plays (org_id, room_id, tile_x, tile_y) where status = 'running';
-- The few-second win line on the map.
create index tug_plays_org_room_won_idx on tug_plays (org_id, room_id, ended_at) where status = 'won';

-- A play starts running and ends once; what it was started with never changes. This table creates cookies.
create function tug_plays_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'running' then
      raise exception 'tug_plays: a play starts running'
        using errcode = '55000', constraint = 'tug_plays_fixed';
    end if;
  elsif old.status <> 'running'
     or (new.org_id, new.id, new.room_id, new.tile_x, new.tile_y, new.member_id, new.opponent, new.week, new.fee,
         new.reward, new.rules_version, new.seed, new.request_id, new.started_at, new.match_ends_at, new.result_until)
        is distinct from
        (old.org_id, old.id, old.room_id, old.tile_x, old.tile_y, old.member_id, old.opponent, old.week, old.fee,
         old.reward, old.rules_version, old.seed, old.request_id, old.started_at, old.match_ends_at, old.result_until) then
    raise exception 'tug_plays: ended plays and the setup never change'
      using errcode = '55000', constraint = 'tug_plays_fixed';
  end if;
  return null;
end $$;
create trigger tug_plays_guard_trg after insert or update on tug_plays
  for each row execute function tug_plays_guard();
```

- `-- 3.` **`map_items_seed`**: copy the body of `20261229100000_xidach.sql:199-308` and add `(p_org, 'machine.tug', 'machine tug', 'games', 2, 1),` between `kiosk.lottery` and `table.xidach` (`LIBRARY_ITEMS` order). **Counted for this plan: 102 rows today (lines 204-305), 103 after.** The consults' 103 → 104 is wrong; the architect's 102 → 103 is right.
- `-- 4.` **Backfill**: the statement at `20261229100000_xidach.sql:313-323` with the one row `('machine.tug', 'machine tug', 'games', 2, 1)`. Start the section comment with `-- 4.` so tests can slice on it.
- `-- 5.` **Ledger, last.** Copy lines 328-366 of the same file, keep all 24 sources and the text shape `sources.test.ts:31-50` parses:
  - `points_ledger_source_check`: append `'tug_play', 'tug_reward'` after `'xidach_return'` (26 sources).
  - `points_ledger_sign_check`: `'tug_play'` in **both** negative lists.
  - `points_ledger_before_insert()`: both in the refused `r.source in (...)`.
  - "One of each per play" is the existing `points_ledger_org_member_source_ref_key`.

The 10-machine limit is SIM-292's, so there is no one-per-room index.

**Downgrade.** None (R2). A later migration drops the trigger, function and two tables, restores the then-current seed body and deletes the `machine.tug` rows (placed fixtures first); the ledger checks stay wide while rows exist.

## API contract
None. Error mapping for SIM-293 (the service checks first, under the locks; the database is the backstop):

| SQLSTATE, constraint | Meaning | API code |
|---|---|---|
| 23505 `tug_plays_org_member_live_key` | Member already has a running play | 409 `already_playing` |
| 23505 `tug_plays_request_key` | Re-sent start | The first answer (D168); look the id up before inserting |
| 23505 `tug_plays_org_member_week_paid_key` | Already paid this week | Bug: the service reads the paid win first and stores `won` unpaid |
| 23514 `tug_plays_state_check`, 55000 `tug_plays_fixed` | Late or repeated result | 409 `play_closed` or the first answer, decided before the write |
| Other 23514 | Bug | 500; log SQLSTATE and id only |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `tug/schema.db.test.ts` › one paid win per member, opponent and week | Second paid win refused (`..._week_paid_key`); a second win with `reward_paid = false` accepted; another opponent, week, member or org accepted |
| › one running play per member | Refused in the same and in another room; allowed after `won`, `lost` and `unfinished`; another org allowed |
| › parallel starts of one member | With `waitForLockWait`: the second insert waits, then 23505; it is accepted when the first rolls back |
| › the machine is not a database rule | Two members running on one tile are accepted, and the first play can still win and pay. Documents decision 1 |
| › week | A start at Sunday 23:59:59 and Monday 00:00:00 UTC+7 (16:59:59 and 17:00:00 UTC Sunday); a wrong week and a non-Monday refused |
| › state | Unknown status; running with `ended_at`; ended without it; a result at `result_until` accepted, 1 ms later refused; `unfinished` before `match_ends_at` refused, at it accepted; `reward_paid` on lost, running or unfinished refused |
| › result and input | `won`/`lost` without `hold` or `input` refused; `unfinished` with either refused; empty list and 1,000 entries accepted; 1,001, a null entry, −1, a nested array and an array not starting at 1 refused |
| › setup ranges | Opponent 0 and 6; tile −1; fee 0; reward 0; version 0; seed −1 and 4294967296 refused; seed 0 and 4294967295 accepted; `match_ends_at = started_at` and `result_until < match_ends_at` refused |
| › guard | Each setup column alone refused on update; a second end or any change after the end refused; an insert that is not running refused (all `tug_plays_fixed`, unless a check fails first) |
| › request id, org scope, room | Same request id twice per member refused, another member may use it; a member of another org refused (`tug_plays_member_fkey`); deleting the room keeps the play |
| › settings | Default `enabled` false |
| `points.db.test.ts` › tug sources (db) | Right sign inserts, wrong sign refused; same source and ref twice refused, both sources with one ref accepted; database refuses a reversal; spend changes, earned (all time and month) does not |
| `ranking.db.test.ts` › tug-of-war rows on the boards | Fee −50 and reward +100: richest includes both, spenders shows 50, earners empty; event richest includes both, event earners empty |
| `reversals.db.test.ts` › tug rows -> 422 not_reversible | Nothing written |
| `sources.test.ts` › SIM-290 | Both not earned and not reversible; only `tug_play` negative and a spend; `tug_reward` not a spend. Exact spend list gains `tug_play` |
| `history-format.test.ts` | Two label rows |
| `map-items.db.test.ts` › SIM-290 new org; SIM-290 backfill | Copies of 309-357 |
| `sql-sync.test.ts` | `machine.tug` in `later` (149-160) and the title; the backfill row equals the library row; the input limit in the migration equals `TUG_MAX_EVENTS` |
| `library`, `item-spec`, `palette`, `walk-path`, `brief`, `compile` tests | Copies of the `table.xidach` cases; blocks 2 tiles, no sit spot |
| `placeholders.test.ts` | `["machine.tug", 64, 48, [0, -16]]` |
| `schema-check.mjs` section 53 | Table, constraint and index names (pattern: 8408-8457, also matching `_paid_key`); second running play, second paid win, changed setup refused; per ledger source both signs, one per ref, no reversal |

Postgres evaluates checks in name order and before the after-row guard: vary one rule at a time and expect the first failing name.

## Approach
1. Re-check `origin/main` and open PRs for a newer migration, seed or ledger change. Write the migration, then the DB tests (R2, D3). If a check or the guard does not behave as described, fix it within the same names and rules and record it.
2. `sources.ts`: append both to `POINTS_SOURCES` in the check's order; `tug_play` to `SPEND_SOURCES` **only** (the other three lists spread it); `tug_reward` to `NOT_EARNED_SOURCES` only. Update the comments at 38 and 48-53.
3. Key constant, `keys.json`, `library.ts`, `brief.ts`; then `pnpm sprites:pack --keep-atlas` and `officeScene.ts`.
4. `committed-atlas.test.ts`: `SIM_290_KEYS = ["machine.tug"]` in `LATER_KEYS` (110-116) and in the four own filters (970, 1251, 1293, 1321).
5. Counts:

   | Where | From | To |
   |---|---|---|
   | `library.test.ts` 69-71, 260; `item-spec.test.ts` 56-57; `placement.golden.test.ts` 93-94; `layout.golden.test.ts` 141-142 | 102 | 103 |
   | `library.test.ts` 80 (fixtures) | 76 | 77 |
   | `map-items.db.test.ts` 692 / 693 | 84 / 102 | 85 / 103 |
   | `schema-check.mjs` 1712-1714, 1722-1726 | 102 | 103 |
   | `schema-check.mjs` 1715 (`stage2Org`), 1744 | 101 | 102 |

6. **Upgrade check** (AC 4), scratch database migrated only up to `20261229100000`: add an org with a live xì dách round, a hand and one ledger row of each xì dách source; apply the new file; the rows are unchanged, a further `xidach_hold` and `xidach_return` insert works, reversing them is refused, and the org has 103 items with one `table.xidach` and one `machine.tug`.
7. **Previous-build check** (AC 6), as in `work/tickets/SIM-280/impl-log.md`: the latest release tag in the scratchpad with its own database; migrate with this ticket's files; old server `/api/readyz` 200; old `pnpm test:db`, where only map item count tests may fail. List each. If the tag predates SIM-280, also run `test:db` from the `main` commit the branch starts from.
8. All Checks, `pnpm schema:check`, `pnpm migrate:smoke`, `pnpm test:db`. Only `machine.tug` lines may appear in the snapshot diff.
9. PR body: say why there is no screenshot (two labels no row can use yet, atlas offsets, placeholder art), or show the palette.

Rules: R1 (constants in `src/lib`), R2, R3 (fixed `raise` texts), R4, R5, R6 (`org_id` leads every key, FK and index). R7 does not apply (no routes).

**After Ming's approval (orchestrator, not the implementer).** If question 1 is accepted: record it in `work/decisions.md`; change the release notes in `SIM-290/ticket.md:40`, `SIM-293/ticket.md:39` and `work/backlog.md:572`; add to SIM-292 "switching on is 409 `not_allowed` while `TUG_AVAILABLE` is false; switching off always works" (as `XIDACH_AVAILABLE` in SIM-282's plan) and to SIM-296 "set it to true". Copy the SIM-293 contract into that ticket.

## Specialist input used
- **Both consults, adopted:** table names, `tug_settings` like `xidach_settings`, no room FK, member FK with `org_id`, request key, the two unique indexes, week check, seed as checked `bigint`, no reward amounts in checks, guard trigger now, `tug_play` in `SPEND_SOURCES`, seed position, ledger last, AI exclusion here.
- **`consult-database-optimizer.md`:** adopted the win-line index, the header pre-check and lock notes. Rejected `machine_held` with its unique key (decision 1), and leaving out `fee`, `input` and `hold` and storing `reward = 0` (decision 2). Its seed counts (103 → 104) are corrected.
- **`consult-software-architect.md`:** adopted the lock, both stored deadlines, `hold` and `input`, the counts and the release rule (question 1). The running index also has the tile, for the busy check.
- **SIM-280 reviews, applied from the start:** array shape check, guard on every fixed column, `members` lock named in the header.
- **Added here:** a win after `result_until`, `unfinished` before the match time, and an insert that is not running are refused by the database.

## Assumptions
- The placeholder sprite and `keys.json` entry are in scope: size and blocking live there, `LIBRARY_ITEMS` is built from it, and SIM-291 says its art "replaces the placeholder".
- **Service rules, not constraints (SIM-293):** the ladder order, the 10-tap limit, whether the input really wins, a result sent too early, `reward_paid` on the first win, that ledger amounts equal `fee` and `reward`, and that the room belongs to the org. The first win of a week always pays, so the ladder can be read from the paid rows.
- SIM-293 uses the database `now()` for `started_at`, `ended_at` and every comparison, computes `week` from the same instant, and converts `seed` to a number (`tugSchedule` throws on a string).
- A member who never plays again keeps one overdue `running` row. Readers must also test the stored times.
- A machine moved during a match leaves its old tile busy for at most about 18 s, which matters only if another machine is placed there.
- Plays, including the input, are kept indefinitely, as xì dách rounds; the spec sets no retention.
- **Hotspots:** SIM-281 (`PLANNING`) re-packs the same atlas and edits `officeScene.ts` and `committed-atlas.test.ts`: do not build both at once; the second takes main's atlas and re-packs, never merging it by hand. SIM-282 edits layout and gaming code next to these files. SIM-283's plan has no migration; if that changes, renumber the later one.

## Blocking questions
None

## Split proposal
None. About 1,000 changed lines without the generated atlas and snapshots, over the 400-line guide, but about 110 are the copied seed body and about 650 are tests. Splitting would mean a second High-path review of the same seed and ledger bodies.
