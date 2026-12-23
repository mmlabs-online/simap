# Implementation log — SIM-271.1

## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `src/app/api/me/route.ts` | AC 3: `maintenance: true` for an Admin while the switch is on |
| `src/lib/identity/flow.ts`, `dev-flow.ts`, `src/lib/session.ts` | AC 3: the flag through both session paths; `withMaintenance` with the org guard |
| `src/ui/session.tsx`, `src/ui/auth/AuthGate.tsx`, `DevGate.tsx` | AC 3: `setMaintenance` shell action |
| `src/lib/nav.ts`, `src/ui/copy/{shell,configurations}.ts` | AC 1: Configurations sub-entry, card text, notice text |
| `src/ui/copy/maintenance.ts`, `src/ui/maintenance/*` | AC 1, 2, 4: API client, `runSave`, page, view, dialog |
| `src/ui/MaintenanceNotice.tsx`, `src/ui/AppShellView.tsx` | AC 3, 4: notice bar |
| `src/ui/index.ts`, `src/app/(app)/configurations/maintenance/page.tsx` | AC 1: route |
| `work/tickets/SIM-271.1/screenshots/*` | UI PR rule |

### Tests added / changed
- `src/app/api/me/route.test.ts` › maintenance field (SHL-08); `fakeAuth` takes the gate answer
- `src/lib/identity/flow.test.ts` › maintenance mapping; `dev-flow.test.ts` › maintenance reaches the ready DevView
- `src/lib/session.test.ts` (new) › withMaintenance
- `src/lib/nav.test.ts`, `src/ui/AppShellView.test.tsx`, `NavGroup.test.tsx`, `configurations/ConfigurationsView.test.tsx` › entry added to the lists
- `src/ui/AppShellView.test.tsx` › maintenance notice (SHL-08)
- `src/ui/maintenance/`: `maintenance-api`, `maintenance-state`, `MaintenanceSettingsView`, `MaintenanceDialog`,
  `MaintenanceSettingsPage` tests (new)

### Checks (actual output summary)
- typecheck: exit 0; check:layers: 2731 files, no violations
- format:check: exit 0 (oxfmt run first on the changed files)
- test: 1071 files passed, 1 skipped; 11571 tests passed, 7 skipped
- build: exit 0
- test:db (local throwaway Postgres): 104 files, 1810 tests passed. It ran before the last change, which only touched
  the notice's classes.

### One-off flow check (`next dev` with the dev gate, Playwright, all `/api/*` answers stubbed)
- Opening the dialog sends no PUT; confirming sends one, and the notice appears without a reload.
- Failed turn-on (PUT 503, GET old value): the dialog stays with the error, state stays "off", no notice; Cancel returns
  focus to the button.
- Failed turn-off (same stub): state stays "on", notice stays, error shown. Turn off then succeeds and the notice goes.
- Keyboard: the button is reachable by Tab; Enter opens the dialog with focus on Cancel; Esc closes it, focus is back on
  the button and no PUT was sent; Space opens it again; Esc while saving leaves it open; after confirming, focus is on
  "Turn off maintenance". Turning off by Enter keeps focus on the button while saving (`aria-disabled`) and after; a
  second Enter while saving sends no second PUT.
- Not run in the browser: the unconfirmed state and "Check again" (covered only by `runSave` and view tests), an org
  switch, and the Identity `AuthGate` path (code and unit tests only).

### Deviations from the plan
- Notice: the link stays beside the text and the text wraps, instead of the whole bar wrapping. The first screenshots
  at 360 px showed the text against the header and a bar about 100 px high with the link on its own row.
- View: the unconfirmed state has the heading "State unknown" above the plan's message. "Check again" shows "Checking…".
- Screenshots: the map page is the check-in map after "Choose a seat", with a stubbed room. The 360 px one also shows
  the existing music and zoom controls over the small map.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `apiFetch` re-sends once after a 401/403 with the current token, so a write could reach a newly switched org (plan,
  *Accepted limits*; belongs in `fetch.ts`).

### Scope self-check
- Could the diff be smaller? No. Every file is in the plan's table.
- Diff size: +852 / -9 lines including tests (excluding this log and the images). Above the plan's estimate of about 550.
