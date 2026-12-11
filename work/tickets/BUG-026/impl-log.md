## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| src/ui/notifications/notifications-state.ts | pure `countUpdate` (arrival delta + arrivals counter) |
| src/ui/notifications/NotificationsProvider.tsx | `arrivals` in State/INITIAL; `refreshCount` uses `countUpdate`, writes `arrivals` only on a rise |
| src/ui/AppShell.tsx | `useOwnBalance(pathname, balanceTick + arrivals)` |
| src/ui/points/useOwnBalance.ts, src/ui/points/CookieCelebrationProvider.tsx | doc comments only |
| src/ui/notifications/notifications-state.test.ts | regression + edge tests |
| docs/spec-v1.md | PTS-14 checks/opens, OQ-213, SHL-01, NTF-02 amendments |
| work/decisions.md | D188 |

### Tests added / changed
- notifications-state.test.ts › BUG-026 arrival signal › "a new unread notification bumps arrivals once and the balance rise it causes runs a celebration check" (regression; written first and run before the fix: failed with `TypeError: countUpdate is not a function`, passes after)
- same › "first load (no baseline), equal count and a drop do not bump arrivals"
- same › "a burst raises arrivals once per refresh that saw a rise, not per notification"

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: no violations (2116 files)
- format:check: all matched files use the correct format
- test: 828 files passed | 1 skipped; 8511 tests passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Add jsdom + @testing-library/react (needs Ming, D2) for provider-level behaviour tests.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: small code change (about 30 lines), tests, docs.
