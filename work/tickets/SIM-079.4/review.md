# Review — SIM-079.4

## Attempt 1 — 2026-12-01
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0.
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1169 files, no violations".
- `pnpm test`: exit 0. "Test Files 454 passed | 1 skipped (455)", "Tests 4497 passed | 7 skipped (4504)". This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db`: not run. It is CI-only, and the ticket has no DB or server change.

Browser check (reviewer, Playwright Chromium 1280x800). I copied the branch tree to the scratchpad and hard-linked
node_modules. I ran `next dev` with `NEXT_PUBLIC_SIMAP_DEV_TOKEN=1` and mocked every `/api/**` request with `page.route`
(`/api/me` → admin). All other off-origin requests were aborted. Two temporary pages, which exist only in the scratch
copy and were never in the repo, threw errors: `(app)/boom` throws in a server component, and `(app)/boomc` throws in a
client component until a window flag is set.
- B1 `/rooms` with `/api/rooms` → 503 `unavailable`: there is 1 "Report this problem" button. Header and nav are
  present. Clicking it opens the dialog with "Include technical details" ticked, and "What will be sent" ends with
  `Error code: unavailable`.
- B2 `/rooms/r1?tab=map` with `/layout` → 500 `internal`: there is 1 button in the map error. The preview shows
  `Error code: internal`, page `/rooms/r1`.
- B3 `/boom` (server throw): the route error view renders inside the shell, with header and nav still mounted. The
  preview shows `Error code: 2028469786`, which is the Next digest. The visible text does not contain the thrown
  message.
- B4 `/boomc` (client throw): the preview shows `Error code: render_error`, and the visible text does not contain the
  thrown message. After Esc, I set the flag and clicked "Try again". The page re-rendered (`#recovered` appeared) and
  the header stayed.
- Console: the expected 503/500 resource errors for B1/B2, the aborted off-origin request, and the dev-mode log of the
  deliberately thrown errors. There were no other errors and no page errors.

### Acceptance criteria
- [x] 1. The map load error, the rooms load error and the route error view show "Report this problem". Evidence:
  `RoomMapSection.test.tsx › error state: Report this problem next to Retry; ready/loading: absent`,
  `RoomsView.test.tsx › error state: …; loading/ready: absent`, `RouteErrorView.test.tsx › shows title, message, Retry
  and Report this problem…`, and B1-B4.
- [x] 2. The button opens the report dialog with the error code in the technical details, which are sent only when the
  box is ticked. Evidence: `ReportProblemButton.test.tsx › click calls openReport with { errorCode }`,
  `route-error.test.ts` (3 cases), and B1-B4 (the code is in the preview). The "only when ticked" part is existing
  coverage: `contract.test.ts › tech off: body has only account_id and description…`,
  `report-state.test.ts › includeTech false → body has only account_id and description`,
  `ReportDialog.test.tsx › unticked: no preview values rendered`, and
  `tech-details.test.ts › error code kept only when it matches the code pattern`. The plan names
  `contract.test.ts › omits context when unticked`, which does not exist under that name; the tests listed here cover
  the criterion.
- [x] 3. The route error view offers Retry and keeps the shell, and nothing appears outside the signed-in shell.
  Evidence: `RouteErrorView.test.tsx › Retry onClick is reset`, and B3/B4 (shell kept, Retry recovers).
  `ReportProblemButton` is used only in `RoomMapSection.tsx:92`, `RoomsView.tsx:64` and `RouteErrorView.tsx:25`, with
  nothing under `src/ui/auth/**`. `src/app/(app)/error.tsx` sits under `AuthGate > AppShell` in `(app)/layout.tsx`.

Ming verification after merge (carry into the PR):
- In production simap, an induced load failure shows the button, and a received report carries `error_code` in its
  context. This needs the real org-admin-api, as in SIM-079.1.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `error.tsx` imports only `@/ui`; ui imports lib and ui; `check:layers` is clean.
- R3: no env reads or logging.
- R4: every changed file is in the plan's file list. `ReportProblemButtonView` replaces the plan's optional `onReport`
  prop, and the plan's Approach allowed that test seam.
- R5: checks are green and the new logic has tests.
- R2, R6, R7: not applicable (no migration, no route handler).
- D36: the copy lives in `src/ui/copy/report.ts`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `RouteErrorView.test.tsx:13`: `not.toContain("secret boom")` proves nothing, because the view never receives the
  error. The prop type already makes it impossible, and B3/B4 confirm it in the browser.
- The plan sketched a `size?` prop on `ReportProblemButton`. It was not added and nothing needs it.
- In `next dev`, the thrown message appears in the dev RSC payload and console (Next dev behaviour). It is not in the
  rendered view, and production builds strip it.

### Follow-ups (out of scope)
- Errors thrown in `(app)/layout.tsx` itself still fall to Next's default screen. This would need a `global-error.tsx`,
  as the plan's assumptions note.
- The button could be added to other inline load errors if wanted (ticket Out of scope).
