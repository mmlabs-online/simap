
## Attempt 1
- Files: all plan files (src/lib/points/history.ts, src/server/points/history.ts, src/ui/points/history-format.ts, src/ui/copy/points.ts, celebration-lines.ts, cookie-celebration.ts, src/lib/notifications/build.ts + types.ts, src/ui/copy/notifications.ts, src/server/points/grants.ts) and the listed tests.
- Tests added/updated: history.test.ts hideGranterOnGrants; history.db.test.ts (new own-history test, old actor assertion updated); grants.db.test.ts payload excerpt; history-format, celebration-lines, cookie-celebration, cookie-copy, notifications-state, notifications tests.
- Checks: pnpm typecheck, check:layers, format:check green; pnpm test all green after fix (986 files passed). pnpm build not run. pnpm test:db NOT run: DATABASE_URL not set here (db tests unverified locally; CI runs them).
- Out-of-plan files: src/ui/points/HistoryList.test.tsx (line 46 expected "From Lan", now "From the system"; direct consequence).
- Follow-ups: none.
- Scope self-check: no other changes.

## Attempt 2 (REWORK, security-review AC5)
- Files: src/ui/points/history-format.ts (`granterText(item, member = false)`: "From the system" for grants only when `member`; admin view keeps "From <name>" / "From an administrator" for grants with an actor), src/ui/points/HistoryList.tsx (passes `member`), history-format.test.ts, HistoryList.test.tsx (admin "From Lan", member "From the system"; line 46 expectation back to "From Lan" for the default admin render).
- Checks: format:check, typecheck, check:layers, pnpm test all exit 0. test:db not run (no DATABASE_URL).
- Out-of-plan files: none new. Follow-ups: none.
- Scope self-check: only the listed issue.
