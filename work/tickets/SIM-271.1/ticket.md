# SIM-271.1: Maintenance page and Admin notice (SHL-08)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, api |
| Gate | none |
| Depends on | SIM-271 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/587 |

## Goal
An Admin turns maintenance on and off from Configurations, and every Admin can see that the org is in maintenance.

## Scope reference
`docs/spec-v1.md` SHL-08 *Switch*, *Admin notice*; SHL-05 (added by SIM-271). Slice 2 of
`work/tickets/SIM-271/plan.md` (*Slice 2 outline*), approved by Ming on 2026-12-23.

## Scope
- Configurations → **Maintenance** (`/configurations/maintenance`), last sub-entry, Admin only.
- `/api/me` tells an Admin that maintenance is on; a notice in the shell links to the page.

## Out of scope
- The refusal, the switch API and the member screen (SIM-271).
- Schedule, custom message, allow list; suppressing notifications and push (A3).

## Acceptance criteria
- [x] An Admin sees the current state and turns it on after a confirmation, or off; Managers and Users do not see the entry.
- [x] A failed save shows an error and leaves the shown state as stored.
- [x] While on, Admins see a notice in the shell with a link to the page. It changes at once for the acting Admin and on the
  next page load or "Refresh permissions" for other Admins (A4).
- [x] The page and the notice work on mobile, by keyboard, and in light and dark.

## Technical notes
- Server route: `GET` / `PUT /api/org/maintenance`; the wrapper sets `ctx.maintenance` for Admins (both from SIM-271).

## Test plan
- Unit: nav lists, page view, confirm dialog, session mapping, `/api/me` body.
- Manual: screenshots of the page, the dialog and the notice.

## Notes / answers from Ming

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls: 6, tokens about 745k total, in/out split not reported (api-platform-engineer×1 78k, frontend-developer×1 99k, planner×1 142k, implementer×1 214k, reviewer×1 118k, security×1 93k)
- Done: page, dialog, notice, `/api/me` flag; review PASS on attempt 1; PR opened.
- In progress / next: Ming reviews and merges. Suggested ticket: bind an `apiFetch` re-send to the org it started in (security review F1).
- Gotchas: no run record in `work/runs/`, because this session cannot push `main`. Org switch and the Identity sign-in path are not browser-tested.
