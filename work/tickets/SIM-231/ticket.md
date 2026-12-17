# SIM-231: Show manual grants to their recipient as given by the system (D217)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, api, security |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/508 |

## Goal
A member who receives a manual cookie grant sees it as given by the system ("The system gave you N cookies"), never
the granter's name; the real actor stays recorded for Admins, Managers and the audit log.

## Scope reference
- `docs/spec-v1.md` PTS-03 (*Sender shown as the system*), PTS-05 (history label), PTS-14 (grant celebration line),
  NTF-01 (points bullet); OQ-294, OQ-295 (accepted 2026-12-17).
- `work/decisions.md` D217; D36 (English UI copy), D179 / PTS-11 (cookie wording), R6.

## Scope
- Own history API (`GET /api/points/me/history`, `listOwnHistory`) returns no granter name or id for `grant` rows.
- History label "From the system" for `grant` rows in the member's own Cookies history.
- Celebration line "The system gave you N cookies" for every grant (replaces the named line and "An administrator
  gave you …" in `src/ui/copy/cookie-celebration.ts`).
- NTF-01 grant text `The system gave you N cookies: "<reason>"`; the grant notification payload gains the reason;
  a stored payload without a reason reads "The system gave you N cookies."

## Out of scope
- Bulk grant (SIM-232, SIM-233).
- Mission approvals and kudos wording (keep the person, OQ-294); reversals and other `actor: null` sources.
- Admin member-history and Manager own-grants views (keep the actor).

## Acceptance criteria
- [ ] `GET /api/points/me/history` carries no granter name or id on `grant` rows; mission, kudos and other rows are
      unchanged.
- [ ] The member's own Cookies history shows "From the system" on grant rows.
- [ ] The grant celebration reads "The system gave you N cookies" (with the reason) for any granter, Admin or Manager.
- [ ] A new grant notification reads `The system gave you N cookies: "<reason>"`; an older payload with no reason
      reads "The system gave you N cookies."
- [ ] The Admin view of a member's history, a Manager's list of own grants, the ledger `actor` and the audit row still
      show or store the real granter.

## Technical notes
- Files: `src/server/points/history.ts` (`listOwnHistory` only), `src/server/points/grants.ts` (notification payload),
  `src/ui/copy/notifications.ts`, `src/ui/copy/cookie-celebration.ts`, `src/ui/copy/points.ts`, the history and
  celebration formatters (`history-format.ts`, `celebration-lines.ts`).
- Risks: `actor: null` already means "system" in the history DTO; limit the change to the `grant` source so
  reversal and mission labels do not change by accident. No migration.

## Test plan
- Unit: own history maps `grant` rows without actor; copy and formatter tests for history label, celebration and
  notification (with and without reason); Admin/Manager history keep the actor.
- Manual: grant as Admin and as Manager, open the recipient's notification, Cookies history and celebration.

## Notes / answers from Ming
- 2026-12-17: "Hệ thống đã tặng" for every grant (single and bulk, any granter), English copy (D217). OQ-294/OQ-295
  defaults accepted ("Tạo 3 ticket").

## Handoff
- 2026-12-17 (orchestrator): review attempt 1 was PASS, but security-review.md 🟡 shows AC5 not met in the UI (shared `granterText` makes the Admin member-history dialog read "From the system"). Sent back as attempt 2 for that one fix.

### 2026-12-17 — claude — DONE
- Agent calls: 6 (planner×1 sonnet, implementer×2, reviewer×2 sonnet, security-ai-generated-code-auditor×1).
- Done: own history hides the granter on grant rows; "From the system" / "The system gave you N cookies" copy; reason in the grant notification payload; Admin view keeps the granter (attempt 2, from the security review 🟡). PR #508, base of the stack SIM-231 → SIM-232 → SIM-233.
- In progress / next: SIM-232 stacked on this branch.
- Gotchas: test:db runs locally against a throwaway Postgres on 127.0.0.1:5433.

