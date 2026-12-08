# Implementation log — SIM-097

## Attempt 1 — 2026-12-08

### Files touched
| File | Required because |
|---|---|
| src/lib/members/admin-guard.ts (+test) | pure decision (AC1/AC2); unreadable role for a non-Admin actor fails closed |
| src/server/members/admin-guard.ts (+test) | guard: Admin skips; else target sub from DB, live Identity read; 404/409/502 before any write (R6/R7) |
| src/app/api/members/[id]/deactivate/route.ts, reactivate/route.ts | call the guard before the domain function |
| src/app/api/members/admin-target-routes.test.ts (new) | route tests for both routes (one file instead of two) |
| src/app/api/members/route.test.ts | mock the new guard so existing Manager-path tests stay unit-level |
| src/lib/members/types.ts, src/server/members/manage.ts | `MemberDto.isAdmin` display hint (is_admin column alias) |
| src/ui/members/MembersView.tsx, MembersPage.tsx | `canChangeAdmins` prop; hide Deactivate/Reactivate on Admin rows for non-Admins |
| src/ui/members/MembersView.test.tsx, member-form.test.ts | fixtures + AC3 test |
| src/server/members/manage.db.test.ts | isAdmin follows snapshot (CI only, not run here) |

### Tests added / changed
- lib admin-guard.test.ts, server admin-guard.test.ts (incl. snapshot never queried), admin-target-routes.test.ts, MembersView.test.tsx Admin rows, manage.db.test.ts isAdmin.

### Checks (actual output summary)
- typecheck: pass (pnpm typecheck), check:layers: no violations
- format:check: all matched files use the correct format
- test: 667 files passed, 1 skipped; 6869 tests passed, 7 skipped
- build: pass

### Out-of-plan files
None beyond the table above (route.test.ts mock is a test-only necessity).

### Follow-ups (noticed, not done)
- Spec clarification (isAdmin hint from snapshot) skipped as optional.
- Flag in PR: Managers cannot deactivate/reactivate anyone in orgs without the members credential configured (guard fails closed). Hint wording stays in code comments; `tier-usage.test.ts` forbids naming the snapshot column in other files' string literals, so guard comments avoid it.

### Scope self-check
- Could the diff be smaller? No.

## Attempt 2 (REWORK) - 2026-12-08

Fixed review Issue 1 (test-only change).

### Files touched
| File | Required because |
|---|---|
| src/server/members/tier-usage.test.ts | allow manage.ts (is_admin hint), title updated; guard also flags `m.tier` alias literals in non-allowed files |

### Out-of-plan files
- src/server/members/tier-usage.test.ts: is_admin display hint (D122, SIM-097) in manage.ts reads the snapshot; guard must list it. Never authorization.

### Follow-ups
- PR item for Ming: R6/D127 say `members.tier` is used only for notification recipients; SIM-097 also uses it as a UI hint (`MemberDto.isAdmin`) to hide Deactivate/Reactivate. Authorization stays on the live Identity read. Ming to confirm and amend spec section 2 line 90 / R6 wording, or reject (then the button stays visible and the server 409 applies).

### Checks (attempt 2)
- format:check ok; typecheck ok; check:layers 1677 files, no violations; test 667 files passed, 1 skipped, 6869 tests passed; build pass

### Scope self-check
- Test-only change; no CLAUDE.md or spec edits.
