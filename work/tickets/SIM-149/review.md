## Attempt 2 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer, in /home/user/simap-wt149, HEAD b5f00d4b)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0, "Types generated successfully", tsc clean.
- `pnpm check:layers` — exit 0, "check-layers: 1919 files, no violations".
- `pnpm test` — exit 0; "Test Files 756 passed | 1 skipped (757)", "Tests 7692 passed | 7 skipped (7699)" (matches impl-log Rework 1; +6 tests over attempt 1).
- `pnpm build` — exit 0, route table printed, no errors.

### Attempt-1 findings and resolution
- Issue 1 (🔴 dialog order, AC4/AC5) — FIXED. `src/ui/points/MemberPointsDialog.tsx:82-103`: Deactivated pill (84) → `PointsCard` (87) → balance error alert (88-90) → `<h3 ref={headingRef}>` "History" (92-98) → Manager lead (100-101) → `HistoryList` (103). Reverse step keeps its own "Reverse entry" `<h3>` with the same ref at the top (63-70), so focus after Back/reverse still lands on a heading. Tests `MemberPointsDialog.test.tsx:88` ("<dl" before "History" heading before rows) and `:94` ("Reverse entry" before the summary).
- Issue 2 (🔴 R5, superAdmin mapping untested) — FIXED. `src/lib/identity/flow.test.ts:333-362`: `readMeResult` with `access: "super_admin"` → `superAdmin: true`; `"member"` and absent → no key; `viewForMe` carries the flag and omits it otherwise. `src/lib/identity/dev-flow.test.ts:112-120`: `devViewForMe` keeps the flag.
- Issue 3 (🟡 load-more failure loses rows) — FIXED. `src/ui/points/usePointsHistory.ts:60,71`: load-more failure keeps `status`/items/`nextCursor` and sets `moreErrorCode`, cleared at the next `loadMore` start and by `reload` (resets to `LOADING`); Load more retries the same cursor. `HistoryList.tsx:63-71` renders `role="alert"` above the enabled Load more button. `points_off` still handled: `PointsTab.tsx:20-23` and `MemberPointsDialog.tsx:178` include `moreErrorCode` (a `not_found` on load-more in the dialog now also triggers `onGone`, consistent with the first-page behaviour). Test `HistoryList.test.tsx:98`.

### Acceptance criteria
- AC1-AC3: unchanged since attempt 1 (met, evidence in attempt-1 notes; rework did not touch these paths).
- [x] AC2 paging — now also keeps rows on a failed Load more (Issue 3).
- [x] AC4 — Admin dialog order fixed (Issue 1); behaviour evidence from attempt 1 unchanged.
- [x] AC5 — heading structure fixed (Issue 1); other a11y evidence from attempt 1 unchanged.

### Scope / regressions
- Rework diff `e8094e55..HEAD` touches only the files named in impl-log "Rework 1" plus `ticket.md` state; no new out-of-plan files, no High path. No new copy (reuses `apiErrorMessage`, D36 OK). R1/R6/R7/D127: no change in behaviour relevant to these rules.

### Rules (CLAUDE.md)
- R1 clean (`check:layers`); R4 within plan (+ attempt-1 justified superAdmin plumbing); R5 satisfied (checks green, new logic tested).

### Nits (do not block, carried from attempt 1)
- `GrantPointsDialog.tsx:41-52`: `dismissible` not tied to `submitting`.
- `MemberPointsDialog.tsx` reverse reason only checked for empty; `pointsReason` would catch >200 / multi-line early.
- `PortalPage.tsx:38`: profile-check skip uses `session.superAdmin` alone (see follow-up).

### Follow-ups (out of scope)
- Skip the portal-open profile check only for a super-admin with no linked member row.
- Hide Grant on the caller's own row once the session carries a member id.
- SIM-148's settings save should call `usePointsGate().refresh()`.

---

## Attempt 1 — 2026-12-09 (summary)
Verdict: REWORK. Checks were green. Issues: 🔴 1 `MemberPointsDialog` rendered the "History" heading above the pill/balance card/balance error (AC4/AC5); 🔴 2 new `superAdmin` mapping in `src/lib/identity/flow.ts` (`viewForMe`, `readMeResult`) had no tests (R5); 🟡 3 a failed Load more set `status: "error"`, hiding loaded rows and restarting from page 1. All three resolved in Rework 1 (see Attempt 2).
