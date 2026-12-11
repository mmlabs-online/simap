# SIM-149 consult: ux-architect

(Saved by the orchestrator from the consultant's read-only report, 2026-12-09. Sources: ticket.md, spec POR-01/PTS-03/05/10, SIM-146 plan, PortalPage/PortalTabs/portal-state, MembersView, EntityFormDialog, DeactivateMemberDialog. `docs/art/style-guide.md` is pixel-art only; no new tokens needed — reuse text-subtitle, text-label, text-text-secondary, text-danger, Card, Pill, Button, divider.)

## Findings
- There is NO member detail page or member card. "Member page" = `src/app/(app)/members/page.tsx` → MembersView: a table (min-w-224, overflow-x-auto) with a per-row actions cell (Edit, Deactivate/Reactivate, Remove) gated by `p.canManage`, each opening a dialog (EditMemberDialog, DeactivateMemberDialog use EntityFormDialog, key={member.id}, error line role="alert").
- My Portal tabs: `PORTAL_TABS` in portal-state.ts drives PortalTabs (TabBar), `PORTAL_TAB_ICONS`, `portalCopy.tabs`; PortalPage renders by `tab ===`. `parsePortalTab` falls back to "seat" for unknown values.
- EntityFormDialog has error role="alert", submitDisabled + submitDescribedBy, initialFocusRef, scrollable, wide, DialogField/DialogTextarea/DialogSelect; native `<dialog>` gives focus trap/return.
- Points-on state is not read anywhere in src/ui yet; SIM-146 public `GET /api/points/settings` is always 200 with `enabled`; other points GETs return 409 `points_off`.

## 1. Points tab placement (POR-01, AC1)
- `portalTabsFor(pointsOn)` in portal-state.ts; `PortalTab` gains "points" (icon: confirm in `@/lib/icons`). `portalCopy.tabs.points = "Points"`. Fourth, after Profile.
- `parsePortalTab(values, tabs)`: unknown or "points" while off → "seat" (spec fallback). Unit test off/on. Notification href `/portal?tab=points` works when on, lands on My seat when off.
- One hook `usePointsEnabled()` (fetch /api/points/settings once per org/token; null while loading) used by PortalPage, MembersView and the grant control. Loading or error → render NO points control (fail closed), 3 tabs. If `?tab=points` arrives before the answer, show the page skeleton, not My seat (avoid `marksDecisionsSeen` side effect of mounting MySeatTab). A later 409 `points_off` flips enabled to false and re-routes to seat.

## 2. Balance card (top of PointsTab, one Card)
- h2 "Points". Two stat blocks (flex-wrap, gap-4; stack at 390 px): "Spend balance" (big), "Earned this month"; labels text-label text-text-secondary; `<dl>` for screen readers. Negative balance (OQ-149) shown with U+2212, neutral colour.
- Line, exact spec copy: "Points are for fun and are never used to evaluate your work" (PTS-05/PTS-10), text-label text-text-secondary.
- No rank placeholder (P4), no cross-org total.
- `Intl.NumberFormat("en")`.

## 3. History (own Card with a `<ul>`, no table)
- h2 "History". Each `<li>` with `border-b border-divider`. Row = flex justify-between; left: source label (font-semibold) + Pill "Reversed" when `reversed`; reason (break-words); "From {name}" + date (text-secondary). Right: signed points, tabular-nums, `+20` / `−20`, aria-label "plus 20 points"/"minus 20 points"; sign character carries meaning, colour optional.
- 390 px: right block stays on line 1; meta wraps; `min-w-0`, `break-words`.
- Date from `item.date` ("YYYY-MM-DD", already UTC+7) via pure `formatPointsDate` (no Date/timezone conversion; e.g. "9 Dec 2026"); `<time dateTime>`; date only for every source (PTS-10).
- Source labels in `pointsCopy.sources` (`satisfies` Record over POINTS_SOURCES): grant "Grant", reversal "Reversal", checkin_early "Early check-in", device_return_on_time "Device returned on time", profile_complete "Profile complete", mission "Mission", kudos "Kudos", purchase "Purchase". Null reason → no line. Reversal rows: reason + "Reverses an earlier entry". Reversed originals: muted Pill "Reversed", no line-through, amount visible.
- Granter: `actor === null` → no line; `displayName` null → "Admin" (super-admin); else "From {name}".
- Paging: tonal "Load more" Button (MembersView `loadMore`/`loadingMore` pattern), `before=<cursor>`; keep focus on the button; polite sr-only status "Showed N more entries". Initial load: animate-pulse skeleton with aria-busy; error: role="alert" + Retry.
- Empty: "No points yet. Points you earn or receive will show up here."

## 4. Grant entry (Manager+, AC3)
- In the MembersView actions column: tonal sm "Grant points" before Edit, aria-label `Grant points to {name}`. Shown only when tier ≥ Manager AND points on AND member active AND not the caller (if the caller's id is unknown, leave visible and rely on 422 `self_grant`). Hidden for deactivated/left/removal-pending. Confirm `canManage` = Manager+.
- No member card; do not invent one. Put points buttons in a small `MemberPointsActions` component.

## 5. Grant dialog (`GrantPointsDialog`, EntityFormDialog, key by member id)
- Title "Grant points", subtitle member name.
- On open `GET /api/points/limits`; submit disabled while loading. Summary line above fields (submitDescribedBy): Manager "Remaining this month: {remaining} of {monthlyBudget} points. Up to {perGrantCap} per grant."; Admin "Up to {perGrantCap} points per grant. No monthly limit." Remaining 0 → submit disabled, "No monthly budget left."
- Points: DialogField text, `inputMode="numeric"`; client check whole positive integer ≤ cap (and ≤ remaining for Manager); server 422 still handled. Reason: DialogTextarea required, NFC code-point count ≤ 200 via shared lib validator; counter "{n}/200" aria-hidden.
- Request id: `crypto.randomUUID()` kept in a ref per attempt; regenerate only after a success or when inputs change after a hard failure (D168).
- Refusals in the dialog error line: `self_grant`, `grant_limit` (per_grant → "You can grant at most {cap} points at a time."; monthly → "Only {remaining} points are left in your monthly budget."; refresh summary), `member_not_assignable`, `invalid_points`, `invalid_reason`, `points_off` (close, flip enabled), `not_found` (close, reload members). The api wrapper must expose the error body extras.
- Success: close, polite page notice "Granted {n} points to {name}" (reuse MembersPage notice mechanism if any).

## 6. Admin member points view: a DIALOG
- No member detail page; a route is a bigger change (R4). Admin-only tonal "Points" button (aria-label "View points for {name}") opens `MemberPointsDialog` (wide, scrollable, Close only): balance block (`GET /api/admin/points/members/[id]`), shared `PointsHistoryList` paged via `/history`, "Deactivated" Pill when inactive (still reversible), the "never used to evaluate your work" line.
- Manager: same dialog with `mode: "manager"` → "Grants you made to {name}" from `GET /api/points/granted?memberId=`, no balance, no reverse. Must not call the admin routes (403). Recommended to build (AC4).

## 7. Reversal flow
- Admin-only per-row "Reverse" button where source is not purchase/reversal and `!reversed`; aria-label "Reverse {+20} points, {source}, {date}".
- Prefer an in-dialog confirm step (one modal): "Reverse this entry? {name} will lose {n} points (the whole entry). This cannot be undone." + "Their spend balance can go below zero." (OQ-149) + required Reason; submit "Reverse entry"; request id per confirm open.
- Errors: `already_reversed` → "This entry was already reversed." + reload; `not_reversible`; `not_found` reload.
- Success: reload first page and balance; status "Entry reversed"; sensible focus target.

## 8. Who sees what
- Points off: nothing anywhere (all tiers).
- User: Points tab only.
- Manager: Points tab + Grant + grants-you-made view; no reverse, no others' balances.
- Admin: Points tab + Grant + member Points dialog with balance/history/reverse. Super-admin without member row: zero card, empty history; Grant allowed.

## 9. A11y
TabBar semantics; `<dl>` numbers; sign character + sr-only words; labelled fields; role="alert" errors; one polite status region per surface (not on initial load); focus returns to triggers; Load more keeps focus; 390 px: no tables in points UI, 44 px controls.

## 10. Files
`src/ui/points/`: `usePointsEnabled.ts`, `points-api.ts`, `points-state.ts` (+ tests), `PointsTab.tsx`, `PointsCard.tsx`, `PointsHistoryList.tsx`, `GrantPointsDialog.tsx`, `MemberPointsDialog.tsx`; `src/ui/copy/points.ts`; edits in portal-state.ts, PortalPage.tsx, portal copy, MembersView + MembersPage/useMembers. R1: UI imports only `@/lib/*`.

## Risks
- Fail-open flash of points controls (AC1) → fail closed, test with points off.
- Request-id regeneration per submit could double-grant on a late re-send.
- MembersView size/merge churn → small `MemberPointsActions`.
- Date-only display is deliberate.
- Manager dialog must not call admin routes.

## Open questions
1. Build the Manager per-member "grants you made" list now (recommended, AC4)?
2. Is `canManage` Manager+? Does the page know the caller's member id?
3. Points tab icon availability.
4. Source-label wording.
