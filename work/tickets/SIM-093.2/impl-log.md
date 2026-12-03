## Attempt 1 — 2026-12-03

Slice 1 only (bell, count, panel, links, mark read, polling). Live SSE updates are SIM-093.5.

### Files touched
| File | Required because |
|---|---|
| `src/lib/icons.ts` | Add `notifications` icon name. |
| `src/ui/copy/notifications.ts` (new) | D36 copy; exhaustive `kinds` / `reasons` records. |
| `src/ui/notifications/notifications-api.ts` (new) | Client for the four existing routes, result-returning. |
| `src/ui/notifications/notifications-state.ts` (new) | Pure helpers (links, text, merge, marks, times, poll delay, chunks). |
| `src/ui/notifications/NotificationsProvider.tsx` (new) | Count, list, open state, polling, mark-on-open, mark all, load more. |
| `src/ui/notifications/NotificationBellView.tsx` (new) | Presentational trigger and panel. |
| `src/ui/notifications/NotificationBell.tsx` (new) | Esc, outside click, focus-out, pathname close, focus to heading. |
| `src/ui/AppShellView.tsx` | `bell` slot before the refresh button; header z-lift while the panel is open. |
| `src/ui/AppShell.tsx` | Provider and bell wiring. |
| `src/ui/notifications/*.test.ts(x)` (3 new), `src/ui/AppShellView.test.tsx` | Tests from the plan. |

### Tests added / changed
- `notifications-state.test.ts`: href per kind (encoding, missing room/seat, device entity, unknown), text (all kinds, reasons, fallback, unknown), merge/append order and dedupe, unreadToMark, markReadLocal/markUnreadLocal, markAllLocal, relativeTime, absoluteTime (UTC+7), pollDelayMs, chunks.
- `notifications-api.test.ts`: unreadCount, list (encoded `before`, malformed dropped, unknown kind kept), markRead (encoded id, 404 `not_found`), markAll, access/network errors.
- `NotificationBellView.test.tsx`: pill and label, 9+, aria-expanded/controls and region, links and New chip, time element, Mark all disabled / Load more, empty/loading/error states.
- `AppShellView.test.tsx` › bell slot order for every tier, absent signed out, header z-lift class.

### Checks (actual output summary)
- typecheck: exit 0 (`next typegen && tsc --noEmit`)
- format:check: exit 0, "All matched files use the correct format."
- check:layers: "check-layers: 1310 files, no violations"
- test: Test Files 508 passed | 1 skipped; Tests 5010 passed | 7 skipped
- build: exit 0
- Not run: Playwright check at 390 px / 1280 px (plan assigns it to review); `pnpm dev` manual run.

### Out-of-plan files
None.

### Deviations from the plan (small)
- The panel max height uses `(--spacing(32))` instead of `8rem`: `scripts/check-tokens` rejects the `rem` arbitrary value (same computed value, 8rem = spacing 32).
- Mark-on-open failure: failed ids stay in `attempted` until the panel closes (the plan removed them at once). Removing them would re-trigger the mark effect on the rollback and loop on a persistent failure. Reopening retries them.
- `NotificationsProvider` reads `usePathname()` itself (the plan said "passed in from AppShell"; the provider wraps `ShellWithBadge`, where the pathname is read). `NotificationBell` still takes `pathname` for closing.
- Rollback helper is named `markUnreadLocal`.

### Follow-ups (noticed, not done)
- Header at 390 px for a multi-org account: org name truncates further with the bell added (plan A4, ux OQ1): Ming's call.
- A manual browser pass (dev server, `seed:dev`, Playwright) is still to be done at review.

### Scope self-check
- Could the diff be smaller? No: every file is in the plan; the three test files and the provider are the bulk.
- Diff size: see `git show --stat` of the commit.
