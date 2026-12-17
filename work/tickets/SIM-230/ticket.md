# SIM-230: Lobby contract migration: presence.room_id not null, drop the trigger

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db |
| Gate | plan-approval |
| Depends on | SIM-228 |
| Needs Ming | M-247 |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/536 |

## Goal
Finish the expand/contract cycle once no running image writes presence without `room_id`: make it not null and drop the sync trigger (OQ-290).

## Scope reference
docs/spec-v1.md PRE-16 *Data* ("Contract steps … follow in a later migration"); OQ-290; R2.

## Scope
- `check (room_id is not null) not valid` → validate → `set not null` → drop the check.
- Drop the OQ-290 trigger and its function.
- Drop `presence_org_seat_date_idx` only if nothing uses it.

## Out of scope
- Any behaviour change.

## Acceptance criteria
- [ ] Runs only after an image with SIM-228 is live in production (recorded in the plan; Ming confirms).
- [ ] After the migration a presence insert without `room_id` is rejected (DB test).
- [ ] The trigger no longer exists; schema check updated.
- [ ] Current-image tests pass against the contracted schema.

## Technical notes
- Needs Ming: confirm the SIM-228 image is deployed before running.

## Test plan
- Unit: Vitest for new pure logic (rules, spawn pick, validators).
- DB: `pnpm test:db` cases for every acceptance criterion that touches SQL.
- Manual: check-in view in dev with a lobby room and a seatless member.

## Notes / answers from Ming
- 2026-12-17 — Ming: "đã release". Verified: release/0.5.4 (deployed 15:09 UTC, deployment 8636149748 success) contains SIM-228 (#517) and later lobby tickets, so no running image writes presence without `room_id`.

- Plan approved (2026-12-17, batch 2026-12-17-11). High tier: Ming merges the PR.

## Handoff
### 2026-12-17 — claude — DONE
- Agent calls: 5, tokens ≈300k subagent totals (database-optimizer×1 67k, planner×1 85k, implementer×1 51k, reviewer×1 61k, security-ai-generated-code-auditor×1 36k; model per agent file)
- Done: two-file contract migration (not valid check → pre-check, validate, set not null, drop temp check, presence_seat_room_check, trigger and function); README, schema-check, presence-schema test rewrite, 9 DB fixtures write room_id. Reviewer PASS attempt 1 (incl. migrate, schema:check, migrate:smoke, full test:db, pre-check refusal proven); security no 🔴/🟠. PR #536 — High tier, waiting for Ming to merge.
- In progress / next: Ming merges #536, runs the production null-count pre-check before release (M-247), never rolls back below 0.5.4.
- Gotchas: precondition verified from GitHub deployments (release/0.5.4 success 15:09 UTC contains #517).
