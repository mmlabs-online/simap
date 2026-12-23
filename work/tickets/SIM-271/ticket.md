# SIM-271: Maintenance mode per org: only Admins can enter while it is on

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, api, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/584 |

## Goal
An Admin can put their org into maintenance with one switch. While it is on, Managers and Users cannot use the org in
simap; Admins keep working and can switch it off.

## Scope reference
Not in `docs/spec-v1.md` yet; requested by Ming on 2026-12-23. This ticket adds a spec item next to SHL-05
(Configurations), the AUT-02 refusal, and a decision row. Related: R6, R7, D7, D86, D127, D161.

## Scope
- A per-org maintenance switch, off by default, stored with the org's settings.
- The auth wrapper refuses non-Admins of an org in maintenance.
- Configurations → **Maintenance** (Admin): the switch, with a confirmation before turning on.
- A maintenance screen for refused members, and a notice in the shell for Admins while it is on.
- Audit row, spec text, decision row.

## Out of scope
- Start/end schedule, a custom message, an allow list of people, one switch for all orgs.
- Blocking sign-in at mmlabs Identity: members still sign in, then see the maintenance screen.
- Pausing time-based data: lottery draws, battle timeouts and streaks run by their normal rules.

## Acceptance criteria
- [x] While on, every org API call by a Manager or User is refused with 403 `org_maintenance`, from the auth wrapper and
  before any side effect (R7). Admins, including the D86 super-admin grant, are not affected.
- [x] The tier comes only from the verified token, never from `members.tier` (R6, D127). Another org is not affected.
- [x] Only an Admin turns it on or off (403 for others). Each change writes one audit row with the old and new value.
- [x] A refused member sees a maintenance screen with "Try again", "Switch organization" (when they have several) and
  "Sign out". A page already open moves to that screen at its next API call.
- [x] A refusal from another org's token (the cross-org cookie total, D161) does not move the current org to that screen.
- [x] After the switch is turned off, "Try again" lets the member in without signing in again.
- [x] The migration is expand-only; the previous image keeps working (R2). A failed read of the switch answers 503, as
  the member gate does today.

## Technical notes
- Server: `src/server/http/with-auth.ts` (after the member gate, so a deactivated member still gets
  `member_deactivated`), `src/server/members/gate.ts` (read the switch in the same query: no extra round trip; must
  also work when the member or the `org_settings` row is missing), `src/server/org-settings/org-settings.ts`.
- Suggested: `org_settings.maintenance_enabled boolean not null default false`, and a separate route for the switch, so
  the season PUT stays unchanged.
- Client: `src/lib/api/error.ts`, `src/lib/api/fetch.ts` (`ACCESS_CODES`; today only a 401 tells the gate, so a 403
  `org_maintenance` needs its own handler beside `setAuthLostHandler`), `src/lib/identity/flow.ts`,
  `src/ui/auth/AuthGate.tsx`, `DevGate.tsx`, `views.tsx`, `src/lib/nav.ts`.
- An older client maps the unknown code to `forbidden` ("no permission"); acceptable during a deploy.
- Room and member event streams already open live until the token expires (60 minutes at most). They carry only a
  signal kind, no org data, and the reads they trigger are refused.
- Risk: a bug in this check can lock out every org. Tests must cover the switch off and a missing settings row.

## Test plan
- Unit: wrapper matrix (tier × switch × super-admin grant), handler not called on refusal, gate failure, `/api/me`
  view mapping, the fetch handler, nav.
- DB: default off, set and unset, audit row, two orgs, `pnpm schema:check`.
- Manual: screenshots of the Maintenance page, the refused screen and the Admin notice.

## Notes / answers from Ming
- 2026-12-23 — Ming: "tôi muốn thêm 1 công tắc, khi bật bảo trì thì tất cả user không có quyền access ORG chỉ role admin
  được vào. Công tắc bật theo org".
- 2026-12-23 — Plan approved (2026-12-23), Ming: "Duyệt plan SIM-271", defaults A1 to A6. The Admin page and notice are SIM-271.1.

## Handoff

### 2026-12-23 — claude — BLOCKED (plan approval)
- Agent calls: 3, tokens about 396k total, in/out split not reported (database-optimizer×1 54k, api-platform-engineer×1 105k, planner×1 238k)
- Done: consult (db, api); `plan.md` READY for slice 1 of 2; no code.
- In progress / next: Ming approves the plan (A1 to A6); then add a dated "Plan approved" line, create SIM-271.1 (Admin page and notice) and implement slice 1.
- Gotchas: the approved SIM-269 plan also uses migration version `20261223150000`; take a later timestamp here, and check that D242 is still free. Board row and to-do item M-271 are on this branch only: the session may push only `claude/eloquent-gauss-sh9mba`. No run record yet (it goes with the board commit on `main`).

### 2026-12-23 — claude — DONE
- Agent calls: 6 since approval; reported tokens per agent, in/out split not reported (implementer×2 185k, reviewer×2 120k, security×2 136k; last reported figure of each resumed agent)
- Done: slice 1 implemented; review 1 REWORK (D242 taken by SIM-269, now D243), review 2 PASS; PR opened.
- In progress / next: Ming reviews and merges; then SIM-271.1 (page with the switch).
- Gotchas: no run record in `work/runs/`, because it goes with the board commit on `main`, which this session cannot push. "Try again" and the org switch are not browser-tested.
