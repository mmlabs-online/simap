## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted (2167 files).
- `pnpm typecheck && pnpm check:layers` — exit 0; `check-layers: 2061 files, no violations`.
- `pnpm test` — exit 0; Test Files 805 passed | 1 skipped (806); Tests 8197 passed | 7 skipped (8204). Matches impl-log.
- `pnpm build` — exit 0; compiled successfully, route `ƒ /configurations/announcements` present.
- `pnpm test:db` — CI only; this ticket touches no server or DB code.

### Acceptance criteria
- [x] Only Admins see the sub-entry and page; others get the existing forbidden handling — evidence: `src/lib/nav.ts:73-79` child with `minTier: "admin"`; `nav.test.ts` admin-only lists and `configurationItemsFor("manager"/"user")` → `[]`; `AnnouncementsPage.tsx:46-66` gates before any hook mounts; `AnnouncementsPage.test.tsx` › "manager and user see the no-access message and never call the API", › "admin starts in the loading state"; `AnnouncementsView.test.tsx` › "forbidden: no-access alert, no form".
- [x] The form enforces the NTF-02 limits and shows server 422 errors — evidence: `announcement-form.ts:30-49` runs the shared `validateAnnouncementPublish` per field; `announcement-form.test.ts` › title 80/81, version 20/21 and blank → null, body 2000/2001, control chars, NFD/emoji counting, all-fields-at-once; › "fieldForCode maps …"; `AnnouncementsPage.tsx:144-147` maps a 422 code to its field; `AnnouncementsView.test.tsx` › "field errors render with aria-invalid and aria-describedby; counters …". No `maxLength` (UTF-16) used.
- [x] Publish asks for confirmation and sends one request id — evidence: `AnnouncementsPage.tsx:116-123` (Publish only opens the dialog), `:125-156` (`busy` ref guard, `idsRef.current.id`, `settleIds`); `announcement-form.test.ts` › "same id after a network error and after 500; new id after 201, 200, 409 and 422", › "an edit after an unknown outcome mints a new id …"; `announcements-api.test.ts` › "publish POSTs JSON with exactly requestId, title, versionLabel, body", › "a 2xx with an unreadable body is ok:false with the 2xx status" (outcome unknown → id kept); `AnnouncementDialogs.test.tsx` › spec confirm text with org name / fallback, › submitting disables confirm.
- [x] Current announcement with "Withdraw"; withdrawing updates the page; 409 `not_current` gives a clear message — evidence: `AnnouncementsPage.tsx:158-181` (200 → notice + reload + `announceChanged()`; 409/404 → alert notice + reload); `announcements-state.test.ts` › "currentOf uses the flag, not the position", › "withdrawErrorText …"; `AnnouncementsView.test.tsx` › "current card shows … Withdraw", › "not_current notice renders in role=alert"; `announcements-api.test.ts` › withdraw path, 409/404 codes.
- [x] History newest first, paginated, closed counts, no member names — evidence: server order kept (no client sort); `usePointsHistory` "Load more" with cursor; `announcements-api.test.ts` › history with `?cursor=<encoded>`; `AnnouncementsView.test.tsx` › "history rows: … closed count, no sub", › "Load more only when hasMore; a moreError shows with retry". Only the sender's display name (or "Super admin") is shown; no closer names exist in the data.
- [x] UI imports no server code — evidence: `pnpm check:layers` no violations; new ui files import only `@/lib/**` and relative ui modules; page imports `@/ui`.
- [x] Checks green (R5) — see above.

Ming verification after merge (from plan, optional, not reviewer-verified): as Admin publish and double-click Confirm → one history row; second tab follows the banner; stale-tab withdraw → "A newer announcement has replaced this one."; Manager on `/configurations/announcements` → no-access message; 320 px reflow.

### Scope
All 22 changed source/test files are in the plan's file table; impl-log *Out-of-plan files*: none, confirmed by `git diff --stat origin/main...HEAD`. The `ConfigurationsView.test.tsx` apostrophe escape is in a planned file and needed by the new description text. No High path touched. Plan's folder `src/ui/announcements/` differs from the ticket's technical note `src/ui/config/announcements/*`; the approved plan governs and it matches SIM-180's folder.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1 (check:layers clean), D36 (all copy in `copy/announcements.ts`, `copy/shell.ts`, `copy/configurations.ts`), R4 (in plan), R5 (new logic tested). R6/R7 are server-side (SIM-179.1); the UI does not treat 401/403 as domain refusals.

### Blockers from review agents
None.

### Nits (do not block)
- `AnnouncementsPage.tsx:81` `ids` from `useState` is never read (only `idsRef` is); `const [, setIds]` or drop the state.
- Plan step 6 mentions a body excerpt on the current card; `AnnouncementsView.tsx:123-135` shows title, chips and meta only (the plan's test list does not ask for it).
- History section renders only its heading while loading/error (`AnnouncementsView.tsx:291`); the status lives in the Current card. Acceptable, but a screen-reader user reaching "Past announcements" gets no busy/error cue there.
- The not-withdrawn line is a bare "—" (`AnnouncementsView.tsx:149-151`) with no label; "Not withdrawn" would read better.
- `AnnouncementsView.test.tsx` preview test: `not.toContain('<section aria-labelledby="§')` asserts nothing meaningful; the section count check carries the test.

### Follow-ups (out of scope)
- Spec SHL-05 wording ("sixth", "four sub-entries") vs the seventh child (impl-log).
- Default focus on Cancel in the publish confirm (needs a Cancel ref on `EntityFormDialog`).
- Move `usePointsHistory` / `formatAuditTime` to a shared ui place.
