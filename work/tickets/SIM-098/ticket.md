# SIM-098: Seat-usage history API rebuilt from the audit log

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | architecture, api, db |
| Gate | none |
| Depends on | — |
| Needs Ming | M-117 (done), M-129 |
| Attempts | 0 |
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
- Never reads presence data (D78).
- Planner checks that every code path that changes a seat's occupant or existence writes one of these audit actions;
  gaps go to follow-ups.

## Out of scope
- The chart (SIM-098.2); scheduled reports, exports.

## Acceptance criteria
- [ ] For a seeded audit history the API returns the expected assigned/total counts per day, per room and org-wide.
- [ ] Day boundaries use UTC+7; ranges 30/90/365 work; days before the first audit row are marked as no data.
- [ ] Manager+ only; org-scoped (R6); no presence table is read.

## Technical notes
- Waits for OQ-91 (M-129): layout save, forced room delete, member deactivation and ROO-04 import change seats
  without `seat.*` audit rows; choose per-seat rows from now on, read those rows' meta, or accept drift; disabled rooms
  in or out of the history.
- Query cost over audit grows with history; consider an index on (org, entity, time) — planner decides (migration →
  plan approval if added).

## Test plan
- Unit: series builder from synthetic audit events (replace, release, deleted seats, room deleted).
- DB: `pnpm test:db` with a seeded audit log.

## Notes / answers from Ming
- 2026-12-03 Ming (M-117, idea round SIM-093–099): build it from the audit log; daily chart, 30/90/365 days, org-wide and per room.

## Handoff
- 2026-12-03 — claude — BACKLOG; M-117 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-117.
