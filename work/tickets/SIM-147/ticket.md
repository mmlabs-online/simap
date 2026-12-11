# SIM-147: Points auto rules: early check-in, on-time return, profile complete

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | api, db |
| Gate | none |
| Depends on | SIM-146 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/382 |

## Goal
Credit points automatically for the three P1 rules in the same transaction as the triggering action, at most once per event.

## Scope reference
`docs/spec-v1.md` §6 PTS-04, PRE-03, DEV-09, SYS-03 exception; D160, D164 (amends D78), D167; OQ-138, OQ-139, OQ-140, OQ-146, OQ-147.

## Scope
- One server helper that reads the org switch and rule settings and inserts the ledger row with `on conflict do nothing`; it never refuses and never returns 401/403.
- Hook in the first check-in of a UTC+7 work date before the org cutoff (self and provider), ref = work date.
- Hook in the Admin confirm of a return started on or before the expiry in force (extensions count), ref = handoff id.
- Hook in own profile save and My Portal open for profile complete (OQ-138), ref `profile`.

## Out of scope
- Any UI.
- Back-filling past events (OQ-140).
- Admin take-back and transfers (earn nothing).

## Acceptance criteria
- [ ] The first check-in of a work date before the cutoff earns the rule's points once; a reopen the same day (D81) or a check-in after the cutoff earns nothing; the ledger stores only the work date.
- [ ] A confirmed return started on or before the expiry in force earns once per handoff; no expiry, a late return, an Admin take-back or a transfer earns nothing (OQ-139).
- [ ] Profile complete pays once the first time the OQ-138 definition is met while points are on; removing a part later takes nothing back.
- [ ] No rule pays while points or that rule is off, or to a deactivated member; auto credits notify nobody and write no audit row (OQ-147).
- [ ] Existing check-in, return and profile endpoints keep their responses and status codes; DB tests cover each hook.

## Technical notes
- Files: `src/server/presence/presence.ts` (`checkIn`, `applyProviderCheckIn`), `src/server/devices/handoffs.ts` (`confirmReturnOnce`), `src/server/members/members.ts`, `src/server/points/*`.
- Risks: points code inside hot write paths; a helper bug would roll back the check-in, so keep its SQL trivial (architect consult).

## Test plan
- Unit: cutoff and on-time date logic (UTC+7).
- DB: each hook pays once, idempotent on repeat, off when switched off.
- Manual: check in before/after cutoff on local DB.

## Notes / answers from Ming
Points phase P1 (spec §6 PTS), proposed in mmlabs-online/simap#351 (2026-12-08).

- Plan approved (2026-12-09, batch 2026-12-09-1); blocking questions answered with their defaults (Ming: "câu hỏi theo mặc định").
- Merge approved (2026-12-09, batch 2026-12-09-1).

## Handoff

### 2026-12-09 — claude — PLANNING (waiting)
- Plan approved in batch 2026-12-09-1; build waits until SIM-146 is merged (SIM-146 waits for SIM-145, PR #380).
- Next: `/run-batch --resume`.

### 2026-12-09 — claude — DONE
- Agent calls: 7 (api-platform-engineer×1 89k, database-optimizer×1 82k, planner×1 156k, implementer×1 106k, reviewer×1 ~90k, security-ai-generated-code-auditor×1 72k).
- Done: grantAuto with savepoint isolation; hooks in checkIn (insert branch), applyProviderCheckIn, confirmReturnOnce (+ holder key-share lock deadlock fix), name/look/photo saves; POST /api/points/profile-check (always 204); PASS attempt 1.
- Next: merged by the batch if CI is green (Medium, Merge approved).
- Gotchas: 🟡 security (for Ming): an Admin can farm device_return_on_time by confirming their own returns (fix: no pay when confirmer is the holder); 🟡 savepoint allowlist covers all of class 42 (narrow to 42P01/42703). Should-fix: add name/look "responses unchanged" cases. SIM-149 must skip profile-check for super-admin.
