# SIM-098: Seat-usage history API rebuilt from the audit log

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | architecture, api, db |
| Gate | none |
| Depends on | SIM-120 |
| Needs Ming | M-117 (done), M-130 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

## Goal
Manager+ can get the daily number of assigned seats and total seats over time, per room and for the org, without a
cron or snapshot table.

## Scope reference
- `docs/spec-v1.md` DSH-03 (D123); §9 Non-goals (amended).
- SYS-03 / D38 (audit kept forever), D78 (presence never used for reporting), R6.

## Scope
- Rebuild daily series (UTC+7 days) from audit rows `seat.create`, `seat.delete`, `seat.assign`, `seat.unassign`,
  `seat.release`, `seat.replace` (and room create/delete where needed), starting at the first audit row.
- API for Manager+: ranges 30 / 90 / 365 days, org-wide and per room; Users get 403 from the auth wrapper.
- Never reads presence data (D78). Seats of a disabled room are left out on the days it is disabled (D124).

## Out of scope
- The chart (SIM-098.2); scheduled reports, exports.

## Acceptance criteria
- [ ] For a seeded audit history the API returns the expected assigned/total counts per day, per room and org-wide.
- [ ] Day boundaries use UTC+7; ranges 30/90/365 work; days before the first audit row are marked as no data.
- [ ] Manager+ only; org-scoped (R6); no presence table is read.

## Technical notes
- OQ-91 answered (D124): SIM-120 makes every seat-changing path write per-seat `seat.*` rows; history before that is
  approximate. Disabled rooms do not count on the days they are disabled.
- Query cost over audit grows with history; consider an index on (org, entity, time) — planner decides (migration →
  plan approval if added).

## Test plan
- Unit: series builder from synthetic audit events (replace, release, deleted seats, room deleted).
- DB: `pnpm test:db` with a seeded audit log.

## Notes / answers from Ming
- Plan approved (2026-12-16, batch 2026-12-16-1); all batch questions by default (D205).
- Merge approved (2026-12-16, batch 2026-12-16-1).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-03 Ming (M-130, OQ-91): option (a) per-seat audit rows from now on; disabled rooms not counted (D124).
- 2026-12-03 Ming (M-117, idea round SIM-093–099): build it from the audit log; daily chart, 30/90/365 days, org-wide and per room.

## Handoff
- 2026-12-03 — claude — BACKLOG; M-117 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-117.

### 2026-12-16T01:42Z — batch 2026-12-16-1 — DONE
- Attempt 1: reviewer PASS (fmt/tc/layers 2332/test 9548/build/schema:check/test:db dashboard 18); security PASS, one 🟡 (full-history replay cost not covered by statement_timeout).
- Follow-ups: bound the replay cost (row cap, cache or snapshot); spec DSH-03/D124/OQ-91 text (layout save creates no seats); clock_timestamp() for seat audit rows; optional roomId in meta; move the UTC+7 helpers to a neutral lib/time.
- Perf: 10.5k rows, 365 days in 60 ms, index scan on audit_log_org_entity_idx.
- Agent calls: consult architect+db, planner, implementer, reviewer, security.

### 2026-12-16 — batch 2026-12-16-1 — MERGED
- PR [#478](https://github.com/mmlabs-online/simap/pull/478) squash-merged by the agent (medium, Merge approved D205).
