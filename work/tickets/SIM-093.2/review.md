## Attempt 1 — 2026-12-03
Verdict: PASS

Scope: slice 1 only (bell, count, panel, links, mark read, polling). Live SSE updates are SIM-093.5 (Ming, 2026-12-03).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0, "check-layers: 1310 files, no violations"
- `pnpm test` — exit 0, "Test Files 508 passed | 1 skipped (509)", "Tests 5010 passed | 7 skipped (5017)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only, needs Postgres); the diff touches no server, route or SQL file.
- Browser check (Playwright, Chromium, plan AC3): `pnpm dev --port 3100` with no dev-token file and no DB; every
  `/api/**` request fulfilled by Playwright `page.route` mocks (`/api/me` → signed-in User / Manager; the four
  notification routes backed by an in-memory list of 25–30 rows with Vietnamese seat/room codes). No secrets or `.env*`
  values read. Results at 1280×800 and 390×844 are below. Scripts and screenshots were kept in the reviewer scratchpad
  only.

### Acceptance criteria
- [x] 1a The bell shows the member's unread count — evidence: `NotificationBellView.test.tsx` › "count pill is
  aria-hidden; the button name carries the count…", › "no pill at 0; 9+ above 9…"; `AppShellView.test.tsx` › "bell
  slot renders after the theme toggle and before the refresh button for every tier; not rendered signed out" (all
  pass). Browser: label "Notifications, 3 unread" with pill at both widths (User), "Notifications, 25 unread" → after
  open "…, 5 unread" (Manager).
- [x] 1b Updates without a reload (polling; SSE is SIM-093.5) — evidence: `notifications-state.test.ts` ›
  "pollDelayMs: 60 s visible, null hidden"; browser with `page.clock`: server count changed 0 → 1, label still
  "Notifications" at +30 s, "Notifications, 1 unread" with pill "1" at +61 s, no reload (3 `unread-count` calls).
- [x] 2a List with links, newest first, paginated — evidence: `notifications-state.test.ts` › href per kind
  (6 cases, incl. diacritics/`&`/`#` encoding), › text per kind/reason/fallback, › "dedupe by id and keep
  newest-first…", › "mergeFirstPage keeps older loaded rows…"; `notifications-api.test.ts` (5 cases). Browser: rows
  newest first; "Load more" sent `GET /api/me/notifications?before=20`, 25 rows shown, button gone at the end; Enter on
  the first row went to `/checkin?room=Ph%C3%B2ng+%C3%81&seat=Gh%E1%BA%BF-0` and closed the panel.
- [x] 2b Opening marks the shown items read — evidence: › "unreadToMark…", › "markReadLocal… markUnreadLocal…".
  Browser: opening with 3 unread sent exactly 3 `POST /api/me/notifications/<id>/read` and no `read-all`; bell dropped
  to "Notifications"; the 3 rows kept the "New" chip while open. With 25 unread: 20 per-id POSTs, bell shows 5.
- [x] 2c "Mark all read" works — evidence: › "markAllLocal…". Browser (25 unread): Tab → "Mark all read", Enter → 1
  `read-all` call, bell "Notifications", panel stays open.
- [x] 3 Works at 390 px and by keyboard — evidence: › "trigger aria-expanded/aria-controls; the panel is a labelled
  region, not a dialog". Browser at 1280 and 390: no header control outside the viewport; panel box inside the viewport
  (390: x 8, w 374, y 64, h 716, ends above the bottom bar; 1280: right-aligned 384 px), `overflow-y: auto` with
  inner scroll; `elementFromPoint` at three panel points hits the panel (stacks above HelpFab / bottom bar). Keyboard:
  Enter on the bell → focus on the `h2` "Notifications"; Tab walks the rows (and "Mark all read" when enabled); Esc
  closes and focus returns to the bell; Tab past the last row closes; outside click closes; Enter on a row navigates
  and closes. One focus gap after "Mark all read", see Issue 1 (should-fix, not an AC failure).

Ming verification after merge: none for slice 1 (plan).

### Issues
#### Issue 1 — 🟡 should-fix — keyboard focus
- **Where**: `src/ui/notifications/NotificationBellView.tsx:166` (`disabled={unread === 0}`) with
  `src/ui/notifications/NotificationsProvider.tsx:234` (`markAll` sets `unread` to 0 at once).
- **Expected**: plan Approach step 7: "After 'Mark all read', focus stays on the button" (or at least inside the panel).
- **Actual**: Playwright at both widths: after Enter on "Mark all read", the button becomes disabled and
  `document.activeElement` is `BODY`; the panel stays open. Tab still continues into the rows (Chrome keeps the
  navigation start point), and Esc still works, but a screen reader loses its place.
- **Fix instruction**: after `onMarkAll`, move focus to the panel heading (`heading.current?.focus()` in
  `NotificationBell`), or keep the button focusable with `aria-disabled` instead of `disabled`. Can be done in this
  ticket's next touch or SIM-093.5; not blocking.

### Rules (CLAUDE.md)
No violations found. R1: new files are in `src/ui/**` and import only `@/lib/**` and `src/ui/**` (`check:layers`
green). R2/R3/R6/R7: no migration, env, server or route change. R4: every changed file is in the plan's file list; the
impl-log deviations (`--spacing(32)` for `8rem`, failed ids kept in `attempted` to avoid a retry loop, provider reads
`usePathname()` itself, `markUnreadLocal` name) are small and justified. R5: checks green, new logic has tests. D36:
copy in `src/ui/copy/notifications.ts`. Scope: no High path touched.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `src/ui/notifications/notifications-state.ts:60` builds the English joiner `", because "` outside the copy file
  (D36 spirit); a `notificationsCopy.reasonSuffix(r)` would keep all English in copy.
- `NotificationsProvider.tsx:159`: a poll tick while the panel is open refetches page 1 and `mergeFirstPage` takes the
  server's `readAt`; if a per-id mark POST is still in flight, that row can flip back to unread styling until the next
  refetch (ids stay in `attempted`, so it is not re-marked). Cosmetic and rare (60 s tick vs. sub-second POSTs).
- The heading shows a visible focus box when focused by script on open (global focus style); fine, but could use
  `focus-visible` only if design prefers.

### Follow-ups (out of scope)
- Live updates over the member SSE stream: SIM-093.5 (held on M-134).
- Header at 390 px for a multi-org account (switch-org button shown) not exercised here (dev-token mode hides org
  switch); plan A4 / ux OQ1 leaves the trade-off to Ming.
- Ticket test plan "approve a request as Manager, see the requester's bell update" was checked with mocks only (no
  DB/Identity in this environment); a real two-profile run belongs with SIM-093.5.
