
## Attempt 1
- Files: all plan files (src/lib/points/history.ts, src/server/points/history.ts, src/ui/points/history-format.ts, src/ui/copy/points.ts, celebration-lines.ts, cookie-celebration.ts, src/lib/notifications/build.ts + types.ts, src/ui/copy/notifications.ts, src/server/points/grants.ts) and the listed tests.
- Tests added/updated: history.test.ts hideGranterOnGrants; history.db.test.ts (new own-history test, old actor assertion updated); grants.db.test.ts payload excerpt; history-format, celebration-lines, cookie-celebration, cookie-copy, notifications-state, notifications tests.
- Checks: pnpm typecheck, check:layers, format:check green; pnpm test all green after fix (986 files passed). pnpm build not run. pnpm test:db NOT run: DATABASE_URL not set here (db tests unverified locally; CI runs them).
- Out-of-plan files: src/ui/points/HistoryList.test.tsx (line 46 expected "From Lan", now "From the system"; direct consequence).
- Follow-ups: none.
- Scope self-check: no other changes.
