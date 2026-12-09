## Attempt 1 — 2026-12-09
Verdict: REWORK

### Checks (run by reviewer, in /home/user/simap-wt149)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "Types generated successfully", tsc clean; "check-layers: 1919 files, no violations".
- `pnpm test` — exit 0; "Test Files 756 passed | 1 skipped (757)", "Tests 7686 passed | 7 skipped (7693)" (matches impl-log).
- `pnpm build` — exit 0; route table printed, no errors.

### Acceptance criteria
- [x] AC1 Tab and every points control hidden for every tier while off, fail closed — `points-gate-state.ts:5-9` (only `ok && enabled === true` is on; tested in `points-gate-state.test.ts`); `points-gate.tsx:36-37` (outside the provider: off); `portal-state.ts:16-37` + `portal-state.test.ts` "points tab" (off/unknown → 3 tabs, `?tab=points` off → seat, unknown → pending skeleton, `PortalPage.tsx:40-41`); `MembersPage.tsx:40` (`gate.on && canManage`), `MembersView.test.tsx` "points off: no Grant and no Points button"; `PointsTab.tsx:18-22` / dialogs mark the gate off on any `points_off`.
- [x] AC2 History formatting — dates only from `item.date` by string split, no `Date`/zone (`history-format.ts:10-16`, test "formats a UTC+7 date string without Date or Intl time zones"); `checkin_early` shows the date only (`HistoryList.test.tsx:49-56`); +/− with U+2212 (`history-format.ts:25-31`); source labels for every `POINTS_SOURCES` value (`copy/points.ts:96-105`, test "every source has a label"); reason (`HistoryList.tsx:92-94`); granter only for grant/mission/kudos (`history-format.ts:35-43`); server order kept, Load more with `before=<nextCursor>` (`usePointsHistory.ts`, `points-member-api.test.ts` "builds paths and query strings"); "(UTC+7)" in the tab header. Load-more failure handling: see Issue 3.
- [x] AC3 Manager+ grant with limit and self-grant messages and remaining budget — `GrantPointsDialog.tsx:140-181`; `grant_limit` per_grant/monthly texts and returned `remaining` replacing the summary (`points-errors.ts:15-37`, `GrantPointsDialog.tsx:177-180`, `points-errors.test.ts`); `self_grant` → "You cannot grant points to yourself." (`copy/api.ts:143`) while the summary line stays visible; summary texts and no-budget disable (`grant-form.ts:76-90`, `GrantPointsDialog.test.tsx`). Grant hidden for deactivated/left/removal-pending rows (`MembersView.tsx` + test).
- [ ] AC4 Admin balance/history/reverse with reason; Manager sees only own grants — behaviour correct: Admin calls only `/api/admin/points/members/<id>` + `/history`, Manager only `/api/points/granted?memberId=` (`MemberPointsDialog.tsx:156-166`); reverse panel with required reason (`ReverseRowPanel.tsx`, `MemberPointsDialog.tsx:201-237`); `canReverse` excludes purchase/reversal/reversed (`history-format.ts:46-49`); mode from `session.tier` (`MembersPage.tsx`, `atLeastTier(session.tier,"admin")`). FAILED on layout/semantics, see Issue 1.
- [ ] AC5 Keyboard, screen-reader labels, 390 px — labels, sr-only amount phrases, `role="alert"`/`role="status"`, named Grant/Points/Reverse buttons present and tested; 390 px screenshots show no overflow. FAILED for the Admin dialog heading structure, see Issue 1.

Other checks requested:
- D168 request id — `request-id.ts:4-17`: 2xx → new id, 4xx → new id, null status (network/`ApiAccessError`) and 5xx → same id; a malformed 2xx body returns `internal` with status 2xx → kept id (safe). Id generated once per dialog mount / per reverse-panel open, never changed during a request (`GrantPointsDialog.tsx:135-169`, `MemberPointsDialog.tsx:192-216`); success notice uses the returned `entry.amount` (`MembersPage.tsx` onDone). OK.
- Merged SIM-146/147 API — paths, query (`limit=20`, `before`, `memberId`), POST bodies `{memberId, amount, reason, requestId}` / `{ledgerId, reason, requestId}`, `grant_limit` body `{limit, cap, remaining}`, admin member shape `{member:{id,displayName,active}, ...balance}`, limits shape and profile-check `POST` with no body all match `src/app/api/points/**`, `src/app/api/admin/points/**`, `src/server/points/grants.ts:19-24`, `src/lib/points/history.ts`. OK.
- PTS-10 — no `createdAt` read anywhere in `src/ui/points/*` (only a comment, `HistoryList.tsx:30`); test asserts no time text. OK.
- D127 — no `MemberDto` role snapshot (`isAdmin`/`tier`) read; Admin/Manager mode and visibility come from `session.tier`; `canGrantTo` uses `status`/`leftOrgAt`/`removalPending` only. OK.
- Scope — every changed file is in the plan except the five `superAdmin` plumbing files, justified in impl-log "Out-of-plan files" (orchestrator/Ming requirement to skip the profile check for super-admin sessions). No High path touched. The change itself is minimal and correct (`/api/me` already returns `access`, `src/app/api/me/route.ts:28`), but untested: Issue 2.

### Issues
#### Issue 1 — 🔴 blocker — a11y / layout (AC4, AC5)
- **Where**: `src/ui/points/MemberPointsDialog.tsx:63-94` (screenshot `admin-member-points-dialog.png`)
- **Expected**: In the Admin history view the balance card comes first, then a "History" heading that labels the history list (as in the Points tab: card, then "History"). A screen-reader heading list should not put the balance under "History".
- **Actual**: The `<h3>` "History" (the focus target) is rendered first in the body, above the Deactivated pill, the `PointsCard` and the balance error, so the balance card visually and semantically sits under the "History" heading. This is a bug, not a deliberate order.
- **Fix instruction**: In the non-reverse branch render, in order: Deactivated pill (admin), `PointsCard` (admin), balance error alert (admin), then the `<h3 ref={headingRef} tabIndex={-1}>` "History", then the Manager lead and `<HistoryList>`. In the reverse step keep the `<h3>` "Reverse entry" at the top of the panel. Focus-after-Back / after-reverse still targets the same ref. Add a case to `MemberPointsDialog.test.tsx` asserting, in the admin view, that the index of the card's `<dl` is lower than the index of the "History" heading, and in the reverse view that "Reverse entry" heading precedes the summary.

#### Issue 2 — 🔴 blocker — R5 (new logic without tests)
- **Where**: `src/lib/identity/flow.ts:98` (`viewForMe`) and `src/lib/identity/flow.ts:163` (`readMeResult`)
- **Expected**: The new `superAdmin` mapping (it decides whether a server write, the profile check, runs on portal open) is covered by unit tests, like the other `readMeResult`/`viewForMe` fields in `src/lib/identity/flow.test.ts`.
- **Actual**: No test; impl-log says "No test added for the plumbing beyond typecheck".
- **Fix instruction**: In `src/lib/identity/flow.test.ts` add: `readMeResult` on a 200 Response whose body has `access: "super_admin"` → `me.superAdmin === true`; with `access: "member"` and with no `access` → `me` has no `superAdmin` key; `viewForMe({status:200, me:{..., superAdmin:true}})` → ready view with `superAdmin: true`, and without it → no key (`not.toHaveProperty("superAdmin")`). If `src/lib/identity/dev-flow.test.ts` exists, add one case that `devViewForMe` keeps the flag. No component test needed for `AuthGate`/`DevGate` (one-line copies).

#### Issue 3 — 🟡 should-fix — paging error loses shown rows (AC2 "paged")
- **Where**: `src/ui/points/usePointsHistory.ts:353-362`, rendered by `src/ui/points/HistoryList.tsx:86-116`
- **Expected**: A failed "Load more" keeps the rows already shown and lets the user retry the same page.
- **Actual**: On a load-more failure the state becomes `status: "error"`; `HistoryList` renders the list only when `status === "ready"`, so all loaded rows vanish and "Try again" calls `reload()` from page 1.
- **Fix instruction**: Keep `status: "ready"` and the items on a load-more failure; add `moreErrorCode: string | null` to the hook state (cleared on the next `loadMore`/`reload`), pass it to `HistoryList` as an optional prop, and render it as a `role="alert"` line above the Load more button (button stays enabled to retry the same cursor). Keep `points_off` handling working (`PointsTab`/`MemberPointsDialog` must also check `moreErrorCode === "points_off"`). Add a `HistoryList.test.tsx` case: items + `moreErrorCode` → rows still rendered, alert shown, Load more present.

### Rules (CLAUDE.md)
- R1: no violations (`check:layers` clean; new files under `src/ui/points/**` import only `@/lib/*` and ui siblings).
- D36: all new strings in `src/ui/copy/points.ts` / `portal.ts`.
- D127: no violations (see above).
- R7: no new route handlers; all POSTs go through `apiFetch` with a request id, so a 401/403 re-send replays.
- R5: violated, Issue 2.
- R4: out-of-plan files justified in impl-log.

### Blockers from review agents
None.

### Nits (do not block)
- `GrantPointsDialog.tsx:41-52`: `dismissible` is not tied to `submitting` (the member dialog does `dismissible={!p.submitting}`); Esc during a grant closes the dialog while the request runs. Consider the same guard.
- `MemberPointsDialog.tsx:205`: reverse reason is only checked for empty; using `pointsReason` (as the grant form does) would catch >200 / multi-line before the round trip.
- `grant-dialog.png` shows the literal text "star" in the Points field: the icon font was not loaded in the static screenshot render; `star` is in `ICON_NAMES` (`src/lib/icons.ts:53`), so the live app is fine.
- `PortalPage.tsx:38`: the skip uses `session.superAdmin` alone; a super-admin who also has a linked member row (`/api/me` returns `member`) also skips the portal-open profile check (still checked on profile save). Matches the stated requirement; see follow-up.

### Follow-ups (out of scope)
- Skip the portal-open profile check only for a super-admin with no linked member row (needs `/api/me`'s `member` in the session or a `hasMember` flag).
- Hide Grant on the caller's own row once the session carries a member id (impl-log follow-up).
- SIM-148's settings save should call `usePointsGate().refresh()`.
