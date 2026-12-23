Status: READY

# Plan — SIM-260: Pet battle schema, ledger sources and arena item (GAM-08, GAM-12)

**For plan approval (High path: `db/migrations/**`).** Two decisions to confirm:
1. **Scope widened by one line:** the AI layout generator skips `arena.pet` in this ticket, not in SIM-263 (see Approach 5).
2. **No one-arena-per-room index, here or later.** The 422 `arena_limit` refusal stays in SIM-263 as the ticket says (see Approach 6).

## Scope summary
`docs/spec-v1.md`:
- §4 PetBattleSettings (line 182): "org (one per org), enabled (default off), highest stake (default 20), daily stake cap per member (default 50), updated by, updated at"; "No row = off. Ranges OQ-344. Expand-only migration (R2)."
- §4 PetBattle (183): "org, room (plain value, so a deleted room keeps the record), challenger, opponent (empty until accepted), each fighter's pet (wardrobe item, fixed at the start), stake, request ids (D168), status (open / cancelled / expired / running / finished), outcome (win / forfeit / draw / void), winner, opened at, started at, ended at"; "At most one open or running per (org, room) and per member. Challenger ≠ opponent (DB check)."
- §4 PetBattleRound (184): "round no. (1–10), deadline, each fighter's move (attack / guard / special; empty = not chosen), damage to each, resolved at"; "Unique (org, match, round no.)."
- §4 PointsLedger (173): "`battle_stake` (−stake, each fighter), `battle_payout` (+2 × stake, winner) and `battle_refund` (+stake, each fighter after a draw or void match), all ref = match id".
- GAM-08 (3874): "highest stake per match (default 20, range 1–1000) and daily stake cap per member (default 50, range 1–10,000, not below the highest stake)".
- GAM-09 *One at a time* (3904): "A member is in at most one challenge or match in the org. The server guarantees both under parallel requests."
- GAM-12 *Not earned* (3961): the three sources "change the spend balance, and so **Top đại gia**, only. They never count as earned, in **Top Hoa Hậu** or in **Kẻ hủy diệt cookie** ... and are never reversed (PTS-03)."
- LAY-07 *Pet arena* (878): "seeded as a fixture row per org by an expand-only migration ...: shown in palette, group "games", 3 × 2, blocking, not directional, not sittable, fixed size. ... The LAY-08 AI generator never places it."

D236, D161; rules R2, R6, D3.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Forward-only, expand-only; the previous image keeps working | Read the migration: only new tables, functions, triggers, wider checks, replaced function bodies, inserted rows. Then the **previous-build check** below, its output in `impl-log.md` |
| 2 | At most one open or running match per (org, room) and per member (either role); challenger = opponent refused | `pnpm test:db`: `src/server/pet-battle/schema.db.test.ts` › "one live match per room", "one live match per member: all four role crossings", "parallel transactions", "challenger = opponent" |
| 3 | Ledger takes the three sources with the correct sign only, one of each per member and match, no reversal | `points.db.test.ts` › "battle sources (db)" group; `reversals.db.test.ts` › "battle rows -> 422 not_reversible"; `sources.test.ts` |
| 4 | Balance and Top đại gia include them; earned totals, Top Hoa Hậu and Kẻ hủy diệt cookie do not | `points.db.test.ts` › "battle rows: spend changes, earned does not"; `ranking.db.test.ts` › "pet battle rows on the boards" |
| 5 | Every org, existing and new, has `arena.pet`: games, 3 × 2, blocking, fixed size, not directional, not sittable | `map-items.db.test.ts` › the two SIM-260 tests; `sql-sync.test.ts`; `library.test.ts` › arena row; `item-spec.test.ts` › arena spec; `walk-path.test.ts` › arena blocks 6 tiles, no sit spot |
| 6 | `pnpm schema:check` and `pnpm test:db` pass; every new table has `org_id` | Run both. Section 2 of schema:check already tests `org_id` on every table, FK and unique key |
| 7 | (widening) The AI generator is never offered `arena.pet` | `brief.test.ts` › "arena.pet is never offered" |

**Previous-build check (criterion 1).** "Previous" = the latest release tag, the image that really runs before this one. The implementer runs it on the local compose database only, in a separate checkout of that tag:
1. In the old checkout: `pnpm install --frozen-lockfile`, `pnpm migrate`, `pnpm seed:dev`, `pnpm build`.
2. From the ticket tree: `pnpm migrate` against the same database.
3. Start the **old** build against it. `/api/readyz` is 200. With a local sign-in: save a room layout (the save calls `map_items_seed`), open the editor palette (no arena, no error), open Points and the three boards, send a cookie gift, grant and reverse a grant. No 5xx in the log. Without a sign-in, log that this part was not run and rely on step 4.
4. Copy the migrations newer than the tag into the old checkout's `db/migrations/` and run the **old** `pnpm test:db` there: old server code and SQL against the new schema. The only failures accepted are tests that pin map item counts or seed bodies; list each one in `impl-log.md`.

## Ming verification after merge
- Before the production deploy: take the pre-release backup and run the name-clash query from the migration header (expected: no org listed).
- This must be live in production **one release before SIM-264** (ticket, Technical notes).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/<ts>_pet_battles.sql` | Create | Tables, slot trigger, seed, backfill, ledger | **Yes** |
| `db/migrations/README.md` | Add one entry at the end | Repo convention: previous image, rollback, later-widening rule | **Yes** (path) |
| `src/lib/points/sources.ts` | Three sources in the lists (Approach 3) | AC 3, 4 | No |
| `src/lib/points/sources.test.ts` | Extend | AC 3, 4 | No |
| `src/ui/copy/points.ts` | Three labels at 149-167 | `satisfies Record<PointsSource, string>` fails typecheck without them | No |
| `src/lib/sprites/arena.ts` | Create: `export const ARENA_KEY = "arena.pet";` (like `jukebox.ts`) | One key constant, reused by SIM-263/264/266 | No |
| `src/lib/sprites/keys.json` | Add `arena.pet` | Registry entry | No |
| `src/lib/map-items/library.ts` | `ARENA_KEY` in `FIXED_SIZE_FIXTURES` (19) | Fixed size | No |
| `src/lib/layout-ai/brief.ts` | Return null for `ARENA_KEY` next to the kiosk (28); update the comment (22) | Widening, AC 7 | No |
| `public/sprites/office.png`, `public/sprites/office.json` | Regenerate with `pnpm sprites:pack --keep-atlas` | Placeholder frame | No |
| `src/ui/announcements/officeScene.ts` | `OFFICE_ATLAS_VERSION` and the `SCENE_PROPS` x/y from the new `office.json`; values only | Its tests fail after any re-pack (SIM-255 plan) | No |
| `scripts/schema-check.mjs` | Counts, key lists, new section 50 | AC 2, 3, 5, 6 | No |
| `src/server/pet-battle/schema.db.test.ts` | Create | AC 2 | No |
| `src/server/points/{points,ranking,reversals}.db.test.ts` | Add cases | AC 3, 4 | No |
| `src/server/map-items/map-items.db.test.ts`, `src/server/map-items/sql-sync.test.ts` | Counts, new row, backfill | AC 5 | No |
| `src/lib/map-items/library.test.ts`, `src/lib/sprites/item-spec.test.ts`, `src/lib/sprites/walk-path.test.ts`, `src/lib/layout-ai/brief.test.ts`, `src/lib/layout-editor/palette.test.ts` | Counts and arena cases | AC 5, 7 | No |
| `src/lib/sprites/placement.golden.test.ts`, `src/lib/validate/layout.golden.test.ts` | Library count | Counts | No |
| `src/lib/sprites/__snapshots__/placement.golden.test.ts.snap`, `src/lib/layout-editor/__snapshots__/editor.golden.test.ts.snap`, `src/lib/validate/__snapshots__/layout.golden.test.ts.snap` | Update; only `arena.pet` lines may be added | Goldens iterate over the library | No |
| `scripts/sprites/committed-atlas.test.ts`, `scripts/sprites/placeholders.test.ts` | `SIM_260_KEYS` in every test that counts frames, including the one SIM-255 adds; one placeholder row | Atlas tests pin the frame count | No |

`src/server/points/balance.ts` and `ranking.ts` need **no edit**: both build their SQL from `sources.ts`.

## Data model / migration
One file, `<ts>` later than SIM-255's migration (planned as `20261223100000`) and every other one on `main`; re-check just before the PR. The design comes from reading only; no SQL here has been executed yet.

**Names.** The spec entities give `pet_battle_settings`, `pet_battles`, `pet_battle_rounds` (as CookieGift → `cookie_gifts`, LotteryDraw → `lottery_draws`), and match `src/lib/pet-battle/` from SIM-261. The helper table is `pet_battle_fighters`. The consult's `battle_*` table names are not used. Ledger sources keep the spec's `battle_*`.

Start with `set local lock_timeout = '5s';`, then sections in this order.

**1. `pet_battle_settings`** (no row = off)
| Column | Type |
|---|---|
| `org_id` | uuid not null, primary key |
| `enabled` | boolean not null default false |
| `max_stake` | integer not null default 20, check 1–1000 |
| `daily_stake_cap` | integer not null default 50, check 1–10000 and `>= max_stake` |
| `updated_by` | uuid null (actor `sub`, no FK) |
| `updated_at` | timestamptz not null default now() |

Constraints: `_pkey`, `_stake_check`, `_cap_check`.

**2. `pet_battles`** (one row per challenge and the match it becomes)
| Column | Type |
|---|---|
| `id` | uuid not null default gen_random_uuid(); the ledger `ref` |
| `org_id`, `room_id` | uuid not null; **no FK on `room_id`** (spec: plain value) |
| `challenger_id` | uuid not null |
| `opponent_id` | uuid null |
| `challenger_pet_id` | uuid not null (SIM-264 rewrites it at acceptance: "fixed at the start") |
| `opponent_pet_id` | uuid null |
| `stake` | integer not null, check 1–1000 |
| `open_request_id` | uuid not null |
| `accept_request_id` | uuid null |
| `status` | text not null default 'open' |
| `outcome`, `winner_id` | text null, uuid null |
| `opened_at` | timestamptz not null default now() |
| `started_at`, `ended_at` | timestamptz null |

- Primary key `(org_id, id)`. FKs with `org_id`: both fighters → `members (org_id, id)`, both pets → `wardrobe_items (org_id, id)`. No cascades.
- Unique `pet_battles_open_request_key (org_id, challenger_id, open_request_id)` and `pet_battles_accept_request_key (org_id, opponent_id, accept_request_id)`.
- Checks, bodies as in the consult §1 unless noted: `_not_self_check`, `_stake_check`, `_status_check`, `_state_check` (no opponent, pet, accept id or `started_at` on open / cancelled / expired; all four on running / finished), `_ended_check` (`(status in ('open','running')) = (ended_at is null)`; replaces the consult's times check), `_outcome_check` (outcome only on finished; winner exactly for win and forfeit), `_winner_check` (one of the two fighters).
- Partial unique index `pet_battles_org_room_live_key (org_id, room_id) where status in ('open','running')`.
- Indexes `pet_battles_org_challenger_started_idx` and `pet_battles_org_opponent_started_idx` on `(org_id, <fighter>, started_at) where started_at is not null` (SIM-264 daily cap).

**3. `pet_battle_rounds`**
- `org_id`, `match_id` uuid not null; `round_no` smallint, check 1–10; `deadline_at` timestamptz not null; `challenger_move`, `opponent_move` text null, check in attack / guard / special; `challenger_damage`, `opponent_damage` smallint null, check 0–2 (damage **taken**, as in SIM-261); `resolved_at` timestamptz null.
- Primary key `(org_id, match_id, round_no)`; FK `(org_id, match_id)` → `pet_battles`. `_resolved_check`: both damages set exactly when `resolved_at` is set.
- No HP or miss columns: SIM-261 derives them from these rows. A given-up match may keep its last round unresolved, so no rule ties rounds to the match status.
- Header comment: moves of an unresolved round are secret (GAM-12); never `select *` into an answer, never log.

**4. `pet_battle_fighters`** (who is in a live match)
- `org_id`, `member_id`, `match_id` uuid not null; primary key `pet_battle_fighters_pkey (org_id, member_id)`; FKs to `members` and `pet_battles`; index `(org_id, match_id)`.
- Filled only by the trigger `pet_battles_sync_fighters_trg` (after insert or update on `pet_battles`, for each row): the consult §2 function, renamed `pet_battles_sync_fighters()`. A live row holds a slot for each fighter, acceptance adds the opponent, an ended row frees both. It raises 55000 `pet_battles_fighters_fixed` when an ended row is updated or a fighter changes.
- No `on conflict do nothing`: the 23505 is the guarantee. The table is needed because two partial unique indexes on `pet_battles` miss "challenger in one match, opponent in another".

**5. `map_items_seed`** (new orgs): SIM-255 slice 1's **95-row** body copied whole, plus `(p_org, 'arena.pet', 'arena pet', 'games', 3, 2),` directly before `kiosk.lottery` (= `LIBRARY_ITEMS` order): **96 rows**.

**6. Backfill** (existing orgs): the statement at `20261217200100_map_items_xmas.sql:121-134` with this one row: from `map_item_catalogs`, ` (built-in)` on a name clash, `on conflict (org_id, builtin_key) do nothing`. Its section comment must start `-- 6.`, so tests can slice on it. Header pre-check: orgs with more than one row whose `device_type_key(name)` is in `('arena pet', 'arena pet (built-in)')`.

**7. Ledger, last** (ACCESS EXCLUSIVE and a scan until commit), from `20261221100000_cookie_gifts.sql:59-95`:
- `points_ledger_source_check`: the 17 sources, then `'battle_stake', 'battle_payout', 'battle_refund'`.
- `points_ledger_sign_check`: `'battle_stake'` in **both** negative lists.
- `points_ledger_before_insert()`: the same body, with the three in the refused `r.source in (...)`.
- "One of each per member and match" is the existing `points_ledger_org_member_source_ref_key` with `ref` = match id. No new index.
- Keep the text shape that `sources.test.ts:31-50` parses.

**Header must state.** Previous image: ignores the new tables and the unknown catalog row, never writes the new sources. An arena placed by this image is dropped on read by an older one and deleted at its next save of that room (as the kiosk). Rolling back after battle rows exist makes an older image count payouts as earned, hence the one-release gap. Later widenings keep the three sources.

**Downgrade.** None (R2). A later migration drops the trigger, function and four tables, restores the then-current seed body without `arena.pet` and deletes the `arena.pet` rows (placed fixtures first); the ledger checks stay wide while battle rows exist.

## API contract
None. SIM-264 maps `pet_battles_org_room_live_key` → `arena_busy` and `pet_battle_fighters_pkey` → `already_in_battle`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `pet-battle/schema.db.test.ts` › one live match per room | Second open row in the room refused `pet_battles_org_room_live_key`; allowed after the first is cancelled, expired or finished; another room or org allowed |
| › one live match per member: all four role crossings | Challenger or opponent in one match, then challenger or opponent in another: 23505 `pet_battle_fighters_pkey`; allowed after the first ends |
| › parallel transactions | Two clients open for one member in two rooms, and accept as the same opponent on two arenas: the second waits (`waitForLockWait`) and fails once the first commits |
| › challenger = opponent | On insert (running) and on accept: `pet_battles_not_self_check` |
| › state, outcome and winner checks | Open with opponent; running without pet; finished without outcome; win without winner; draw with winner; winner not a fighter; live with `ended_at` |
| › ended rows and fighters are fixed | 55000 `pet_battles_fighters_fixed` |
| › rounds | Round 0 and 11, unknown move, damage 3, half-resolved row, duplicate round refused; a null move accepted |
| › settings | Defaults false / 20 / 50; stake 0 and 1001, cap 0 and 10001, cap below stake refused |
| › org scope | Member, pet or match of another org refused by the FKs |
| › a deleted room keeps the battle | Deleting the room succeeds and the row stays |
| `points.db.test.ts` › battle sources (db) | Right sign inserts; wrong sign → `points_ledger_sign_check`; same source and ref twice → key; reversal of each → `points_ledger_reversal_rule` |
| `points.db.test.ts` › battle rows: spend changes, earned does not | Grant 50, stake −10, payout +20, stake −5, refund +5: spend 60, earned 50 (month and all time) |
| `ranking.db.test.ts` › pet battle rows on the boards | Richest includes them; earners and spenders list nobody who has only battle rows, and a member with a purchase shows only the purchase |
| `reversals.db.test.ts` › battle rows -> 422 not_reversible | Nothing written, as for lottery rows (179-208) |
| `sources.test.ts` | The three are not earned and not reversible; none is in `SPEND_SOURCES`; only `battle_stake` is negative |
| `map-items.db.test.ts` › SIM-260 new org; SIM-260 backfill | As the kiosk test (247) and jukebox backfill (261): adds once, second run none, clash gets ` (built-in)` |
| `sql-sync.test.ts` | `arena.pet` in `later` (128); backfill row equals the library row |
| `library.test.ts`, `item-spec.test.ts`, `palette.test.ts` | Full arena row and spec, group "games", counts |
| `walk-path.test.ts` › arena | Blocks its 3 × 2 tiles, no sit spot (as the jukebox, 365) |
| `brief.test.ts` › arena.pet is never offered | Copy of the kiosk test (33) |
| `placeholders.test.ts` | `["arena.pet", 96, 80, [0, -16]]` |
| `schema-check.mjs` section 50 | Table and constraint names; one refusal per rule in AC 2 and 3 |

## Approach
1. **Wait for SIM-255 (slice 1) to merge**, then branch. Copy its seed body, not the SIM-250 one.
2. Write the migration (R2, D3), then the DB tests against it.
3. `sources.ts`: append the three to `POINTS_SOURCES` in the check's order; add all three to `NOT_EARNED_SOURCES` and `battle_stake` to `NEGATIVE_SOURCES`. **Leave `SPEND_SOURCES` alone**: it feeds the spenders board. `NOT_REVERSIBLE_SOURCES` follows by itself. Update the doc comments. Labels: "Pet battle stake", "Pet battle won", "Pet battle returned" (GAM-12 *History*); "vs Lan" is SIM-267.
4. `keys.json`: group `games`, `dir` null, layer `furniture`, tiles `[3, 2]`, `blocks` true, `shadow` true. No `headroom` key. The existing `games` drawer in `placeholders.mjs` draws any size, so that file does not change; SIM-262 replaces the frame. Then `pnpm sprites:pack --keep-atlas` and update `officeScene.ts`.
5. **AI exclusion: here (widening).** SIM-263 lists it as a criterion, but this release puts the arena in the palette, and `buildBrief` offers every shown item. Without the line the generator could place arenas from day one, against LAY-07. It is one line and one test. SIM-263 keeps its criterion and finds it already met.
6. **Arena limit: SIM-263, with no index.** A layout save locks the room row, deletes all its placed fixtures and reinserts the submitted ones (`src/server/layout/save.ts:74,217-241`). So counting arenas in the request is race-free, which is how `jukebox_limit`, the other per-room limit, works (`src/lib/validate/layout.ts:172`). The kiosk needs its index because its limit spans rooms, and LAY-07 asks for a DB rule only there.
   - Until SIM-263 an Admin **can** place two arenas in a room. That is harmless: no battle can start before SIM-264, and matches are keyed by room, not by fixture. SIM-263 then refuses the room's next save until one is removed.
   - An index now would turn a second arena into a 500 unless the `arena_limit` refusal also moved here, which the ticket puts out of scope. An index added later could fail on existing rooms.
7. Counts (from SIM-255 slice 1 → this ticket):

   | Where | From | To |
   |---|---|---|
   | Library rows, new-org seed; `map-items.db.test.ts` SIM-135 `after` | 95 | 96 |
   | Library fixtures (`library.test.ts`) | 71 | 72 |
   | schema:check `stage2Org` and "deleted map item stays deleted" | 94 | 95 |
   | `map-items.db.test.ts` SIM-135 `before` | 77 | 78 |
   | Atlas frames | 644 | 645 |

   In `schema-check.mjs`, also add `arena.pet` to `newKeys` (1671) and to the exclusion in "46 rows the previous image wrote survive" (7071).
8. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm schema:check`, `pnpm test:db`, then the previous-build check. Read the snapshot diff: only arena lines may appear.
9. PR body: `src/ui/**` changes, so show the editor palette with the placeholder, or say why no screenshot was possible.

Rules: R1 (constants in `src/lib`), R2, R4 (the widening is declared above), R5, R6 (`org_id` leads every key and FK). R7 does not apply (no routes).

## Specialist input used
`consult-database-optimizer.md`:
- **Adopted:** settings, match and round tables; the slot table with its trigger; no room FK; ledger changes without touching `SPEND_SOURCES`; seed and backfill; fixed size; AI exclusion; daily cap indexes; only the fixed-fighter guard (open question 2 default).
- **Changed:** table names (above).
- **Rejected, `due_at`:** not in the spec's field list and a copy that can drift. Deadlines are in `pet_battle_rounds`, challenge expiry is `opened_at` + 2 minutes, and the live-room index already narrows an overdue read to the few live matches.
- **Rejected, `points_ledger_battle_result_key`:** beyond the acceptance criteria. SIM-264 must pay once under the match row lock, with its own tests.
- **Rejected, one-arena index and 422 mapping here** (open question 1): Approach 6.

`consult-software-architect.md` (older; the spec wins):
- **Adopted:** no fixture FK; sources released before the first writer; stakes off the spenders board.
- **Superseded:** `arena_*` names, one arena and one match per org, stored HP, a `none` move, splitting `SPEND_SOURCES`.

## Assumptions
- **SIM-255 slice 1 merges first**, as in its final plan (six items, 95 rows). If its counts move, keep the +1 and take the base from the merged code.
- **SIM-255 slice 2 comes after this ticket** and replaces `map_items_seed` again. It must copy this ticket's 96-row body, or new orgs lose the arena. The two must not run in parallel.
- **Hotspots (expect a rebase):** with SIM-255, the seed body, `keys.json`, `library.ts`, `brief.ts`, `schema-check.mjs`, the map item tests, the three snapshots and the atlas files. PR 566 (GAME-055, named in SIM-255's plan) also re-packs the atlas and changes the frame counts. After a rebase, take main's atlas and re-pack; never merge the atlas by hand.
- SIM-261 is independent: no shared files. Its rows map one to one to `pet_battle_rounds`.
- "Not sittable" needs no data: sit spots come from the library keys `chair.public` and `sofa`.
- The placeholder looks like the kiosk's, stretched to 96 × 80. That is acceptable until SIM-262.
- "A finished match's rows sum to 0" and "kept indefinitely" are not DB constraints here; SIM-264 covers the first with tests, and no API deletes matches.
- For SIM-264: settle overdue rows before opening or accepting, because an expired challenge holds its slots until its status changes.

## Blocking questions
None.

## Split proposal
None. The diff will exceed 400 lines, but about 100 are the copied seed body and most of the rest is tests, snapshots and the atlas; the new logic is one migration and a few small source edits. All parts must ship before SIM-264, so splitting would add a second High-path review without lowering the risk.
