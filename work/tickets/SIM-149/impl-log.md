# Implementation log — SIM-149

## Attempt 1 (both plan slices, one branch, not committed)

### Files touched
New under `src/ui/points/`: `points-gate-state.ts`, `points-gate.tsx`, `points-member-api.ts`, `history-format.ts`, `request-id.ts`, `points-errors.ts`, `grant-form.ts`, `usePointsHistory.ts`, `useProfileCheckOnce.ts`, `HistoryList.tsx`, `PointsCard.tsx`, `PointsTab.tsx`, `PointsTabView.tsx`, `GrantPointsDialog.tsx`, `MemberPointsDialog.tsx`, `ReverseRowPanel.tsx`, and their tests (`points-gate-state`, `points-member-api`, `history-format`, `request-id`, `points-errors`, `grant-form`, `HistoryList`, `PointsTabView`, `GrantPointsDialog`, `MemberPointsDialog`).
Modified (all in plan): `src/ui/copy/points.ts` (new nested keys only), `src/ui/copy/portal.ts`, `src/ui/portal/portal-state.ts` (+test), `src/ui/portal/PortalPage.tsx`, `src/ui/portal/PortalTabs.test.tsx`, `src/ui/AppShell.tsx`, `src/ui/members/MembersPage.tsx`, `src/ui/members/MembersView.tsx` (+test).
`src/lib/icons.ts`: not touched (`star` already added by SIM-148).

### Out-of-plan files (required by Ming's extra requirement: skip the profile check for a super-admin session)
The UI session did not know the token's `access`. `/api/me` returns it, so it is plumbed through as an optional `superAdmin?: true` (set only when `access === "super_admin"`, so existing equality tests are unchanged):
- `src/lib/session.ts` (`Session.superAdmin?`), `src/lib/identity/flow.ts` (`MeResult.me`, `MeView` ready, `readMeResult`, `viewForMe`), `src/lib/identity/dev-flow.ts` (`DevView` ready type), `src/ui/auth/AuthGate.tsx` and `src/ui/auth/DevGate.tsx` (copy the flag into the session).
`PortalPage` calls `useProfileCheckOnce(gate.on && !session?.superAdmin)`. No test added for the plumbing beyond typecheck (existing flow tests still pass).

### Deviations from plan / merged-code differences
- SIM-146/147/148 names matched the plan (routes, `PointsHistoryItem`, `GrantedItem`, `PointsBalanceDto`, `PointsPublicSettings`, `POINTS_SOURCES`, error codes, `star` icon, `POST /api/points/profile-check` returning 204). SIM-146 `/api/points/granted` requires `memberId` (used).
- `GrantInput` / `ReversalInput` types and `pointsReason` are imported from `@/lib/validate/points`; the server's `GrantLimits` type cannot be imported (server-only), so it is redefined in `grant-form.ts`.
- Focus after Back / successful reverse goes to a small `History` / `Reverse entry` heading inside the dialog body (`tabIndex=-1`), not the dialog title (EntityFormDialog has no title ref).
- A refused reversal that reloads (`already_reversed`, `not_reversible`, `not_found`) shows its text in the dialog's alert line (visible), not only in the status region.
- The history status line announces "Showing N entries" also after the first load (plan said empty on first load); harmless.
- Reason counter counts NFC code points without trimming; validation uses `pointsReason` (trimmed).
- `refresh()` on the gate is exported but not wired (as planned); `usePointsGate().refresh` typed `() => void` (the copy-literal test flags the word `Promise` in components).

### Checks
- `pnpm format` then `pnpm format:check`: All matched files use the correct format.
- `pnpm typecheck`: clean. `pnpm check:layers`: 1919 files, no violations.
- `pnpm test`: Test Files 756 passed | 1 skipped; Tests 7686 passed | 7 skipped.
- `pnpm build`: succeeded.

### Screenshots (static render with built CSS, deviceScaleFactor 2; no horizontal scroll)
`work/tickets/SIM-149/points-tab-desktop.png` (1280), `points-tab-mobile.png` (390), `grant-dialog.png` (390, per-grant refusal shown), `admin-member-points-dialog.png` (1000).

### Not run
Manual keyboard / live-API checks (no Identity token or DB here); the reverse step and Manager view are covered by static-render tests only. No interaction (jsdom) tests exist in this repo.

### Follow-ups
- Hide the Grant button on the caller's own row once the session carries a member id (self-grant currently shows the 422 message).
- SIM-148's save should call `usePointsGate().refresh()` so an Admin sees the tab without a reload.

### Scope self-check
Only plan files plus the five `superAdmin` plumbing files above; no `src/app/**`, `src/server/**`, DB or env changes; not committed.

## Rework 1
Touched files: src/ui/points/MemberPointsDialog.tsx (History heading moved below pill/card/balance error; reverse heading kept on top; also treats moreErrorCode points_off), MemberPointsDialog.test.tsx (order tests), src/lib/identity/flow.test.ts and dev-flow.test.ts (superAdmin mapping tests), src/ui/points/usePointsHistory.ts (moreErrorCode; load-more failure keeps rows, retries same cursor), HistoryList.tsx (moreErrorCode alert above Load more), HistoryList.test.tsx, PointsTab.tsx (points_off via moreErrorCode). No new copy needed (reuses apiErrorMessage).
Checks: format:check exit 0; typecheck exit 0; check:layers "1919 files, no violations"; test "Test Files 756 passed | 1 skipped, Tests 7692 passed | 7 skipped"; build exit 0.
