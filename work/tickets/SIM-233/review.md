## Attempt 1 — 2026-12-17
Verdict: PASS

Diff base: `claude/sim-232-bulk-grant-api-179748972317937...HEAD` (stacked on SIM-232). Commit `5f83c418`.

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format.", exit 0.
- `pnpm typecheck` — route types generated, tsc no errors, exit 0.
- `pnpm check:layers` — "check-layers: 2509 files, no violations", exit 0.
- `pnpm test` — "Test Files 992 passed | 1 skipped (993)", "Tests 10439 passed | 7 skipped (10446)", exit 0. Matches impl-log.
- `pnpm build` — not run here (symlinked node_modules in this worktree); the orchestrator runs it from the main checkout. Must be green before the PR.

### Acceptance criteria
- [x] Only an Admin with points on sees checkboxes, the selection bar and Select all; Managers and Users see none — evidence: `MembersPage.tsx:45` `bulkAllowed = !!session && atLeastTier(session.tier, "admin") && gateOn` (session tier, not `members.tier`, D127); `useBulkGrant.ts:73-75` returns `control: null` when not enabled, loading or `not_allowed`; `MembersView.tsx:101,137,250` render the bar/columns only from `bulk`; tests `MembersView bulk grant (PTS-15) › shows no checkbox, bar or Select all without the bulk prop` and `› Admin view: header and row checkboxes, bar outside the table` pass.
- [x] Pending invitations and deactivated members have no checkbox; the granting Admin's own row can't be ticked — evidence: `member-selection.ts:11-12` (`canGrantTo` and not self), `toggleOne` no-op for non-selectable; tests `isSelectable › allows active members and refuses the rest and the self row`, `toggleOne › ignores self and non-selectable rows`, `MembersView › the self row has a disabled checkbox with the reason` (disabled + `aria-describedby="self-me"`); `PendingInvitations.tsx` untouched.
- [x] The dialog validates amount and reason, shows recipient count and total before confirming, and a double click sends one request id — evidence: `BulkGrantDialog.tsx` submit uses `validateGrantForm` with loaded limits; tests `bulk-grant-form.test.ts › validation reuses validateGrantForm`, `› bulkConfirm` (plural, all mode, unsafe total), `› createBulkSubmitter › a second submit while in flight sends nothing` and `› keeps the id after a network error and a 503, rotates after 200 and 422`; `BulkGrantDialog.test.tsx › shows title, cap line, confirm line linked to submit` ("Give 5 cookies to 42 members, 210 cookies in total.", `aria-describedby="conf"`), `› submit is disabled while limits or the count load and when the count is 0`.
- [x] After submit the dialog shows the granted count and each skipped member with a readable reason; a 422 `grant_limit` shows the cap error and grants nothing — evidence: `bulk-grant-form.test.ts › bulkResultView` (names, every code, fallback, cap 50 + more); `BulkGrantDialog.test.tsx › lists granted and skipped with no Cancel button`; `points-errors.test.ts` `bulkGrantErrorAction` cases (per_grant cap 500 → "A single grant can be at most 500 cookies."); `BulkGrantDialog.tsx` keeps the form with the inline error on refusal; "nothing written" is the SIM-232 server guarantee.
- [x] Keyboard-operable, screen-reader labelled, targets >= 44 px, works at 390 px; copy in `src/ui/copy/points.ts` — evidence: native `<input type="checkbox">` inside `label.min-h-control.min-w-11` with `aria-label="Select {name}"`, sr-only header label, bar `role="region"` + `aria-live` count, outside the scrolling Card with `flex-wrap` (test `› Admin view…` asserts order and classes); result `role="status"`; all strings in `pointsCopy.bulk` (`copy/points.ts:175-212`), `copy.test.ts` banned-word check green. Structural evidence only: no browser was available to the implementer or reviewer for the 390 px / keyboard-only run, so this is carried to Ming's post-merge checks below.

Ming verification after merge (carry into the PR):
- On a real phone (390 px) and with VoiceOver or NVDA: tick members, use Select all, grant, read the result; check the self row is announced as not selectable.
- As a Manager and a User on the hosted app: no checkboxes, no bar, no Select all.
- One real Select-all gift in a test org: the result count matches the members who got the notification.

### Scope
All 16 product/test files changed are in the plan's file list; `Out-of-plan files: None` is accurate. No High path touched. Deviation noted in impl-log (`createBulkSubmitter.submit` takes a `(requestId) => body` builder) keeps the planned behaviour and is tested.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: ui imports only `@/lib/*` and ui modules (`check:layers` clean). D127/R6: UI gate reads `session.tier`; server stays the authority. D36: no literal UI strings in the new components. R5: new logic has unit tests.

### Blockers from review agents
None

### Nits (do not block)
- `src/ui/points/bulk-grant-form.ts` `bulkResultView`: `reasons[s.code]` on a plain object; an unexpected code such as `"constructor"` would hit `Object.prototype` instead of `reasonFallback`. `Object.hasOwn(reasons, s.code)` would make the fallback exact. The server never sends such codes.
- `BulkGrantDialog.tsx` result view computes the amount from `p.amount` again instead of the validated `done.amount`; same value today.
- `MembersView.tsx` `CHECK_LABEL` gives the disabled self-row label `cursor-pointer`.
- `useBulkGrant.ts` reconcile effect depends only on `members.status` (intentional, commented); it relies on `useMembers.reload` going through `loading`, which it does (`useMembers.ts:44`).

### Follow-ups (out of scope)
- Manual 390 px and keyboard-only pass in a browser (covered by Ming's post-merge list).
