## SIM-290 DB consult (read-only; nothing run)

### Findings
1. **A machine index on `status='running'` would be wrong.** A machine is free once match time is over (`docs/spec-v1.md:4358`), but that player's result may still arrive for 2 minutes and pay (`:4356`). The next player must free the machine without closing the play.
2. **The migrator** (`db/migrator.js:72-76`) throws on a pending version older than the newest applied one. If the DB has a version above every local file, it applies nothing at all (`:251-253`).
3. **The newest migration is `20261229100000_xidach.sql`.** It has the current 24 sources (`:328-340`), the trigger body (`:343-366`) and the 103-row seed body (`:199-308`).
4. **Scope conflict: the item needs art.** `LIBRARY_ITEMS` is built from the sprite registry (`src/lib/map-items/library.ts:37-41,81`), so `machine.tug` needs a `src/lib/sprites/keys.json` entry (blocking and 2 × 1 live there, not in the DB) and at least a placeholder atlas frame. The ticket puts art out of scope.

### Recommendations
**Tables** (name them `tug_settings`, `tug_plays`; `tug_play` is the ledger source)

`tug_settings`: `org_id uuid not null` PK, `enabled boolean not null default false`, `updated_by uuid null`, `updated_at timestamptz not null default now()`.

`tug_plays`, PK `(org_id, id)`:

| Column | Definition |
|---|---|
| `id` | uuid default `gen_random_uuid()`; ledger ref |
| `org_id`, `member_id` | uuid not null; FK to `members(org_id, id)` |
| `request_id` | uuid not null |
| `room_id` | uuid not null, no FK |
| `tile_x`, `tile_y` | integer not null, `>= 0` (as `room_tile_layout.sql:15-20`) |
| `opponent` | smallint not null, 1..5 |
| `week_start` | date not null, check `= date_trunc('week', started_at at time zone 'Asia/Ho_Chi_Minh')::date` (as `kudos.sql:32`) |
| `rules_version` | smallint not null, `>= 1` |
| `seed` | bigint not null, 0..4294967295 (`pg` returns a string) |
| `status` | text not null default `'running'`: `running`, `won`, `lost`, `unfinished` |
| `reward` | integer not null default 0, `>= 0`; `reward = 0 or status = 'won'` |
| `machine_held` | boolean not null default true; `not machine_held or status = 'running'`, so inserts and finishes must set it consistently |
| `started_at`, `ends_at` | timestamptz not null; `ends_at > started_at` (countdown plus 15 s) |
| `ended_at` | timestamptz null; `(status = 'running') = (ended_at is null)` |

Do not hard-code the reward amounts in checks (they are code constants, OQ-387).

**Keys and indexes** (names `tug_plays_*`, all led by `org_id`):
- `_request_key`: unique `(org_id, member_id, request_id)` (start idempotency). Result idempotency is by play id.
- `_org_member_live_key`: unique `(org_id, member_id) where status = 'running'`.
- `_org_member_week_paid_key`: unique `(org_id, member_id, week_start, opponent) where reward > 0`. It also serves the weekly ladder read; no other ladder index is needed.
- `_org_machine_live_key`: unique `(org_id, room_id, tile_x, tile_y) where machine_held`. It also serves active plays by room (filter `ends_at > now()`).
- `_org_room_won_idx`: `(org_id, room_id, ended_at) where status = 'won'`, for the few-second win line on the map (`spec:4378`).

**Stale rows: let the DB enforce it.** In the start transaction, under the member lock:
1. If the member's running play has `ends_at <= now()`, set it `unfinished`, `machine_held=false`. Otherwise refuse `already_playing`.
2. `update ... set machine_held=false where <this machine> and ends_at <= now()`. This leaves the other member's play `running`, so it can still pay.
3. Insert. Map 23505 by constraint name to `machine_busy` or `already_playing`.

**Guard trigger** (precedent `xidach.sql:142-193`): finished rows never change; identity, machine, opponent, week, seed, version and times are fixed; `machine_held` only goes true to false. 55000 `tug_plays_fixed`.

**Ledger** (last in the file, under `set local lock_timeout = '5s'`):
- Copy `xidach.sql:328-366`, keeping all 24 values including `xidach_hold` and `xidach_return`.
- Add both tug sources to the source check, only `tug_play` to both negative lists, and both to the trigger's refused list.
- Keep the text format that `src/lib/points/sources.test.ts:32-40` parses.
- `NOT VALID` gains nothing inside one transaction (`db/migrations/README.md:434-435`).
- In `sources.ts`, put `tug_play` in `SPEND_SOURCES` (this makes it negative, not earned and in the spenders board, `ranking.ts:68`) and `tug_reward` only in `NOT_EARNED_SOURCES`. Update `sources.test.ts:71`.
- Add labels in `src/ui/copy/points.ts`. The celebration allowlist (`src/lib/points/celebration.ts:9`) stays unchanged.

**Seed and backfill**
- `create or replace map_items_seed` with the full xidach body (104 rows). Put `('machine.tug','machine tug','games',2,1)` between `kiosk.lottery` and `table.xidach` (sort order, `library.ts:69`).
- Copy the backfill at `xidach.sql:313-323`; it covers seeded orgs, and new orgs get the row from the function.
- Put the name-clash pre-check for `'machine tug', 'machine tug (built-in)'` in the header.
- App side: add to `FIXED_SIZE_FIXTURES` (`library.ts:21`) and exclude in `itemRole` (`src/lib/layout-ai/brief.ts:31-33`).
- No one-per-room index; the limit of 10 belongs to layout save.

**Version:** use a timestamp above `20261229100000` and above everything on `main` at merge time; rename before merge if another lands. A local DB that applied the old name will then fail as "missing locally".

**Tests**
- `scripts/schema-check.mjs`: new section with exact constraint and index names (as `:8408-8457`); both signs; both reversals refused; xì dách rows still accepted. Add `machine.tug` to the key lists at `:1767` and `:7269`.
- New `src/server/tug/schema.db.test.ts`: paid-win uniqueness (a second win with reward 0 is allowed); the same opponent in another week; `week_start` at the Sunday/Monday UTC+7 edge; one running play per member; two members on one machine; stale release leaving the other play payable; request-id replay; guard and checks; org isolation.
- `src/server/map-items/sql-sync.test.ts` must read the new file.
- `map-items.db.test.ts`: new org, seeded org, rerun and name clash (pattern `:309-354`).
- Board tests: fee counts in spenders, reward is not subtracted, neither counts in earners, including the event board.
- CI already runs both suites (`.github/workflows/ci.yml:57-59`).

### Risks
- **Deadlock (rare):** two members each closing their own stale play and releasing the other's machine can cross row locks (40P01). Retry once or map to `machine_busy`.
- **Deploy locks:** the ledger checks take ACCESS EXCLUSIVE and scan the table, and new member FKs briefly block `members` writes. Deploy at a quiet time with a backup.
- **Rollback:** an older image counts `tug_reward` as earned and `tug_play` as negative earned once rows exist. Ship one release before SIM-293.
- **Older image and the map:** it drops a placed `machine.tug` on read and deletes it at that room's next save.

### Open questions
1. Is a placeholder sprite and `keys.json` entry allowed in SIM-290? Without it the fourth and fifth acceptance criteria cannot be met consistently (the library/SQL sync tests would fail). I recommend allowing it.
2. A machine moved mid-play leaves its old tile busy until `ends_at` (about 18 s at most). I recommend accepting this.

Migration and migrator paths: `/home/user/simap/db/migrations/20261229100000_xidach.sql`, `/home/user/simap/db/migrator.js`.
