# SIM-191: First check-in rule: schema and API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/414 |

## Goal
Reward simply checking in: the first check-in of the day earns cookies, and an early one earns the early bonus on top.

## Scope reference
`docs/spec-v1.md` PTS-04 *First check-in*, PTS-02, PTS-10, PRE check-in; OQ-190 to OQ-193; D180, D181 (amends D164, D78).

## Scope
- Forward-only expand migration (R2): add `checkin` to `points_ledger_source_check`; add `checkin_on` (default false) and `checkin_points` (default 2, same range check as the other rules) to `points_settings`.
- Add `checkin` to `AUTO_SOURCES` (`src/lib/points/auto.ts`); pay it in the check-in transaction beside `checkin_early`: two ledger rows on an early first check-in, each reversible on its own (OQ-191).
- Only the first check-in of the UTC+7 work date pays; self and provider both count; a reopen or later check-in never pays; no back-fill (OQ-192).
- Settings API reads and writes the new rule; history returns the work date only, never the check-in time (OQ-193).

## Out of scope
- Settings page and history UI labels (SIM-192).

## Acceptance criteria
- [ ] With the rule on, the first check-in of a day writes one `checkin` row (ref = work date); an early one writes `checkin` and `checkin_early`; a second check-in that day writes nothing.
- [ ] With the rule off (the default), behaviour is unchanged.
- [ ] The settings API reads and writes `checkin` on/off and points within the range; org-scoped (R6), auth codes only from the wrapper (R7).
- [ ] No API, list or report exposes check-in times or who checked in; history rows carry the date only.
- [ ] The previous image keeps working on the widened schema (expand only).

## Technical notes
- Files: a new migration in `db/migrations/`, `scripts/schema-check.mjs`, `src/lib/points/auto.ts`, `src/server/points/auto.ts`, settings read/write, the check-in path, tests.
- Risks / open questions: High tier (migration) → Ming approves the plan. The migration timestamp must follow any migration SIM-176/177 adds. The previous image's history view needs a fallback label for unknown sources.

## Test plan
- Unit and DB: both rules on/off combinations, re-check-in, provider check-in, reversal of one row, settings range, org scoping.
- Manual: turn the rule on in a dev org and check in before and after the cutoff.

## Notes / answers from Ming
Ming, 2026-12-10: "theo mặc định hết": OQ-186 to OQ-193 answered with their defaults (D181).

Plan approved (2026-12-10) — Ming: "duyệt plan SIM-191, chạy tiếp" (M-190).

## Handoff

### 2026-12-10 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 default ~45k, api-platform-engineer×1 default ~56k, planner×1 default ~89k; ~190k; in/out split not reported)
- Done: consults saved; plan.md READY (migration `20261211110000_points_checkin_rule.sql`, High tier).
- In progress / next: Ming approves the plan (M-190), then `/run SIM-191` implements it.
- Gotchas: the `checkin` row's created_at must be the work-date start (no check-in time leak); the PUT accepts 14 or 16 keys; rename the migration if a later timestamp lands on main first.

### 2026-12-10 — claude — DONE
- Agent calls: 3 this run (implementer×1 default ~88k, reviewer×1 default ~78k, security-ai-generated-code-auditor×1 default ~80k; ~246k; in/out split not reported). Earlier: consults + planner ~190k (see BLOCKED entry). Ticket total 6 calls, ~436k.
- Done: migration, `checkin` rule, settings API (14/16 keys), work-date-only history; review attempt 1 PASS; security no 🔴. PR opened (high).
- In progress / next: Ming merges (High tier); deploy the migration before the image; then SIM-192 (after SIM-190).
- Gotchas: rename the migration if a later timestamp reaches main before merge; SIM-190/192 must keep `sources.checkin` and `history.otherSource`.
