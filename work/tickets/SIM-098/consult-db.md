# SIM-098 consult: database-optimizer

SIM-098 consult (database). Read-only. Sources: ticket.md, spec DSH-03 (spec-v1.md:1204) and OQ-91, init.sql audit_log (lines 208-221), db/migrations/README.md (migrator rules), and the seat.*/room.* audit writes under src/server.

## Findings

1. **Schema.** `audit_log(id uuid pk random, org_id, actor_sub, action text, entity text, entity_id uuid null, meta jsonb null, created_at timestamptz default now())`. There is no sequence column. Existing indexes:
   - `(org_id, created_at desc, id desc)`
   - `(org_id, entity, entity_id, created_at desc)`
   - `(org_id, actor_sub, created_at desc)`
   - It is append-only (a trigger blocks update, delete and truncate). Inserts are fine in tests.

2. **Gap in the SIM-120 writes.** The worktree does not match the spec's claim that every path writes per-seat rows.
   - `src/server/layout/save.ts` writes only `room.layout_save` and `seat.set_change`. It writes no `seat.create` or `seat.delete`.
   - The AI-generation path shows the same pattern (`src/server/layout` has no `seat.create` or `seat.delete`).
   - Per-seat rows are present in these places:
     - `seats.ts`: create (L405), delete (L458), assign/replace/unassign (L327-360), release (L584).
     - `rooms.ts`: forced delete writes `seat.release` plus `seat.delete`.
     - `manage.ts`: deactivate writes `seat.release`.
     - `disable.ts`: writes `seat.unassign` with `reason: room_disabled`.
     - `import.ts`: writes `seat.create`.
   - The layout editor is the main way seats appear, so without it the replay will under-count total seats. Check whether SIM-120 is really merged. Treat this as a blocking question.

3. **Room attribution is inconsistent in `meta`.**
   - `seat.create` has `room` (the code) but no `roomId`. `seat.assign`, `seat.replace` and `seat.unassign` have `code` only. `seat.release` and `seat.delete` in the room-delete and deactivate paths have `roomId`. `disable.ts`'s `seat.unassign` has neither.
   - `audit_log.entity_id` is the seat id, and the seats table has `room_id`. Per-room series therefore need either a `roomId` in `meta` on every `seat.*` row or a join to current `seats`.
   - A join cannot cover deleted seats, and it cannot cover seats that moved rooms, if any can.
   - Room codes may be renamed or reused, so the code is not a safe key.

4. **Ties on `created_at`.**
   - `writeAudit` uses `now()`, which is constant inside a transaction. Room delete writes `seat.release` and then `seat.delete` with the same timestamp, and `id` is a random uuid.
   - Ordering by `(created_at, id)` is therefore not causal within a transaction. `import.ts` works around this with a +1µs offset for `seat.create`.
   - Resolve ties in JS by action rank: create < assign/replace < unassign/release < delete. Delete is terminal.

## Recommendations

**Read query (one per request, org-scoped, R6).** Fetch all `seat.*` rows up to the end of the range, not only rows inside it. Replay needs the state carried in from before the range. Also fetch the room lifecycle rows.
```sql
select entity, entity_id, action, created_at, id,
       meta->>'roomId' as room_id, meta->>'room' as room_code
from audit_log
where org_id = $1
  and created_at < $2            -- end of last UTC+7 day, as a timestamptz
  and ( (entity = 'seat' and action in ('seat.create','seat.delete','seat.assign','seat.unassign','seat.release','seat.replace'))
     or (entity = 'room' and action in ('room.create','room.delete','room.disable','room.enable')) )
order by created_at, id;
```
- Use `orgQuery` with the org-id guard. The `meta` fields should be minimal. Do not select `actor_sub`, and never join presence (D78).
- Fetch the "first audit row of the org" with a separate `select min(created_at) from audit_log where org_id=$1`. It is index-only on `audit_log_org_created_idx`. It is needed because "no data before the first audit row" refers to any audit row, not only seat rows.
- Do the replay in a pure function in `src/lib` (unit-testable). Keep SQL as the fetch only, and keep bucketing out of SQL (see timezone).

**Indexes and migration.**
- Recommend no new migration for v1. `audit_log_org_entity_idx (org_id, entity, entity_id, created_at)` serves `org_id=$1 and entity in ('seat','room')`. It returns the rows in `(entity, entity_id)` order, so the result needs a sort (in SQL or JS). The `action` filter runs as a heap filter.
- The cost is proportional to total seat-entity rows for the org, not to the 30/90/365 range. This follows from carry-forward state.
- Seat rows other than the six actions (`set_change`, `cannot_seat`) are filtered out after the index. This is cheap at v1 scale.
- Only if EXPLAIN on seeded volume shows trouble, add a partial index in a new file:
  ```sql
  create index audit_log_org_seat_hist_idx on audit_log (org_id, created_at, id)
    where action in ('seat.create','seat.delete','seat.assign','seat.unassign','seat.release','seat.replace',
                     'room.create','room.delete','room.disable','room.enable');
  ```
  - This is expand-only under R2, because the previous image ignores the index.
  - `CREATE INDEX CONCURRENTLY` does not work. The migrator runs each file in one transaction and refuses `concurrently` and `begin`/`commit` (README lines 8-9).
  - A plain `create index` takes a SHARE lock on `audit_log` for the build, so audit inserts block while it runs. That is seconds at expected volume.
  - It goes through plan approval, as the ticket says. Add the `README.md` entry for the migration.

**Plan concerns.**
- Assumed volume (confirm with Ming): about 10^2–10^3 seats per org and about 10^4–10^5 seat audit rows per year. This is a bitmap or index scan returning at most about 100k small rows. Memory in Node is fine (about 100 B per row).
- Risks:
  - The audit log is kept forever (D38), so the scan cost grows monotonically.
  - A `jsonb` `meta->>` extraction on every row is cheap.
  - Do not select the whole `meta`.
  - Run the 365-day case on a seeded load of about 100k rows.
- If it ever becomes slow, add a cache in memory per org with a TTL, or a snapshot table. Both are out of scope (the spec says no snapshot table is required).

**Bounds and pagination.**
- Validate `days` in {30, 90, 365} (422 otherwise), and optionally `roomId` (uuid; 404 if not in the org).
- Range: end = today's UTC+7 date (inclusive, partial day included). Start = end − (days−1). Day d ends at `(d+1) 00:00 +07` = `d 17:00Z`.
- No row pagination. The response is bounded by days × (1 + rooms) points, at most about 365 × (1 + rooms).
- The event fetch is one query. If you want to cap memory, use keyset paging on `(created_at, id)` with a chunk of about 5000 inside one `repeatable read` read-only transaction. A single query is simpler and enough.
- Per-room: either return all rooms in one response (`rooms: [{roomId, points}]`) or accept `roomId`. Recommend one response with all rooms, because one replay yields both.

**Timezone.**
- Bucket in JS with a fixed +7h offset (UTC+7 has no DST): `day = floor((epoch_ms + 7h)/86400000)`, using the project's D35 helper if one exists in `src/lib`. Reuse it.
- In SQL, use `timestamptz` comparisons only (`created_at < $2`). Do not use `::date` or `at time zone`. The pg session timezone would otherwise matter.
- A day's value = the state after the last event of that day, carried forward over days with no events. Seat counts as assigned if the last assignment action is assign or replace. Seat counts toward the total if it was created and not deleted.
- A seat in a disabled room is excluded on the days the room is disabled. Decide whether this means "disabled at end of day" or "any part of the day" (see Q4).
- Days before the org's first audit row are `null` (no data).
- Rows on days before SIM-120: history is approximate (D124). Say so in the response docs.

**DB tests (`pnpm test:db`, seeded audit log, inserted directly).**
1. Expected assigned/total per day, org-wide and per room: create, assign, replace, unassign, release, delete, room delete, and import ties.
2. R6: a second org with its own rows (including the same seat uuid) leaves the first org's counts unchanged.
3. UTC+7 boundary: an event at `16:59:59.999Z` falls on day d, and `17:00:00Z` falls on d+1.
4. Days before the first audit row return `null`. Ranges of 30, 90 and 365 return the right number of points, and the carried-in state is correct at the range start (events before the range start).
5. Same-`created_at` tie (release+delete, or create+assign in one transaction), with ids ordered both ways.
6. Disabled room: seats excluded on disabled days, back after `room.enable`. A room deleted while disabled.
7. No read of presence. Assert via a spy on the SQL text, or check that the presence tables stay empty in the seeded data and the result does not change.
8. Route-level: User gets 403 from the wrapper with no query run; invalid `days` is rejected.
9. Optional EXPLAIN smoke on about 50k seeded rows. Assert no seq scan on `audit_log` for the org filter.

## Risks
- Under-count if the layout-save path really writes no `seat.create` or `seat.delete` (finding 2). The same applies to AI generation.
- Per-room series is wrong or unattributable for seats whose rows lack `roomId`.
- Same-transaction timestamp ties (finding 4).
- The scan grows with history forever (D38).

## Blocking questions for Ming
1. Is SIM-120 fully merged, including layout save and AI generation writing per-seat `seat.create` and `seat.delete`? The worktree's `save.ts` does not. Default: not merged; treat it as a dependency and have the planner add the missing writes to SIM-120, or block SIM-098 until they land.
2. May SIM-098 add `roomId` to `seat.create`, `seat.assign`, `seat.replace` and `seat.unassign` meta going forward (and `disable.ts`'s `seat.unassign`)? Default: yes, small change in a SIM-120 follow-up. Older rows fall back to a join on the current `seats.room_id`, and deleted seats without `roomId` appear only in the org-wide series.
3. New partial index? Default: none in v1; add one in a follow-up only if EXPLAIN on about 100k rows shows a problem.
4. Disabled room: is the seat excluded on a day if the room is disabled at the end of that day, or on any part of that day? Default: end of day (the same state-at-end-of-day rule as everything else).
5. Does today (the partial UTC+7 day) count as the last point? Default: yes, as a live value.
6. Response shape: one response with org-wide plus all rooms, or `roomId` as an optional filter? Default: both in one response, with the optional `roomId` filter.

Files: /home/user/wt-SIM-098/work/tickets/SIM-098/ticket.md, /home/user/wt-SIM-098/db/migrations/20261120150000_init.sql, /home/user/wt-SIM-098/db/migrations/README.md, /home/user/wt-SIM-098/src/server/audit/write.ts, /home/user/wt-SIM-098/src/server/layout/save.ts, /home/user/wt-SIM-098/src/server/seats/seats.ts, /home/user/wt-SIM-098/src/server/rooms/rooms.ts, /home/user/wt-SIM-098/src/server/rooms/disable.ts, /home/user/wt-SIM-098/src/server/rooms/import.ts, /home/user/wt-SIM-098/src/server/members/manage.ts.
