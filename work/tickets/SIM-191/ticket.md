# SIM-191: First check-in rule: schema and API

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | M |
| Areas | db, api, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-10 |
| Claimed by | claude@2026-12-10T10:39:19Z |
| PR | — |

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

## Handoff
