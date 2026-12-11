Verdict: PASS

## Attempt 1 — 2026-12-11

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all matched files correct.
- `pnpm typecheck && pnpm check:layers` — exit 0; "2116 files, no violations".
- `pnpm test` — exit 0 (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — not run (no migration or server change; CI only).

### Acceptance criteria
- [x] Regression test fails on main, passes after — `notifications-state.test.ts` › `BUG-026 arrival signal` › "a new unread notification bumps arrivals once and the balance rise it causes runs a celebration check". `countUpdate` does not exist on main, so the test fails there; it passes now. impl-log records the pre-fix `TypeError`. The test level cannot see the provider effect (node env, no jsdom), as the plan states.
- [x] A new unread notification re-reads the balance once; a rise runs the check — `NotificationsProvider.tsx:158-176` writes `arrivals` in the same `setState` as `unread`. `AppShell.tsx:38-39` passes `balanceTick + arrivals` as `useOwnBalance`'s `refreshKey`. `flowStep` balance 5 then 7 gives check `[false, true]` (test).
- [x] No re-read when the count does not rise — test "first load, equal count and a drop do not bump arrivals". The `!r.ok` and stale-`seq` early returns come before the `arrivals` write. The `d === 0` branch is unchanged and leaves `arrivals` alone. Local decrements (`setUnread`, `markAll`) are untouched.
- [x] Open rules unchanged — the diff leaves `celebration-gate.ts` and `celebration-flow.ts` alone. `CookieCelebrationProvider.tsx` has a doc comment edit only. The existing tests are green.
- [x] All checks pass — see above.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `src/ui` imports only `src/ui` files (check:layers clean). R4: every changed file is in the plan, with no out-of-plan files and no High path touched. R5: regression and edge tests are present. No new UI copy (D36). R6 and R7: no server code changed.

### Blockers from review agents
None (no security-trigger paths changed).

### Nits (do not block)
- Some new lines in the spec and doc comments run past the 120-column wrap used elsewhere (e.g. SHL-01, OQ-213, `useOwnBalance.ts` doc). oxfmt does not enforce this for markdown or comments.
- `refreshCount` reads `latest.current.arrivals`, which could in theory be stale under two overlapping refreshes. The `seq` guard drops the older one, so it is harmless.

### Follow-ups (out of scope)
- Add jsdom and @testing-library/react (needs Ming, D2) for provider-level behaviour tests of `NotificationsProvider` and `CookieCelebrationProvider`.
- Plan assumption to spot-check later: grant and mission-approval credits commit their ledger row in the same transaction as the notification. If not, that case falls back to the next navigation.

### Ming verification after merge
- On the deployed app, with two accounts in one org: A stays on the check-in view and B sends A kudos (or an Admin grants A cookies). Within a few seconds A's bell rises, the header balance updates and the celebration pop-up opens without a navigation. If a dialog is open or a field is focused, it opens once the dialog closes, the field loses focus or A navigates.
