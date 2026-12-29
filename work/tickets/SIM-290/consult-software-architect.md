# Consult: software-architect, SIM-290

I had no shell, so I did not run `git show 67172ed9`. The checklist comes from SIM-280's plan, impl-log and the merged files. Open PRs were not checked.

## Findings

1. **Only the fee breaks the SIM-280 pattern.** `tug_play` belongs in `SPEND_SOURCES`; the xì dách sources do not. `NOT_EARNED`, `NEGATIVE` and `NOT_REVERSIBLE` spread that list (`src/lib/points/sources.ts:39-77`), so `tug_play` needs no other entry. `tug_reward` goes in `NOT_EARNED_SOURCES` only.

2. **Boards need no query change.**

| Board | `tug_play` | `tug_reward` | Why |
|---|---|---|---|
| Top đại gia, weekly and event | yes | yes | sums all rows (`src/server/points/ranking.ts:44`) |
| Kẻ hủy diệt cookie | yes | no | `SPEND_SQL` + `music_refund` (`:66-68`) |
| Top Hoa Hậu, weekly and event | no | no | explicit lists (`:57`, `:77-82`) |
| Earned totals | no | no | `NOT_EARNED_SQL` (`balance.ts:35-36`) |

3. **The migrator refuses out-of-order files.** A pending version older than the newest applied one throws (`db/migrator.js:72-77`). The version must be later than `20261229100000` and than any migration that ships first.

4. **Seed position.** `LIBRARY_ITEMS` sorts by group, then key (`library.ts:69`), so `machine.tug` goes between `kiosk.lottery` and `table.xidach`. `sql-sync.test.ts:129` checks the order.

5. **Hidden is not off.** SIM-292 only hides its section (`ticket.md:36`). SIM-282's plan also makes the server refuse switching on (`plan.md:10-11`).

## Recommendations

### Files to change
**Migration (R2)**
- Start from `20261229100000_xidach.sql`: seed body (`:199-308`, becomes 103 rows), backfill (`:313-323`), both ledger checks and the trigger (`:328-366`).
- Add `tug_play` to both negative lists; add both sources to the source check and the refused-reversal list.
- Add an entry to `db/migrations/README.md`.

**Source**
- `src/lib/points/sources.ts`: append both after `xidach_return`, in SQL order; fix the comments at 38 and 48-53.
- `src/server/points/ranking.ts:65`: comment only (reward not subtracted).
- `src/ui/copy/points.ts:203`: "Tug-of-war play", "Tug-of-war won". The `satisfies Record` at 204 requires both. SIM-296 adds the opponent. They have no diacritics, so `no-literals.test.ts` should not need an exemption.
- New `src/lib/sprites/tug.ts` with the key constant.
- `keys.json` (beside 4584): copy the kiosk values, 2 × 1.
- `library.ts:21-29` (fixed size); `layout-ai/brief.ts:31-33` (return null).
- `pnpm sprites:pack --keep-atlas`, then `officeScene.ts:8,27-31`.

**Tests**
- `sources.test.ts`: the exact `SPEND_SOURCES` list and title (71-81) must gain `tug_play`; SIM-280 did not touch this. Add a SIM-290 case.
- `points`, `ranking` and `reversals` `.db.test.ts`; `history-format.test.ts:190`.
- New `src/server/tug/schema.db.test.ts`.
- `sql-sync.test.ts`: `later` set (149-160) and a backfill case.
- `map-items.db.test.ts`: new-org and backfill cases (copy 309-352).
- `item-spec`, `library`, `palette`, `walk-path`, `brief`, `compile` tests.
- `placeholders.test.ts:28`: probably `["machine.tug", 64, 48, [0, -16]]`, as the kiosk.
- `committed-atlas.test.ts`: `SIM_290_KEYS` in `LATER_KEYS` (115) and the filters at 970, 1251, 1293, 1321.

**Counts**

| Where | From | To |
|---|---|---|
| `library.test.ts` 69-71, 260; `item-spec.test.ts` 56-57; `placement.golden` 93-94; `layout.golden` 141-142 | 102 | 103 |
| `library.test.ts:80` (fixtures) | 76 | 77 |
| `map-items.db.test.ts` 692 / 693 | 84 / 102 | 85 / 103 |
| `schema-check.mjs` 1712-1714, 1722-1726 | 102 | 103 |
| `schema-check.mjs` 1715, 1744 | 101 | 102 |

- `schema-check.mjs`: also the key lists at 1767 and 7269, and a new section 53 modelled on 8408-8569.

**Goldens:** the placement, editor and layout snapshots. Only `machine.tug` lines may be added.

### Play row (`tug_plays`)
| Field | Rule |
|---|---|
| `room_id`, `tile_x`, `tile_y` | Plain values, no FK (spec:189) |
| `member_id` | Composite FK with `org_id` (R6) |
| `opponent smallint` 1-5 | The lib uses string ids; SIM-293 maps through `TUG_OPPONENTS.no` |
| `week date` | Check it equals the UTC+7 Monday of `started_at` |
| `fee`, `reward` | Positive amounts used; do not hard-code 50-500 (OQ-387) |
| `rules_version smallint`, `seed bigint` | Not null; seed 0..4294967295. `pg` returns bigint as a string by default, but `tugSchedule` throws on a non-integer (`schedule.ts:41`), so SIM-293 must convert |
| `request_id` | Unique (org, member, request) |
| `status` | running / won / lost / unfinished |
| `hold boolean`, `input smallint[]` | Null until won or lost, then required. An empty list is valid. Cap at 1000 entries (`TUG_MAX_EVENTS`); leave tick limits to the lib |
| `reward_paid boolean` | True only when won |
| `started_at`, `match_ends_at`, `result_until`, `ended_at` | Store both deadlines (start + 18 s, then + 2 min), so a later rules change cannot move a running play |

- Unique `(org_id, member_id) where status = 'running'`. A new start marks the old play unfinished before inserting.
- Unique `(org_id, member_id, week, opponent) where reward_paid`.
- **No unique key for a busy machine.** It is free at `match_ends_at` while its row may stay `running` (spec:4358-4366). SIM-293 needs a lock per org, room and tile; add a partial index on `(org_id, room_id)` for running rows.
- Small guard trigger: setup fields and ended rows never change. This table creates cookies.
- `tug_settings`: copy `xidach_settings`.

### Release order
**An older image on the new schema** ignores the tables and never writes the sources. It drops a placed machine on read and deletes it at that room's next save. Once tug rows exist, it:
- counts rewards as earned, and fees as negative earnings;
- leaves fees off Kẻ hủy diệt cookie;
- labels both rows "Other".

The database still refuses reversals.

**The relaxed rule is safe here on one condition:** the server, not only the UI, refuses switching on until SIM-296. Then no tug row can exist before SIM-296. The rule becomes:
- SIM-290 **and** SIM-293 live one release before SIM-296.
- SIM-290 is needed for correct totals. SIM-293 is needed so a rollback can still settle running plays.
- SIM-292 gains an acceptance criterion: `PUT` on is 409 `not_allowed` while a `TUG_AVAILABLE` constant is false; off always works.

Without that condition, keep the current rule. It is in `SIM-290/ticket.md:40`, `SIM-293/ticket.md:39` and `backlog.md:572`; I did not find it in the spec's tug sections. Ming approved the relaxation for SIM-280 only, so ask him at plan approval.

## Risks
- **SIM-281 repacks the same atlas** and edits `officeScene.ts` and `committed-atlas.test.ts`. Do not build in parallel; the second one re-packs from main.
- **SIM-283 has area `db`.** If it ships a migration first, renumber this one.
- Until SIM-292, a room can hold more than 10 machines. SIM-292 must let such a room remove them.
- A second name clash in one org aborts the migration. Put the pre-check query for `machine tug` in the header.

## Open questions
1. Ming: accept the relaxed release rule with the server refusal? Default: yes.
2. Guard trigger now or in SIM-293? Default: now, to avoid another High-path migration.
