# SIM-089: Presence status on the map (busy, in a meeting, at lunch)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux, api, db |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-108 (done) |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/346 |

## Goal
A checked-in member can set a short status (Busy, In a meeting, At lunch, Focus) that colleagues see on their character and in the Online list, so they know whether to walk over.

## Scope reference
`docs/spec-v1.md` PRE-10 Presence status (D156; Ming 2026-12-08, M-108). Builds on PRE-03, PRE-05, PRE-06 and the D93 presence signal.

## Scope
- Four fixed statuses: Busy, In a meeting, At lunch, Focus (no free text). Set and cleared from the check-in view while checked in.
- Stored on the member's presence row (forward-only expand migration, R2): ends with the presence (check-out, PRE-05 day end); a seat move keeps it; a new check-in starts with none.
- Shown as an icon over the character on the room map and as icon + text beside the name in the Online list; never colour alone (D98).
- Changes reach viewers through the existing `presence` room signal (D93) and the PRE-06 fallback poll.

## Out of scope
- Free-text or custom statuses, calendar-driven statuses, notifications.
- Hand-slot props for statuses (VIS-02 P3, VIS-06): later candidate (§10, D156).

## Acceptance criteria
- [ ] A checked-in member can pick one of the four statuses and clear it from the check-in view.
- [ ] Without an active check-in the API refuses with 409 `not_checked_in`; an unknown status is 422 (validator in `src/lib/validate/`). No 401/403 after the auth wrapper (R7).
- [ ] Other members viewing the room see the icon over the character and icon + text in the Online list within about a second (presence signal) or the PRE-06 fallback poll.
- [ ] The status is gone after check-out and after the work date ends (earlier work date counts as ended); a seat move keeps it; a new check-in starts with none.
- [ ] Org-scoped (R6), display-only (D78): not in exports, search, the Dashboard; no audit row.
- [ ] Icon has screen-reader text; readable at every zoom like name tags (D80); reduced motion respected.

## Technical notes
- Migration adds a nullable status column (or equivalent) on the presence row with a CHECK on the four values: High path → plan approval and Ming merges.
- Status keys and icons: plan choice (original pixel icons, D45); copy in `src/ui/copy/`.

## Test plan
- Unit: status validator; presence service set/clear rules (check-out, earlier work date, move keeps it); route handler codes.
- DB (`pnpm test:db`): set/clear scoped by org; cleared on check-out.
- Manual: two browsers in one room; set each status, check map icon and Online list; check out and back in.

## Notes / answers from Ming
Plan approved (2026-12-08, Ming: "duyệt plan SIM-089, chạy tiếp"; M-149). Confirm-in-chat points 1–5 of the plan accepted with their defaults.
- 2026-12-08 Ming (M-108): "Làm, 4 trạng thái" → D156; scope written as spec PRE-10. Ticket refined from the parked idea.

## Handoff
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-108.
- 2026-12-08 — claude — scope decided (M-108, D156); spec PRE-10 added; ticket refined, unparked, runnable.

### 2026-12-08 — claude — BLOCKED
- Agent calls: 3 (frontend-developer×1 40k, ux-architect×1 37k, planner×1 123k; default models)
- Done: consult (frontend-developer, ux-architect; max 2 consultants, db/api not consulted); plan.md READY, no blocking questions.
- In progress / next: Ming approves the plan (M-149, migration = High path); then /run SIM-089 resumes at IMPLEMENT.
- Gotchas: status must be reset on same-day reopen, check-out and system end (end.ts); map redraw needs its own status key; column named `status_key` (members already has `status`).

### 2026-12-08 — claude — DONE
- Agent calls: 3, about 221k tokens in total: implementer×1 (default model) 103k, reviewer×1 (default model; the diff is over 100 lines and touches a High path) 78k, security-ai-generated-code-auditor×1 40k.
- Done: implemented on the approved plan in attempt 1, review PASS, and the security review has no blockers. PR #346.
- In progress / next: Ming merges the PR (High tier, migration). CI must pass `test:db` and `schema:check`. Ming does the manual two-browser and phone checks after merge.
- Gotchas: there was no Postgres in the sandbox, so the 9 DB tests and schema-check §14b ran only in CI. The PR branch also carries the SIM-140.6 blocked-plan files from this session's earlier run.
