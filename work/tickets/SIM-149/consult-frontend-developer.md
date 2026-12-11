# SIM-149 consult: frontend-developer

(Saved by the orchestrator from the consultant's read-only report, 2026-12-09.)

## Findings
- "Member page" is the Members page. `src/ui/members/MembersPage.tsx` holds `dialog` state as a union `{kind, member}`, one dialog component per kind. `MembersView.tsx` `MemberRow` (163-285) has an actions cell (Edit, Deactivate/Reactivate, Remove) when `canManage` (Manager+). Table `min-w-224` in `overflow-x-auto`; cell uses `flex-wrap`. `MemberDto` has no "is me" field and the session has no member id → self-grant cannot be hidden client-side; rely on 422 `self_grant`.
- `MemberDto` has `status`, `leftOrgAt`, `removalPending`; hide Grant unless `status==="active" && leftOrgAt===null && !removalPending` (else 422 `member_not_assignable`).
- `src/ui/EntityFormDialog.tsx`: native `<dialog>` with `wide`, `scrollable`, `error` (role=alert), `submitting`, `dismissible`, `initialFocusRef`; exports `DialogField`, `DialogTextarea`, `DialogSelect`. Pattern: `DeactivateMemberDialog` wrapper returning null + `key={member.id}` inner. `ActionMenu` (`src/ui/checkin/`) is check-in specific — do not reuse.
- Portal: `PORTAL_TABS` and `parsePortalTab(values)` in `src/ui/portal/portal-state.ts`; `PortalPage.tsx` renders `<PortalTabs tabs={PORTAL_TABS}>`; `PORTAL_TAB_ICONS`, `portalCopy.tabs`, `tabChips` (`Partial<Record<"seat"|"devices"|"profile",string>>`) need `points`. Unknown tab → seat, no redirect.
- `apiFetch` (`src/lib/api/fetch.ts`) re-sends once on 401 / 403 other than `org_required`; throws `ApiAccessError`, mapped as in `src/ui/theme/theme-api.ts` (`fail(code)`, never throws).
- Paging precedent: `src/ui/members/useMembers.ts` (counter ref, mounted ref, `loadMore`, `appendUnique`). `useLoaded` (`src/ui/characters/useLoaded.ts`) for single values.
- No points-on state in the UI today. Global providers live in `AppShell.tsx` below `AuthGate` and `ApiFetchProvider`.
- SIM-146 DTO `date` is UTC+7 "YYYY-MM-DD" (work date for `checkin_early`, `createdAt` null) — UI does no time-zone math.
- SIM-146 sets `notificationHref` for points kinds to `/portal?tab=points` → needs `points` in the tabs; points-off users land on My seat.

## Files (avoid SIM-148 collisions)
Shared with SIM-148: `src/ui/copy/points.ts`, `src/ui/points/`. Put SIM-148 keys under `pointsCopy.settings.*` and SIM-149 under `pointsCopy.portal.*`, `.grant.*`, `.member.*`, `.sources`, `.errors` (one file, key split, rebase note). Do not touch SIM-148's `points-state.ts`, `points-api.ts`, `PointsSettingsPage/View`.

`src/ui/points/`: `points-gate.tsx` (`PointsGateProvider`, `usePointsGate()`), `points-gate-state.ts` (pure: `"unknown"|"on"|"off"`, `gateFromSettings`, `isPointsVisible`), `points-member-api.ts` (`createPointsMemberApi(fetcher)`: settings, me, myHistory, limits, granted, adminMember, adminHistory, grant, reverse; result `{ok:true,value}|{ok:false,code,limit?,cap?,remaining?}`, never throws, parses `grant_limit` extras, `before=`/`limit=20`), `history-format.ts` (pure), `request-id.ts` (pure), `points-errors.ts` (pure), `grant-form.ts` (pure), `usePointsHistory.ts`, `useMyPoints.ts`, `PointsTab.tsx` + `PointsTabView.tsx`, `HistoryList.tsx`, `PointsCard.tsx`, `GrantPointsDialog.tsx`, `MemberPointsDialog.tsx`, `ReverseRowPanel.tsx`; tests next to each pure file, `HistoryList.test.tsx`, `GrantPointsDialog.test.tsx`.

Edits: `portal-state.ts` (`"points"` last, `portalTabsFor(pointsOn)`, `parsePortalTab(values, pointsOn = false)`, icon `star` — SIM-148 adds it to `ICON_NAMES`; add only if missing); `src/ui/copy/portal.ts` (`tabs.points`, widen `tabChips`); `PortalPage.tsx` (gate; `points` URL while `unknown` → skeleton, no fallback flash; `off` → seat); `MembersPage.tsx` / `MembersView.tsx` (dialog kinds `grant`, `points`; props `canGrantPoints`, `canViewPoints`); `AppShell.tsx` (`PointsGateProvider`); `portal-state.test.ts`, `PortalTabs.test.tsx`; `notifications-state.ts` may use `portalTabHref`.

## Points-on gate
- Provider calls `GET /api/points/settings` once on mount via `useApiFetch`; `unknown | on | off`; fail closed (unknown/error hide everything; skeleton for a points URL).
- `{ state, on, markOff(), refresh() }`. Controls check `gate.on` + tier (`atLeastTier`); UX only, server enforces.
- Any 409 `points_off` → `markOff()`, close dialog, tab falls back. One fetch per app load; an Admin turning points on sees it after reload (optional follow-up: SIM-148 save calls `refresh()`).
- SIM-148 page stays visible while off; do not gate it.
- Super-admin without member row: zeros/empty, show empty state.

## Profile-check (SIM-147)
If SIM-149 owns the UI call: `useProfileCheckOnce(gate.on)` in `PortalPage`, `useRef` guard (StrictMode safe), fire-and-forget, errors ignored, only while on.

## Request id (D168)
`request-id.ts`: `SubmitOutcome = "success" | "refused" | "unknown"`; `nextRequestId(current, outcome, gen = () => crypto.randomUUID())`. Generate on dialog/panel open; keep after `unknown` (network, `ApiAccessError`, 5xx) so a retry replays; regenerate after `success` (and reset the form) and after a definite refusal (400/404/409/422). Unit-test with an injected generator; never regenerate while submitting; disable submit + busy ref. 201 and replay 200 both = success. Stub `crypto.randomUUID` in jsdom if missing.

## Error mapping (`points-errors.ts`, copy in `pointsCopy.errors`, fallback `apiErrorMessage`)
- `grant_limit` per_grant: "A single grant can be at most {cap} points." (+ remaining if not null); monthly: "Over your monthly budget. {remaining} left this month."; update displayed remaining.
- `self_grant`, `member_not_assignable`, `invalid_points`, `invalid_reason`: inline, keep draft.
- `points_off`: `markOff()` + close. `not_found`: close + reload members.
- Reversal: `not_reversible`, `already_reversed` (reload history), `invalid_reason`.

## Grant dialog
- "Grant points" button in `MemberRow` for Manager+ when `gate.on` and member active/not left/not removal-pending; aria-label `Grant points to {name}`; `size="sm"`, no icon.
- `GET /api/points/limits` on open (loading/error inside; submit disabled until loaded). Manager: "Remaining this month: N of M"; everyone: per-grant limit; Admin: nothing monthly.
- Amount: `DialogField`, `inputMode="numeric"` text, own validation. Reason: 1–200 code points NFC, trimmed, counter via `aria-describedby`. Server is the authority.
- Success: close, status notice; no member list reload.
- `grant-form.ts`: `validateGrantForm`, `toGrantInput`, `reasonLength` (`[...s.normalize("NFC").trim()].length`); tests incl. Vietnamese NFD input.

## Admin member points view and reversal
- `MemberPointsDialog` (`wide`, `scrollable`) from a "Points" row button.
  - Admin: balance from `GET /api/admin/points/members/[id]` (spend, earned this month, earned all time; negative spend as is) + paged history; "Reverse" only when `rowActions(row).canReverse` (not purchase/reversal, not reversed). Deactivated members readable and reversible (Points button stays visible for Admin on deactivated rows).
  - Reverse: swap body to `ReverseRowPanel` (`{view:"history"}|{view:"reverse", row}`), not a nested dialog; row summary, required reason, Confirm and Back; success → history, reload page 1 + balance, focus heading, `role="status"`.
  - Manager: no balance (admin route 403); "Points you gave this member" from `GET /api/points/granted?memberId=`, same `HistoryList`, no reverse; title/lead text say it shows only your grants (OQ-144). Same component, `source` prop; `atLeastTier(tier,"admin")` picks it.
- Omit the redundant member column in the per-member list.

## History formatting (pure, tested)
- `formatHistoryDate("2026-12-09")` → "9 Dec 2026" by string split + month table (no Date/Intl zone dependency); test 2026-12-01 and a leap day; never display `createdAt` time; "(UTC+7)" once in the header, not per row.
- `amountText`: `+20` / `−15` (U+2212) + sr-only phrase; colour secondary.
- `sourceLabel`: `Record<PointsSource,string>` `satisfies` over `POINTS_SOURCES`.
- Actor text for grant/mission/kudos: `actor===null` → "System"; `displayName===null` → "An administrator"; else name. Reversal rows: reason only; reversed original: neutral "Reversed" Pill; reversal row "Reverses an earlier entry".
- `<ul>`/`<li>` with `<time dateTime>`, no wide table (390 px).

## Points tab
- `PointsTab` loads `GET /api/points/me` (`useLoaded`) + `usePointsHistory` (useMembers pattern: counter ref, `appendUnique` by id, "Load more" disabled while loading, error with retry keeping rows). Page size 20.
- Card: spend balance (big), earned this month (with DTO `month`), "Points are for fun and are never used to evaluate your work". No rank, no cross-org total.
- Keep `role="tabpanel" tabIndex={0}`; `aria-busy` while loading. First-page `points_off` → `markOff()`. Empty: "No points yet".

## Testability
Pure files first (gate state, request-id, history-format, points-errors, grant-form, rowActions, parsePortalTab/portalTabsFor, merge); API client tests with a fake fetcher (theme-api.test pattern: query strings, `grant_limit` extras, `ApiAccessError`, 201 vs 200, malformed → `internal`); view tests (ProfileTabView.test pattern) incl. hidden when gate off; `MembersView.test.tsx` cases for hidden buttons. `page-container.test.ts` unchanged unless a new page file.

## Risks
1. SIM-146 unmerged: follow its plan names; import DTO types from `@/lib/points/history` once merged.
2. Gate staleness — `markOff()` handles off; on after reload.
3. Request-id regenerate-after-success rule (else an edited second grant silently returns the first).
4. R7: never a custom fetch for POSTs; always send `requestId`.
5. Hiding is UX only; use `session.tier`, never `MemberDto` role snapshots (D127).
6. MembersPage/MembersView are hot files: small diff.
7. 390 px: no wide tables; check the grant dialog with the on-screen keyboard.
8. PTS-10: never render `createdAt`; reasons as text only.
9. Admin Points button stays on deactivated rows.

## Open questions
- Who owns the profile-check call (recommend a hook in `src/ui/points/` called from PortalPage)?
- Copy: shared file with namespace split (recommended) or a second file?
- SIM-148 save calls `refresh()`? (optional follow-up)
- Manager view per-member only (assumed) vs a global "my grants" page.
