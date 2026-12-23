# Review — SIM-271.1

## Attempt 1 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck` — exit 0; `pnpm check:layers` — 2731 files, no violations
- `pnpm test` — 1071 files passed, 1 skipped; 11571 tests passed, 7 skipped (same as impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` (local throwaway Postgres, on the final code) — 104 files, 1810 tests passed
- Own browser run (`next dev`, dev gate, Playwright at 1280x800, all `/api/*` stubbed) — results below

### Acceptance criteria
- [x] An Admin sees the state, turns it on after a confirmation, or off; Managers and Users do not see the entry —
  evidence: browser run: opening the dialog and Esc send 0 PUTs, confirming sends 1, "Turn off" sends 1 directly.
  As Manager and User: no nav link, the no-access text, no GET. `nav.test.ts`, `MaintenanceSettingsPage.test.tsx`.
- [x] A failed save shows an error and leaves the shown state as stored — evidence: browser run: PUT 503 with GET old value
  keeps "off" (error in the dialog) and "on" (error on the page, notice stays). PUT lost with GET failing shows "State
  unknown"; "Check again" stays unknown while GET fails, then shows the stored value. PUT lost but stored ends as saved.
  `maintenance-state.test.ts`.
- [x] Notice with a link while on; at once for the acting Admin, next load or "Refresh permissions" for others —
  evidence: browser run: the notice comes and goes without a reload, and is there after a reload with the switch on.
  "Refresh permissions" by code read only: both gates re-run `/api/me` and rebuild the session with the flag
  (`AuthGate.tsx:451-461`, `:277`; `DevGate.tsx:147`). `me/route.test.ts`, `flow.test.ts`, `AppShellView.test.tsx`.
- [x] Mobile, keyboard, light and dark — evidence: all 10 screenshots viewed (360 px and desktop, both themes): no
  overflow, text readable. Browser run: Enter opens the dialog with focus on Cancel, Esc returns focus to the button, two
  Enters on "Turn off" send one PUT, and focus stays on the button after each change.

### Code trace
- **Save / re-read**: only `unavailable` and `internal` lead to one GET; auth refusals and 400 come before the write, so
  they are definite. The `busy` ref blocks a second save, and nothing is shown before the server answers.
- **Org guard**: `withMaintenance` compares the org the page was mounted with to the current session's org, inside the
  state updater. A switch passes through `checking` and remounts the page, so a late save cannot mark the new org.
  Covered by unit tests and code read; an org switch was not run in a browser.
- **Gates**: both map the flag in the only place where they build a ready session, and both setters return the same state
  when nothing changes. The Identity `AuthGate` was checked by code read only.
- **Access**: `/api/me` adds the key only from `ctx.maintenance`, and the wrapper refuses non-Admins before that
  (`with-auth.ts:101`). The switch API stays `tier: "admin"`.

### Issues
None.

### Scope
Every source file is in the plan's table; no High path is touched. The two deviations in impl-log are sound. Not in the
plan or impl-log: `work/backlog.md` and `work/tickets/SIM-271/ticket.md` (state updates only, run bookkeeping).

### Rules (CLAUDE.md)
No R1-R7 violations found. Workflow note for the orchestrator: the board "changes only on `main`", and this branch carries
board edits.

### Blockers from review agents
None.

### Nits (do not block)
- `MaintenanceSettingsPage.tsx`: "Maintenance was turned on." stays until the next action. If another Admin turns it off
  and this Admin uses "Refresh permissions", the card says "off" above that old message. Show `done` only when it matches
  `enabled`.
- After a failed turn-on, focus falls to the page body inside the open dialog, because `EntityFormDialog` disables the
  focused submit button. This is shared behaviour; Esc still works.
- `MaintenanceNotice.tsx`: on desktop the notice text starts about 8 px left of the page content and header badge.

### Ming verification after merge
- After the release with both slices: in a test org, turn maintenance on as an Admin, check that a User account gets the
  maintenance screen, then turn it off.

### Follow-ups (out of scope)
- `apiFetch` re-sends once after a 401/403 with the current token, so a write could reach a newly switched org (already in
  impl-log; belongs in `src/lib/api/fetch.ts`).
- `EntityFormDialog`: keep focus in the dialog after a failed submit.
