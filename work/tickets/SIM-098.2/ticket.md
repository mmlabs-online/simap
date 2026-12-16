# SIM-098.2: Dashboard seat-usage trend chart for Manager+

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-098 |
| Needs Ming | M-117 (done) |
| Attempts | 2 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | — |

## Goal
Manager+ see how seat occupancy changed over time on the Dashboard.

## Scope reference
- `docs/spec-v1.md` DSH-03 (D123); §9 Non-goals (amended).
- SYS-03 / D38 (audit kept forever), D78 (presence never used for reporting), R6.

## Scope
- A line chart on the Dashboard (Manager+ only): assigned seats and total seats per day; range 30/90/365; org-wide
  with a room picker. Plain SVG, no chart library (stack unchanged). Copy in `src/ui/copy/dashboard.ts`.
- "No data before <date>" for days before the first audit row; accessible summary text.

## Out of scope
- Exports, presence-based charts (D78).

## Acceptance criteria
- [ ] Manager+ see the chart; Users do not.
- [ ] Switching range and room updates the chart; values match the API.
- [ ] Readable at 390 px, in dark mode, and has a text summary (not colour alone).

## Test plan
- Unit: scale/path helpers.
- Browser: Dashboard as Manager and as User.

## Notes / answers from Ming
- Plan approved (2026-12-16, batch 2026-12-16-1); all batch questions by default (D205).
- Merge approved (2026-12-16, batch 2026-12-16-1).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-03 Ming (M-117, idea round SIM-093–099): daily line chart, 30/90/365 days, org-wide and per room.

## Handoff
- 2026-12-03 — claude — BACKLOG; M-117 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-117.

### 2026-12-16 — DONE (batch 2026-12-16-1)
- Implemented per plan (seat-usage chart card on the dashboard, Manager+). Review attempt 1 REWORK: request gate stayed closed after a StrictMode remount (dev only); fixed in rework 1 (gate created per mount, unit test). Round 2 PASS.
- Checks: format, typecheck, layers 2366, 9712 tests, build green.
- Agents: ux-architect 1, frontend-developer 1, planner 1, implementer 2, reviewer 2. Tokens ~0.42M (subagent totals). Reworks 1.

### 2026-12-16 — batch 2026-12-16-1 — MERGED
- PR [#479](https://github.com/mmlabs-online/simap/pull/479) squash-merged by the agent (medium, Merge approved D205).
