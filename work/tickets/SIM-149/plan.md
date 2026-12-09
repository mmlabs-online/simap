Status: READY

(Batch 2026-12-09-1. The two questions under "Blocking questions" are for Ming's batch approval round; each has a
default and this plan assumes it. Another answer changes only the step named in the question.)

# Plan — SIM-149: My Portal Points tab and grant dialog

## Scope summary
- Ticket scope: "My Portal → Points tab (`?tab=points`), shown only while points are on: card (spend balance, earned
  this month, the "never used to evaluate your work" line) and paged history." / "Grant dialog on the member page or
  card for Manager+, with reason and remaining monthly budget; request id generated per submit (D168)." / "Admin member
  points view with history and per-row reverse (reason required)." Out of scope: own rank and cross-org total (P4),
  missions and kudos actions.
- POR-01 (`docs/spec-v1.md` lines 921-923): "While points are on for the org (PTS-02), My Portal gets a fourth tab
  **Points** (`?tab=points`) after Profile, with the points card and history of PTS-05. While points are off the tab,
  its URL (falls back to My seat) and every points control are absent."
- PTS-05 (lines 2086-2093): "A points card at the top of the tab: spend balance, earned this month, own rank this month
  (from P4) and a line "Points are for fun and are never used to evaluate your work"." / "History, newest first, paged:
  date (UTC+7; `checkin_early` rows show the work date only), points (+/−), source label, reason, and who granted (for
  grants, missions and kudos). Every tier sees only their own history." / "An Admin opens any member's points history
  and balance in their org (from the member page) and reverses a row there (PTS-03). A Manager sees only the grants and
  mission approvals they made (OQ-144)." / "A Manager+ grants from the member page (or member card) with a dialog
  showing their remaining monthly budget." / "Keyboard-operable, screen-reader labelled, works at 390 px."
- PTS-03 UI side (lines 2059-2066): reason "1–200 code points, NFC"; "A member never grants to themselves (422
  `self_grant`)"; "above it the grant is refused with 422 `grant_limit` and the remaining budget"; "Taking points away
  is done only by an Admin **reversing** one ledger row (whole row, reason required) ... purchases are never reversed
  and a reversal may leave the spend balance below zero (OQ-149)."
- PTS-04 (line 2079-2080): profile complete is "checked on every own profile save and on opening My Portal" (the UI
  call for "opening My Portal" is owned here; the route comes from SIM-147).
- PTS-10 (lines 2149-2154): "the Points tab and the Admin page say so"; "the history shows a member their own
  `checkin_early` rows by date only, and an Admin sees them only inside one member's history for corrections."
- D161 (points data is org data; the cross-org total is P4 and not built here), D163 (Manager grants within Admin
  limits), D168 ("grants, reversals ... carry a browser-generated request id (UUID) ... an `apiFetch` re-send or double
  click writes nothing new and returns the first result").
- CLAUDE.md R1 (ui → lib only; all calls through `apiFetch` to route handlers), R7 (a late 401/403 can repeat a write →
  every POST carries the request id), D36 (copy in `src/ui/copy/<feature>.ts`), D127 (hide/show by `session.tier`, never
  by `MemberDto.isAdmin`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The tab and every points control are hidden for every tier while points are off. | Unit: `points-gate-state.test.ts` (error and `enabled:false` → `off`, loading → `unknown`, only `enabled:true` → `on`); `portal-state.test.ts › portalTabsFor / resolvePortalView` (off or unknown → 3 tabs; `?tab=points` while off → seat, while unknown → pending skeleton); `MembersView.test.tsx › points off: no Grant and no Points button for any row` (props false, Admin and Manager). Manual: points off in Configurations → Points (SIM-148), then as User, Manager and Admin: 3 tabs, `/portal?tab=points` shows My seat, Members rows have no Grant/Points buttons; turn on + reload → all appear. |
| 2 | History shows date (UTC+7; early check-in rows show the work date only), +/− points, source label, reason and granter, newest first, paged. | Unit: `history-format.test.ts` (dates from `item.date` only, never `createdAt`; `+20` / `−15` with U+2212; every source label; granter rules). View: `HistoryList.test.tsx` (order kept as given, `<time dateTime="2026-12-09">9 Dec 2026</time>`, a `checkin_early` item with `createdAt:null` shows only the date, reason text, "From Lan", Reversed pill, Load more button only when `hasMore`). `points-member-api.test.ts › myHistory` sends `?limit=20` then `&before=<last id>`. Manual: as a member with ≥ 21 rows, Load more appends older rows. |
| 3 | A Manager+ grants from the member page; limit and self-grant refusals show their messages and the remaining budget. | Unit: `points-errors.test.ts` (`grant_limit` per_grant / monthly texts with cap and remaining, `self_grant`, `member_not_assignable`, `invalid_points`, `invalid_reason`, `points_off`, `not_found`, unknown code → `apiErrorMessage`), `grant-form.test.ts`, `request-id.test.ts`. View: `GrantPointsDialog.test.tsx` (Manager summary "Remaining this month: 250 of 300 points. Up to 50 per grant.", Admin summary, error line `role="alert"`, submit disabled with remaining 0). `MembersView.test.tsx › Grant shown for an active row, hidden for deactivated / left / removal-pending`. Manual: as Manager grant 51 → per-grant message; grant over budget → monthly message with remaining and the summary updates; grant to own row → self-grant message; a valid grant closes the dialog and the page status says "Granted 20 points to Lan.". |
| 4 | An Admin sees any member's balance and history and reverses one row with a reason; a Manager sees only rows they made (OQ-144). | Unit: `history-format.test.ts › canReverse` (purchase, reversal, already reversed → false). `points-member-api.test.ts` (Admin view calls only `/api/admin/points/members/<id>` + `/history`; Manager view calls only `/api/points/granted?memberId=<id>`). View: `MemberPointsDialog.test.tsx` (Admin: balance `<dl>`, Reverse buttons only where allowed, Deactivated pill; Manager: "Points you gave Lan" title, no balance, no Reverse; reverse panel: summary line, required reason, "Reverse entry" submit, Back). Manual: as Admin open Points on a member, reverse a +20 grant with a reason → list reloads, the row shows "Reversed", a −20 "Reversal" row is on top, balance drops by 20; reversing a second time is not offered. As Manager the same member shows only own grants. |
| 5 | Keyboard-operable, screen-reader labelled, works at 390 px. | View tests: tab panel `role="tabpanel"` with `aria-busy` while loading; balance as `<dl>`; amounts carry an sr-only phrase ("plus 20 points"); every field has a label; errors `role="alert"`; one `role="status"` region per surface; Grant/Points/Reverse buttons have names with the member name. Manual (desktop + DevTools 390 px): Tab through the Points tab (arrow keys switch tabs), the Grant dialog (Esc closes, focus returns to the Grant button), the member Points dialog (Reverse → panel → Back returns focus to the heading); no horizontal scroll in the Points tab or in either dialog at 390 px; 44 px controls. |

## Ming verification after merge
- On a dev or staging instance with real Identity tokens and points on: open My Portal → Points as a User, grant as a
  Manager from Members, reverse as an Admin, and check the bell link (SIM-146) lands on the Points tab. Then turn
  points off and check that the tab and the Members buttons are gone after a reload. (The reviewer covers the same on a
  local run with the dev token; this checks real Identity tokens and tiers.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/points/points-gate-state.ts` (new) | Pure: `PointsGate = "unknown" \| "on" \| "off"`; `gateFromSettings(result)` (`ok && value.enabled` → on; anything else → off); `isPointsOn(gate)`. | AC1 (fail closed) | No |
| `src/ui/points/points-gate.tsx` (new, `"use client"`) | `PointsGateProvider` (one `GET /api/points/settings` per signed-in org, keyed on `session?.orgId`; `unknown` until it answers) and `usePointsGate()` → `{ state, on, markOff(), refresh() }` (outside the provider: `{state:"off", on:false}`). | AC1 | No |
| `src/ui/points/points-member-api.ts` (new) | `createPointsMemberApi(fetcher)`: `settings`, `me`, `myHistory(before?)`, `limits`, `granted(memberId, before?)`, `adminMember(id)`, `adminHistory(id, before?)`, `grant(input)`, `reverse(input)`, `profileCheck()`. Never throws. Result `{ok:true,value,status} \| {ok:false,code,status: number\|null, limit?, cap?, remaining?}`. | AC1-AC4 | No |
| `src/ui/points/history-format.ts` (new) | Pure: `formatPointsDate`, `formatMonth`, `formatPoints`, `amountText`, `amountSpoken`, `sourceLabel`, `granterText`, `canReverse`. | AC2, AC4 | No |
| `src/ui/points/request-id.ts` (new) | Pure: `SubmitOutcome`, `submitOutcome(result)`, `nextRequestId(current, outcome, gen)`. | D168 | No |
| `src/ui/points/points-errors.ts` (new) | Pure: `grantErrorAction(result)` and `reverseErrorAction(result)` → `{kind:"inline", text, remaining?} \| {kind:"points-off"} \| {kind:"gone"} \| {kind:"reload", text}`. | AC3, AC4 | No |
| `src/ui/points/grant-form.ts` (new) | Pure: `GrantDraft`, `reasonLength`, `validateGrantForm(draft, limits)`, `toGrantInput(draft, memberId, requestId)`, `canGrantTo(member)`, `limitsSummary(limits)`. | AC3 | No |
| `src/ui/points/usePointsHistory.ts` (new) | Paged list hook (counter ref, mounted ref, `reload`, `loadMore`, `appendUnique` from `../members/members-state`), takes a stable `load(before?)`. | AC2, AC4 | No |
| `src/ui/points/useProfileCheckOnce.ts` (new) | Fires `POST /api/points/profile-check` once per mount while `on`; errors ignored. | PTS-04 "on opening My Portal" | No |
| `src/ui/points/HistoryList.tsx` (new) | Shared `<ul>` of history rows + Load more + live status; optional per-row `onReverse`. | AC2, AC4, AC5 | No |
| `src/ui/points/PointsCard.tsx` (new) | Balance card: `<dl>` spend balance, earned this month, the PTS-05 line. Used by the tab and the Admin dialog. | AC2 (card), PTS-10 | No |
| `src/ui/points/PointsTab.tsx` (new) + `PointsTabView.tsx` (new) | Container (`useLoaded`-style load of `me`, `usePointsHistory(myHistory)`, `points_off` → `markOff()`) and pure view. | Ticket scope, AC2 | No |
| `src/ui/points/GrantPointsDialog.tsx` (new) | Wrapper (null when no member, `key={member.id}`) + inner container + exported pure `GrantPointsDialogView`. | AC3 | No |
| `src/ui/points/MemberPointsDialog.tsx` (new) | Wrapper + container (mode `admin` \| `manager`, view state `history` \| `reverse`) + exported pure `MemberPointsDialogView`. | AC4 | No |
| `src/ui/points/ReverseRowPanel.tsx` (new) | Pure panel body for the reverse step (row summary, warnings, reason field). | AC4 | No |
| `src/ui/points/*.test.ts(x)` (new) | `points-gate-state`, `points-member-api`, `history-format`, `request-id`, `points-errors`, `grant-form`, `HistoryList`, `PointsTabView`, `GrantPointsDialog`, `MemberPointsDialog` (list under Tests). | R5 | No |
| `src/ui/copy/points.ts` (modify; created by SIM-148) | Add SIM-149 keys under new nested objects `tab`, `history`, `sources`, `grant`, `memberView`, `reverse`, `refusals` (do not touch SIM-148's keys). | D36 | No |
| `src/ui/copy/portal.ts` | `tabs.points: "Points"`; widen the `tabChips` type to `Partial<Record<PortalTab-like union incl. "points", string>>` (line 13). | POR-01 | No |
| `src/ui/portal/portal-state.ts` | `PORTAL_TABS` gains `"points"` last; `portalTabsFor(pointsOn)`; `parsePortalTab(values, pointsOn = false)`; `resolvePortalView(values, gate)`; `PORTAL_TAB_ICONS.points = "star"`. | AC1, POR-01 | No |
| `src/ui/portal/portal-state.test.ts` | New cases; existing cases unchanged (default `pointsOn=false`). | R5 | No |
| `src/ui/portal/PortalPage.tsx` | Read the gate; tabs from `portalTabsFor`; pending skeleton for `?tab=points` while `unknown`; render `<PointsTab />`; call `useProfileCheckOnce(gate.on)`. | AC1, POR-01, PTS-04 | No |
| `src/ui/portal/PortalTabs.test.tsx` | The icon loop now includes `points` (no chip); add "points tab label". | R5 | No |
| `src/ui/AppShell.tsx` | Wrap the provider stack in `<PointsGateProvider>` (lines 60-75). | AC1 | No |
| `src/ui/members/MembersPage.tsx` | `Dialog` kinds `grant` and `points`; `canGrantPoints` / `canViewPoints` from gate + `session.tier`; render `GrantPointsDialog` and `MemberPointsDialog`; a status notice state. | AC3, AC4 | No |
| `src/ui/members/MembersView.tsx` | Props `canGrantPoints?`, `canViewPoints?`, `onGrantPoints?`, `onViewPoints?`, `notice?`; two buttons first in the actions cell (lines 237-246); one always-present `role="status"` line above the table. | AC3, AC4, AC5 | No |
| `src/ui/members/MembersView.test.tsx` | Cases for the two buttons and the notice. | R5 | No |
| `src/lib/icons.ts` | Add `"star"` to `ICON_NAMES` **only if** SIM-148 did not (it plans to). | Tab icon | No |

No file matches a High path. No `src/app/**`, `src/server/**` or `src/lib/validate/**` change (SIM-146 owns the API,
SIM-147 the profile-check route). `notifications-state.ts` needs no change (SIM-146 already links to
`/portal?tab=points`).

## Data model / migration
None.

## API contract
None changes. This ticket calls SIM-146's routes exactly as in its plan (types from `@/lib/points/history`:
`PointsHistoryItem`, `GrantedItem`, `PointsBalanceDto`, `PointsPublicSettings`) plus SIM-147's profile-check:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/points/settings` | — | 200 `PointsPublicSettings` (`enabled`) | 200 | user |
| GET | `/api/points/me` | — | 200 `PointsBalanceDto` `{month, spend, earnedThisMonth, earnedAllTime}` | 409 `points_off` | user |
| GET | `/api/points/me/history` | `?limit=20&before=<id>` | 200 `{items: PointsHistoryItem[], nextCursor}` | 400, 409 | user |
| GET | `/api/points/limits` | — | 200 `{perGrantCap, monthlyBudget, used, remaining}` (Admin: nulls) | 409 | manager |
| GET | `/api/points/granted` | `?memberId=<id>&limit=20&before=<id>` | 200 `{items: GrantedItem[], nextCursor}` | 400, 404, 409 | manager |
| GET | `/api/admin/points/members/[id]` | — | 200 `{member:{id, displayName, active}, ...PointsBalanceDto}` | 404, 409 | admin |
| GET | `/api/admin/points/members/[id]/history` | `?limit=20&before=<id>` | 200 list | 400, 404, 409 | admin |
| POST | `/api/points/grants` | `{memberId, amount, reason, requestId}` | 201 `{entry}`; replay 200 same | 400; 404; 409 `points_off`, `not_allowed`; 422 `self_grant`, `member_not_assignable`, `invalid_points`, `invalid_reason`, `grant_limit` `{error:{code, limit:"per_grant"\|"monthly", cap, remaining}}` | manager |
| POST | `/api/admin/points/reversals` | `{ledgerId, reason, requestId}` | 201 `{entry}`; replay 200 same | 400; 404; 409 `points_off`, `already_reversed`; 422 `invalid_reason`, `not_reversible` | admin |
| POST | `/api/points/profile-check` (SIM-147) | no body | ignored | ignored | user |

## Tests to write
All view tests use `renderToStaticMarkup` (no jsdom in this repo; pattern `src/ui/portal/ProfileTabView.test.tsx`).
API tests use a fake fetcher (pattern of the theme-api / members-api tests).

| Test (file › name) | Covers |
|---|---|
| `src/ui/points/points-gate-state.test.ts › gateFromSettings: {ok, enabled:true} → on; enabled:false → off; any error (unavailable, internal, forbidden) → off; isPointsOn only for on` | AC1 fail closed |
| `src/ui/portal/portal-state.test.ts › portalTabsFor(true) = seat, devices, profile, points; portalTabsFor(false) has no points` | POR-01 order |
| `portal-state.test.ts › parsePortalTab(["points"]) and (["points"], false) → seat; (["points"], true) → points; existing cases unchanged` | AC1 URL fallback |
| `portal-state.test.ts › resolvePortalView: unknown + ["points"] → {kind:"pending"}; unknown + ["profile"] → profile with 3 tabs; off + ["points"] → seat; on + ["points"] → points with 4 tabs` | AC1 no flash, no seat side effect |
| `src/ui/portal/PortalTabs.test.tsx › every PORTAL_TABS tab (incl. points) has its icon; only Profile has the chip; points label is "Points"` | POR-01 |
| `src/ui/points/history-format.test.ts › formatPointsDate("2026-12-09") = "9 Dec 2026"; "2026-12-01" = "1 Dec 2026"; "2028-02-29" = "29 Feb 2028"; malformed → the input string; no Date/Intl time-zone use (same result with TZ=UTC and TZ=Asia/Ho_Chi_Minh via process.env.TZ)` | AC2 UTC+7 date-only |
| `history-format.test.ts › formatMonth("2026-12") = "Dec 2026"; formatPoints(1250) = "1,250"; formatPoints(-15) = "−15" (U+2212)` | card |
| `history-format.test.ts › amountText(20) = "+20", amountText(-15) = "−15"; amountSpoken(20) = "plus 20 points", (-1) = "minus 1 point"` | AC2 +/−, AC5 |
| `history-format.test.ts › sourceLabel covers every value of POINTS_SOURCES with a non-empty label (iterate the SIM-145 constant)` | AC2 source label |
| `history-format.test.ts › granterText: grant with actor {displayName:"Lan"} → "From Lan"; actor {displayName:null} → "From an administrator"; actor null → null; checkin_early, device_return_on_time, profile_complete, purchase, reversal → null even with an actor` | AC2 granter only for grants, missions, kudos |
| `history-format.test.ts › canReverse: grant / checkin_early / mission not reversed → true; purchase, reversal, reversed:true, amount ≤ 0 → false` | AC4, OQ-149 |
| `src/ui/points/request-id.test.ts › submitOutcome: ok 201 and ok 200 → success; status 400/404/409/422 → refused; status null (network, ApiAccessError) and 5xx → unknown` | D168 |
| `request-id.test.ts › nextRequestId with an injected generator: success → new id; refused → new id; unknown → same id; generator called once per change` | D168 retry replays |
| `src/ui/points/points-errors.test.ts › grantErrorAction: grant_limit per_grant cap 50 remaining 250 → inline "A single grant can be at most 50 points." with remaining 250; per_grant with remaining null (Admin) → no remaining; monthly remaining 10 → "Over your monthly budget. 10 points left this month." and remaining 10; self_grant, member_not_assignable, invalid_points, invalid_reason → inline copy; points_off → points-off; not_found → gone; other code → inline apiErrorMessage(code)` | AC3 |
| `points-errors.test.ts › reverseErrorAction: already_reversed → reload with text; not_reversible → reload; invalid_reason → inline; not_found → reload; points_off → points-off` | AC4 |
| `src/ui/points/grant-form.test.ts › validateGrantForm: amount "", "0", "-5", "1.5", "1e3", "abc", " 20 " (trimmed ok) ; Manager limits cap 50 remaining 30: "31" → over remaining, "51" → over cap, "30" ok; Admin cap 500: "500" ok, "501" → over cap; reason "", "   ", 201 code points → error; 200 code points ok; NFD "Cảm ơn bạn" counts its NFC length; toGrantInput gives a number amount and the NFC trimmed reason` | AC3, PTS-03 reason rule |
| `grant-form.test.ts › canGrantTo: active → true; deactivated, leftOrgAt set, removalPending → false` | AC3 (no doomed button) |
| `grant-form.test.ts › limitsSummary: Manager {50, 300, 50, 250} → "Remaining this month: 250 of 300 points. Up to 50 per grant."; remaining 0 → noBudget flag; Admin {500, null, null, null} → "Up to 500 points per grant. No monthly limit."` | AC3, PTS-05 dialog |
| `src/ui/points/points-member-api.test.ts › paths and query strings for each method (limit=20, before encoded, memberId); grant/reverse POST JSON body has exactly the input keys incl. requestId; 201 and 200 both ok with status; grant_limit body → {code, limit, cap, remaining}; malformed 2xx body → internal; ApiAccessError signed_out → unauthenticated with status null; fetch throws → unavailable, status null; profileCheck never rejects` | AC2-AC4 |
| `src/ui/points/HistoryList.test.tsx › renders items in the given order as <li> with <time dateTime>, signed amount with sr-only phrase, source label, reason (absent when null), granter; Reversed pill on reversed items; reversal item shows "Reverses an earlier entry"; no createdAt time text anywhere; Load more only when hasMore and disabled while loadingMore; Reverse button only when onReverse is given and canReverse(item), with aria-label "Reverse +20 points, Grant, 9 Dec 2026"; empty → the empty text` | AC2, AC4, AC5 |
| `src/ui/points/PointsTabView.test.tsx › loading: aria-busy skeleton; ready: card <dl> with spend and earned this month and the exact line "Points are for fun and are never used to evaluate your work"; negative spend shows "−15"; error: role=alert + Try again; history header says "(UTC+7)" once; no rank text` | AC2, PTS-05, PTS-10 |
| `src/ui/points/GrantPointsDialog.test.tsx › GrantPointsDialogView: title "Grant points", subtitle member name; summary for Manager and Admin linked via submitDescribedBy; limits loading → submit disabled; remaining 0 → submit disabled + "No monthly budget left."; points field inputMode numeric with label; reason textarea with label and counter "12/200"; error prop renders role=alert` | AC3, AC5 |
| `src/ui/points/MemberPointsDialog.test.tsx › admin history view: PointsCard balance, Deactivated pill when member.active false, Reverse buttons per canReverse, submit label "Close"; manager view: title "Points you gave Lan", lead says only your grants, no balance, no Reverse; reverse view: ReverseRowPanel summary "Lan will lose 20 points", the below-zero note, required reason field, submit "Reverse entry", cancel "Back"` | AC4, AC5, OQ-144, OQ-149 |
| `src/ui/members/MembersView.test.tsx › canGrantPoints: Grant points button (aria-label "Grant points to An") on active rows only; canViewPoints: Points button on every row incl. deactivated; both false → neither; canManage false → no actions column at all; notice renders in the role=status line` | AC1, AC3, AC4 |

Manual checks (reviewer, local `pnpm dev` with SIM-146 merged, dev token switched between tiers as in README; points
turned on via Configurations → Points from SIM-148 or `PUT /api/admin/points/settings`; seed a few rows by granting):
1. **User**, desktop + 390 px: My Portal shows 4 tabs, Points tab card + history; Load more after 20 rows; no Members
   buttons (no actions column). Points off + reload → 3 tabs, `/portal?tab=points` shows My seat.
2. **Manager**, desktop + 390 px: Grant on an active row; per-grant cap, monthly budget and self-grant refusals show
   their messages and the remaining budget; success closes and announces; Points button shows only own grants for the
   member; no Reverse anywhere; Grant hidden on deactivated rows.
3. **Admin**, desktop + 390 px: Points dialog shows balance + full history (an early check-in row shows a date only),
   Reverse → panel → reason → Reverse entry; Back works; a second reverse is not offered; a deactivated member's
   dialog still works; Admin grant shows "No monthly limit".
4. Keyboard only through all of the above; Esc closes dialogs and focus returns to the opening button.

## Approach
Order: pure files and their tests first, then the API client, then the gate, the tab, the Members dialogs.

1. **Gate (AC1).** `points-gate-state.ts` (pure) and `points-gate.tsx`: the provider sits outermost in `AppShell`
   (AppShell renders only below `AuthGate`/`ApiFetchProvider`, so `useApiFetch` and `useSession` work). Effect keyed
   on `session?.orgId` (and signed-in): set `unknown`, call `api.settings()`, set `gateFromSettings(result)`; stale
   answers dropped with a counter ref. `markOff()` sets `off` (called on any `points_off` from another call);
   `refresh()` re-runs the fetch (exported for a later SIM-148 follow-up; not wired here). Hiding is UX only; the
   server enforces every rule.
2. **Portal tabs.** `PORTAL_TABS = ["seat","devices","profile","points"]` (type grows, icons Record forces `points:
   "star"`); `portalTabsFor(on) = on ? PORTAL_TABS : PORTAL_TABS.filter(t => t !== "points")`;
   `parsePortalTab(values, pointsOn = false)` accepts `points` only when on (unknown → seat, as today; no redirect);
   `resolvePortalView(values, gate)` → `{kind:"pending"}` when `gate === "unknown"` and the only value is `points`,
   else `{kind:"tab", tab, tabs}`. `PortalPage` uses it: pending renders the same Card skeleton as the Suspense
   fallback (so `MySeatTab` and its `marksDecisionsSeen` side effect do not mount first); the panel adds
   `{tab === "points" && <PointsTab />}`. `useProfileCheckOnce(gate.on)` in `PortalLoaded`: `useRef` guard, runs once
   when `on` first becomes true for this mount (StrictMode safe), fire-and-forget `api.profileCheck()`.
3. **API client** (`points-member-api.ts`), same shape as `src/ui/theme/theme-api.ts`: `call(path, init)` catches
   `ApiAccessError` (→ `signed_out` maps to `unauthenticated`, status null) and other throws (→ `unavailable`, status
   null); non-2xx → `{ok:false, code, status}` reading `error.code` and, for `grant_limit`, `limit`, `cap`,
   `remaining`; 2xx parses the body with small shape checks (malformed → `internal`). Lists:
   `?limit=20` (`POINTS_PAGE_DEFAULT` from `@/lib/points/history` if exported) + `&before=<encodeURIComponent(id)>`.
   POSTs send JSON with `requestId`; 201 and 200 are both `ok` (the body is the same).
4. **History formatting** (`history-format.ts`, pure). Dates only from `item.date` ("YYYY-MM-DD", already UTC+7 and the
   work date for `checkin_early`, SIM-146): split + month-name table, no `Date`/`Intl` zone. `createdAt` is never
   rendered (PTS-04/PTS-10). Numbers with `Intl.NumberFormat("en")`; negative sign U+2212. Granter only for sources
   `grant`, `mission`, `kudos` (PTS-05 wording). `sourceLabel` = `pointsCopy.sources[source]`, typed
   `satisfies Record<PointsSource, string>` over SIM-145's `POINTS_SOURCES` (labels: Grant, Reversal, Early check-in,
   Device returned on time, Profile complete, Mission, Kudos, Purchase).
5. **HistoryList / PointsCard / PointsTab.** `HistoryList` props `{ items, status, errorCode, hasMore, loadingMore,
   onLoadMore, onRetry, onReverse?, emptyText, liveText }`; each `<li className="border-b border-divider py-3">`: line 1
   flex justify-between (source label `font-semibold` + "Reversed" `Pill` tone neutral; right: amount `tabular-nums`
   with `aria-hidden` sign text + sr-only `amountSpoken`), line 2 reason (`break-words`, text only), line 3 meta
   (granter · `<time dateTime={date}>`), reversal rows add "Reverses an earlier entry"; optional `Reverse` tonal sm
   button. `min-w-0`, no table (390 px). Load more is a tonal Button that keeps focus; after appending, the polite
   `role="status"` says "Showing N entries" (empty on first load). `PointsCard`: `Card` with h2 "Points", a
   flex-wrap `<dl>` (Spend balance big `text-title`; "Earned this month" with `formatMonth(month)` caption), the
   exact line `pointsCopy.tab.notEvaluated = "Points are for fun and are never used to evaluate your work"` in
   `text-label text-text-secondary`. No rank, no cross-org total. `PointsTab`: `me` via a stable callback + the
   `useLoaded` pattern (import `useLoaded` from `../characters/useLoaded`; its result type is structurally the same
   `{ok,value}|{ok,code}`), history via `usePointsHistory(api.myHistory)`; any `points_off` → `gate.markOff()` (the tab
   then disappears and the page falls back to My seat). Empty: "No points yet. Points you earn or receive will show up
   here." Super-admin with no member row gets zeros and the empty text (SIM-146).
6. **Request id** (`request-id.ts`). Generated with `crypto.randomUUID()` when the dialog/panel opens; kept in a ref.
   After a submit: `nextRequestId(current, submitOutcome(result))` — new id after success or a definite refusal
   (400/404/409/422), the same id after an unknown outcome (network, `ApiAccessError`, 5xx) so a retry replays the
   first write. Submit disabled and a busy ref while in flight; the id never changes during a request. The success
   notice uses the returned `entry.amount`, not the draft (a replay returns the first amount).
7. **Grant dialog** (`GrantPointsDialog.tsx`, `EntityFormDialog`, not wide). Opens from `MembersView`'s "Grant points"
   button (tonal, sm, no icon, aria-label `Grant points to {name}`), shown when `canGrantPoints && canGrantTo(m)`.
   On open `api.limits()` (loading line inside; error → `role="alert"` + submit disabled; `points_off` → markOff +
   close). Summary paragraph (id used as `submitDescribedBy`) from `limitsSummary`. Fields: `DialogField` "Points"
   (`type="text" inputMode="numeric" autoComplete="off"`), `DialogTextarea` "Reason" with a visible "n/200" counter
   (`aria-hidden`) and a hint "Up to 200 characters. The member sees this reason." linked by `aria-describedby`.
   Client validation from `validateGrantForm` (whole positive number ≤ cap, ≤ remaining for a Manager, reason 1–200
   code points after NFC + trim; reuse SIM-146's `pointsReason` from `@/lib/validate/points` for the reason check so
   client and server agree, and `reasonLength` for the counter). Refusals via `grantErrorAction`: inline text in the
   dialog `error` line, draft kept, and a returned `remaining` replaces the shown remaining; `points-off` → markOff +
   close; `gone` (404) → close + reload members. Success → `onDone(entry)`: MembersPage closes the dialog and sets the
   notice "Granted {n} points to {name}." (no list reload). Self-grant: the page has no caller member id (`Session`
   has none, `MemberDto` has no "is me"), so the button stays and the 422 `self_grant` message ("You cannot grant
   points to yourself.") is shown — see Assumptions.
8. **Member points dialog** (`MemberPointsDialog.tsx`, `EntityFormDialog wide scrollable`). Opens from a "Points"
   button (tonal, sm, aria-label `View points for {name}`), shown on every row when `canViewPoints` (Admin needs
   deactivated rows; Manager is harmless there). Mode from `atLeastTier(session.tier, "admin")` (never `m.isAdmin`).
   - Admin, view `history`: `adminMember(id)` → `PointsCard` (spend may be negative, shown as is) + "Deactivated" pill
     when `!member.active`; `usePointsHistory(before => api.adminHistory(id, before))` → `HistoryList` with
     `onReverse`. Footer: `submitLabel="Close"`, `showCancel={false}`, `onSubmit` closes.
   - Admin, view `reverse` (in-dialog, no nested dialog): body swaps to `ReverseRowPanel` (summary "{source} · {date} ·
     +20", "Reverse this entry? {name} will lose {n} points (the whole entry). This cannot be undone.", "Their spend
     balance can go below zero.", required Reason textarea with counter); `submitLabel="Reverse entry"`,
     `cancelLabel="Back"`, the dialog's `onClose` goes back to history while in this view (Esc = Back). New request id
     per panel open. Success → view `history`, reload page 1 and the balance, status "Entry reversed.", focus the
     dialog heading. Errors via `reverseErrorAction`: `already_reversed` / `not_reversible` / `not_found` → back to
     history + reload + the text; `invalid_reason` inline; `points-off` → markOff + close.
   - Manager: title "Points you gave {name}", lead "Only the points you granted to this member are shown."; list via
     `api.granted(id, before)`; no balance, no Reverse; never calls `/api/admin/**`. The member column of
     `GrantedItem` is not shown.
   - 404 on the first load → close + reload members.
9. **Members page wiring.** `MembersPage`: `const gate = usePointsGate()`; `canGrantPoints = canViewPoints = gate.on
   && canManage`; `Dialog` kinds `"grant" | "points"`; a `notice` state cleared when a dialog opens. `MembersView` adds
   the two buttons at the start of the actions `flex-wrap` div and a `<p role="status" className="text-label
   text-text-secondary">{p.notice ?? ""}</p>` always rendered (empty when none) above the list. Small diff in both
   hot files.
10. **Copy** (`src/ui/copy/points.ts`): every string above under `tab`, `history`, `sources`, `grant`, `memberView`,
    `reverse`, `refusals`; functions for interpolated text. `portalCopy.tabs.points = "Points"`.
11. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 — every new file is under `src/ui/points/**` and imports only `@/lib/*` (`@/lib/points/*`,
`@/lib/validate/points`, `@/lib/api/fetch`, `@/lib/tier`, `@/lib/members/types`, `@/lib/icons`) and sibling ui files;
no `@/server/**`; `check:layers` enforces it. R7 — no custom fetch; every POST goes through `apiFetch` with a request
id, so its 401/403 re-send is a replay. R3 — no config. R6/D127/D161 — tier from `session.tier`; per-org calls only; no
cross-org total. R4 — only the files listed. R5 — tests above. D36 — all text in `src/ui/copy/points.ts` and
`portal.ts`.

## Specialist input used
- frontend-developer: adopted — file breakdown and names (gate provider in AppShell, fail closed; `points-member-api`;
  pure `history-format`, `request-id`, `points-errors`, `grant-form`; shared `HistoryList`; `MemberPointsDialog` with
  in-dialog `ReverseRowPanel`); request-id rule (keep after unknown, new after success/refusal); error mapping;
  `canGrantTo` from `status`/`leftOrgAt`/`removalPending`; date by string split; Admin Points button on deactivated
  rows; skeleton for a points URL while unknown; profile-check hook in PortalPage.
- frontend-developer: changed — copy keys: SIM-148's plan keeps its keys flat (`title`, `lead`, …), not under
  `settings.*`, so SIM-149 uses its own nested objects (`tab`, `history`, `sources`, `grant`, `memberView`,
  `reverse`, `refusals`; `refusals` instead of `errors` to avoid a clash with SIM-148's per-field error messages).
  Gate states: an error maps to `off` (not `unknown`), so a points URL never sticks on the skeleton.
- frontend-developer: rejected — interaction tests with jsdom / `crypto.randomUUID` stub: the repo has no jsdom; the
  logic is covered by pure tests and the views by static render.
- ux-architect: adopted — layout and copy (balance card with the exact spec line, `<dl>`, list not table, date only,
  "Reversed" pill, "Reverses an earlier entry", sr-only amount words, live regions, empty states, limits summary
  texts, "No monthly budget left.", reverse confirm text incl. below-zero note, dialog not a new page, Manager
  "grants you made" view).
- ux-architect: changed — `parsePortalTab(values, pointsOn)` boolean instead of a tabs list (smaller diff, existing
  tests keep passing); super-admin granter text "From an administrator" (UX said "Admin"); no separate
  `MemberPointsActions` component (two buttons inline keep the diff small enough); per-grant refusal copy follows the
  frontend wording.
- ux-architect: rejected — regenerate the request id "when inputs change after a hard failure": D168 already returns
  the first result for a reused id, and the unknown-outcome case must keep the id; the success notice uses the
  returned entry, so an edited retry cannot report the wrong amount.

## Assumptions
- **Implemented only after SIM-146 is merged to `main`, and after SIM-148** (shared `src/ui/copy/points.ts`, the `star`
  icon in `src/lib/icons.ts`); the branch rebases on both. Routes, DTO names (`PointsHistoryItem`, `GrantedItem`,
  `PointsBalanceDto`, `PointsPublicSettings`) and error codes are SIM-146's plan names; SIM-145 names
  (`POINTS_SOURCES` and its source type) likewise. If the merged code differs, the implementer follows it and records
  it in impl-log.
- **SIM-147** adds `POST /api/points/profile-check`; SIM-149 owns the UI call. If SIM-147 merges later, the call 404s
  and is ignored (fire-and-forget) until then; if its merged path or body differs, follow it. The ref `profile` makes
  a repeat harmless (D168 / PTS-01 key).
- Self-grant is not hidden client-side: neither `Session` (`src/lib/session.ts:5-14`) nor `MemberDto`
  (`src/lib/members/types.ts:39-58`) carries the caller's member id; `AuthGate` reads `/api/me` but does not expose the
  id. Adding it is a wider change (auth files); the 422 `self_grant` message covers AC3. Optional follow-up.
- Gate staleness: one fetch per org per app load. An Admin turning points on sees the tab after a reload; turning off
  is picked up by any `points_off` answer (`markOff`). Follow-up: SIM-148's save calls `refresh()`.
- Manager view is per member only (the Points button on a row), no global "my grants" page.
- The ticket's out-of-scope line names "SIM-154" for rank / cross-org total; SIM-154 is a music ticket — the id is
  stale, the P4 scope is unchanged.
- Rows the Manager made include mission approvals (`source mission`) once P2 exists; SIM-146's `granted` route already
  returns them.
- Hotspots: `src/ui/copy/points.ts`, `src/lib/icons.ts` (SIM-148); `portal-state.ts`, `src/ui/copy/notifications.ts`
  area (SIM-146 touches `notifications-state.ts` only); `MembersPage.tsx`, `MembersView.tsx`, `AppShell.tsx`,
  `PortalPage.tsx` are frequently edited — expect a rebase. No other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on
  these files (board 2026-12-09: SIM-145…149 all `PLANNING`).

## Blocking questions
(For Ming's batch approval round; the plan uses the defaults.)
1. Where does a Manager see "the grants they made" (OQ-144)? **Default: per member, from a "Points" button on the
   Members row (only that member's grants from this Manager); no global "my grants" page.** Another answer adds one
   page and changes only step 8.
2. Should the Points tab and member dialog show "earned all time" too (SIM-146 returns it; the spec card lists only
   spend balance and earned this month)? **Default: no, spec card only.** Another answer adds one `<dl>` row in
   `PointsCard`.

## Split proposal
Estimated size: about 1,600 lines of product code (≈ 950 in the Members dialogs + API client + errors/grant form,
≈ 650 in the gate, tab, history list and portal edits) and about 1,000 lines of tests — far above ~800.

Recommended: two implement/review cycles on this one plan (no re-plan), as two PRs in order:
- **Slice A — gate and Points tab** (AC1 for the tab, AC2, AC5 for the tab): steps 1-5 and 10 for their keys,
  `points-gate*`, `points-member-api` (settings, me, myHistory, profileCheck), `history-format`, `usePointsHistory`,
  `HistoryList`, `PointsCard`, `PointsTab*`, `useProfileCheckOnce`, portal and AppShell edits, their tests. ~1,200
  lines.
- **Slice B — Members page: grant, member points view, reversal** (AC1 for the Members controls, AC3, AC4, AC5 for the
  dialogs): steps 6-9, the remaining API methods, `request-id`, `points-errors`, `grant-form`, both dialogs,
  `ReverseRowPanel`, MembersPage/MembersView edits, their tests. ~1,400 lines.

If the orchestrator prefers one PR, implement the slices in order on `ticket/SIM-149` as two commits and review once.
