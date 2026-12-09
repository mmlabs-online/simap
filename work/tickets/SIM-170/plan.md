Status: READY

> Built on two unmerged plans (SIM-168, SIM-169; see Assumption 1). The plan works with either answer to SIM-169's two
> open questions, so it has no blocking question of its own (see Assumption 2). The batch round (2026-12-09-2) may still
> override any default listed under Assumptions.

# Plan — SIM-170: Missions page: list, Done and withdraw, create and edit, bulk claim decisions

## Scope summary
- PTS-06 (`docs/spec-v1.md` lines 2104–2118):
  - "A Manager+ creates a mission: title (1–100), description (≤ 1,000), optional external link (`https` only, e.g. a
    survey form; simap has no in-app survey), reward points (within the creator's per-grant cap), optional max
    claimants and due date. The creator edits or closes it; missions are never deleted."
  - "Every active member sees open missions in a Missions list (nav entry while points are on) and their own claims.
    The member opens the link (new tab, `rel="noopener noreferrer"`), then clicks **Done**, which creates one pending
    claim (one per member per mission; the creator cannot claim their own mission; a full or closed mission or one past
    its due date refuses with 409 `mission_closed`). The member may withdraw a pending claim. simap never checks the
    external site."
  - "The creator (or any Admin) sees pending claims per mission and approves or rejects them in bulk (select several,
    one optional note); … a claim over the budget is skipped with a reason, the rest apply (DEV-14 pattern). Claims
    stay decidable after the mission closes."
  - "The Missions list shows the creator a count of claims waiting for them; no NTF-01 per claim (OQ-142)."
- PTS-10 (line 2158 area): points privacy. This page shows no ranking and no arrival times, and it repeats the existing
  line "Points are for fun and are never used to evaluate your work" (`src/ui/copy/points.ts` line 75).
- `work/decisions.md`:
  - D36: "UI copy is English by default; all user-facing text lives in copy files … Names/data keep Vietnamese
    diacritics."
  - D163: Managers create missions within Admin limits.
  - D165: external link, "Done", bulk approval by the creator.
  - D167: OQ defaults, including OQ-150's mission rules.
- Ticket scope: nav entry only while points are on; member view; creator/Admin view with a create and edit dialog,
  close, and multi-select approve/reject with one note and per-claim skip reasons; a waiting count; copy in
  `src/ui/copy/missions.ts`. Out of scope: the Ranking entry (SIM-173).
- The ticket's scope reference also lists **D98**. D98 is about room chat grouping and avatars (decisions.md line 105)
  and has nothing to do with missions, so it is treated as a typo (Assumption 13).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A member opens a mission link, clicks Done and sees the pending claim; withdraw removes it. | `MissionCard.test.tsx` › "link opens in a new tab with noopener noreferrer and says so", › "not claimed: Done button", › "pending: Pending chip with icon and a Withdraw button". `missions-state.test.ts` › `claimControl` cases. `missions-api.test.ts` › "claim POSTs /api/missions/<id>/claims and reads { claim }", › "withdraw DELETEs …/claims/mine". `MyClaimsView.test.tsx` › "withdrawn claim shows Withdrawn, no Withdraw button". Manual: Member walk-through in `pnpm dev` (Approach 12). |
| 2 | A creator creates, edits and closes a mission and sees the waiting count. | `mission-form.test.ts` (draft → create body, edit diff, field errors). `MissionFormDialog.test.tsx` › "create and edit render every labelled field; the cap summary is shown". `ManageView.test.tsx` › "open mission: Edit and Close; closed: neither, status chip Closed", › "pendingCount renders 3 waiting as text". `MissionsView.test.tsx` › "waiting count: the line on Open and the count on the Manage tab". `missions-api.test.ts` › create, edit, close and the reading of `waiting`. Manual: Manager walk-through. |
| 3 | Bulk approve/reject applies to the selected claims and shows skipped claims with their reasons. | `missions-state.test.ts` › `decideSummary` (over_budget text uses `remaining`; replay counts as done; unknown code → fallback; tone alert when nothing done), › `pruneSelection`, › `selectAllIds` caps at 100. `missions-api.test.ts` › "decide sends { decision, claimIds, note } and reads the report"; "malformed report → internal". `MissionClaimsPanel.test.tsx` › checkboxes, select all, disabled buttons with 0 selected. `DecideResult.test.tsx` › heading, skipped table with member name and reason, role status or alert. |
| 4 | Every refusal code shows a clear message; the nav entry is hidden while points are off. | `missions-errors.test.ts` › one case per code and action (claim, withdraw, form, close, decide), plus an unknown code → `apiErrorMessage` fallback. `copy.test.ts` (existing) keeps every string non-empty. `nav.test.ts` › "missions: hidden unless pointsOn; right after portal for every tier when on". `AppShellView.test.tsx` › "Missions link only with pointsOn". `MissionsView.test.tsx` › "gate unknown → busy skeleton; off → Points are turned off, no tabs". |
| 5 | Keyboard-operable, labelled, usable at 390 px, never by colour alone. | Markup tests: every checkbox has a label naming the member; status chips carry text and an icon; the link's accessible name includes "(opens in a new tab)"; h1/h2/h3 order; the tabs use `TabBar` (roving keys); dialogs use `EntityFormDialog` (native dialog). Manual at 390 px in devtools: one column, no horizontal page scroll, the action bar wraps, focus moves to the result heading after a decision. |

## Ming verification after merge
None beyond the usual look in production. Every criterion can be checked in `pnpm dev` with the local DB (Approach 12).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/nav.ts` | Add `"missions"` to `NavId` (line 4–22). Add `needsPoints?: true` to `NavItem` (lines 33–42). Add `{ id: "missions", href: MISSIONS_PATH, icon: "flag", minTier: "user", placement: "rail", needsPoints: true }` right after `portal` (line 76), and export `MISSIONS_PATH = "/missions"`. Change `navItemsFor(tier, opts: { pointsOn?: boolean } = {})` (line 104) to drop `needsPoints` items unless `opts.pointsOn === true`. | Nav entry only while points are on (PTS-06); ticket default placement next to My Portal | No |
| `src/lib/nav.test.ts` | Add cases (Tests table). Existing cases stay unchanged because `pointsOn` defaults to false | R5 | No |
| `src/lib/icons.ts` | Add `"flag"`, `"open_in_new"`, `"schedule"` to `ICON_NAMES` in alphabetical order (lines 5–64) | Nav icon, link icon, Pending icon; `Icon` accepts listed names only | No |
| `src/lib/icons.test.ts` | Line 11: `navItemsFor("admin", { pointsOn: true })` | So the Missions icon is covered | No |
| `src/ui/copy/copy.test.ts` | Line 29: `navItemsFor("admin", { pointsOn: true })` | So the Missions label is covered | No |
| `src/ui/copy/shell.ts` | `nav.missions: "Missions"` (inside lines 55–74) | `satisfies Record<NavId, string>` | No |
| `src/ui/AppShellView.tsx` | New prop `pointsOn?: boolean` (default false), passed to `navItemsFor(session.tier, { pointsOn })` at line 58 | The presentational shell has no gate input | No |
| `src/ui/AppShellView.test.tsx` | Two cases: Missions link with `pointsOn`, none without | R5, AC 4 | No |
| `src/ui/AppShell.tsx` | `ShellWithBadge` (lines 23–58) reads `usePointsGate().on` and passes `pointsOn` | The gate is a client context inside `PointsGateProvider` (line 63) | No |
| `src/ui/copy/missions.ts` | Create: all Missions copy (Approach 2) | D36, ticket | No |
| `src/ui/missions/missions-api.ts` | Create: `createMissionsApi(fetcher)` (Approach 3) | Ticket test plan "API client with a fake fetcher" | No |
| `src/ui/missions/missions-api.test.ts` | Create | R5 | No |
| `src/ui/missions/missions-errors.ts` | Create: pure code → action maps per operation (Approach 4) | AC 4 | No |
| `src/ui/missions/missions-errors.test.ts` | Create | R5 | No |
| `src/ui/missions/missions-state.ts` | Create: pure helpers for tabs, claim controls, status labels, dates, selection and decide summary (Approach 5) | Planner rule 6; view states | No |
| `src/ui/missions/missions-state.test.ts` | Create | R5, Domain focus | No |
| `src/ui/missions/mission-form.ts` | Create: draft type, `validateMissionDraft`, `toCreateBody`, `toEditBody` (Approach 6) | Form logic outside components | No |
| `src/ui/missions/mission-form.test.ts` | Create | R5 | No |
| `src/ui/missions/useMissionPages.ts` | Create: a paged-list hook with `refresh()` that keeps the rows on screen (Approach 7) | Reload after a mutation without dropping focus or flashing a skeleton | No |
| `src/ui/missions/MissionsPage.tsx` | Create (connected): gate, `Suspense` + `?tab=`, API, open list (source of `waiting`), tab panels | Page entry; ticket files `src/ui/missions/**` | No |
| `src/ui/missions/MissionsView.tsx` | Create (pure): h1, gate states, the "not evaluated" line, the waiting line and `TabBar` | Markup tests | No |
| `src/ui/missions/MissionsView.test.tsx` | Create | R5, AC 2, AC 4 | No |
| `src/ui/missions/MissionCard.tsx` | Create (pure): one open mission for a member (Approach 8) | AC 1, AC 5 | No |
| `src/ui/missions/MissionCard.test.tsx` | Create | R5 | No |
| `src/ui/missions/OpenMissionsTab.tsx` | Create (connected): list of `MissionCard`, Done and Withdraw with per-row busy, status line, Load more | AC 1 | No |
| `src/ui/missions/MyClaimsView.tsx` | Create: pure `MyClaimsView` and connected `MyClaimsTab` | PTS-06 "and their own claims" | No |
| `src/ui/missions/MyClaimsView.test.tsx` | Create | R5 | No |
| `src/ui/missions/ManageView.tsx` | Create: pure `ManageView` / `ManageMissionCard` and connected `ManageTab` (New mission, Edit, Close, claims expander) | AC 2 | No |
| `src/ui/missions/ManageView.test.tsx` | Create | R5 | No |
| `src/ui/missions/MissionFormDialog.tsx` | Create: pure `MissionFormDialogView` and connected `MissionFormDialog` (create and edit) | AC 2 | No |
| `src/ui/missions/MissionFormDialog.test.tsx` | Create | R5, AC 5 | No |
| `src/ui/missions/CloseMissionDialog.tsx` | Create: confirm dialog (pure body and connected submit) | AC 2 | No |
| `src/ui/missions/MissionClaimsPanel.tsx` | Create: pure `MissionClaimsPanelView` (checkbox list, select all, action bar) and connected panel (loads the detail, opens the decide dialog, shows the result) | AC 3 | No |
| `src/ui/missions/MissionClaimsPanel.test.tsx` | Create | R5, AC 5 | No |
| `src/ui/missions/DecideDialog.tsx` | Create: `EntityFormDialog` "Approve 3 claims" / "Reject 3 claims" with the note, total points and the Manager's budget line | AC 3 | No |
| `src/ui/missions/DecideResult.tsx` | Create (pure): result panel modelled on `devices/BulkResult.tsx` lines 14–78, using missions copy | AC 3 | No |
| `src/ui/missions/DecideResult.test.tsx` | Create | R5 | No |
| `src/ui/index.ts` | `export { MissionsPage } from "./missions/MissionsPage";` after line 47 | Pages import `@/ui` only (R1) | No |
| `src/app/(app)/missions/page.tsx` | Create: one-line wrapper, like `configurations/points/page.tsx` | Route `/missions` | No |

No file is on a High path. Areas ui and ux; the predicted tier is Medium (`src/lib/nav.ts` and the shell are shared).
Files from SIM-169 (`src/lib/points/missions.ts`, `src/lib/validate/missions.ts`, `src/lib/api/error.ts`,
`src/ui/copy/api.ts`) are imported, not changed.

## Data model / migration
None.

## API contract
None changed; this ticket only consumes the SIM-169 contract (its plan's "API contract", lines 83–189). Used here:

| Method | Path | Used by | Codes the UI maps (besides `points_off`, wrapper codes, `unavailable`, `internal`) |
|---|---|---|---|
| GET | `/api/missions?limit&before` | Open tab; `waiting` | `invalid_request` |
| POST | `/api/missions` | New mission | `invalid_request`, `invalid_mission` (+`field`), `invalid_points`, `grant_limit` (`per_grant`, `cap`), `no_linked_member` |
| GET | `/api/missions/manage?limit&before` | Manage tab (Manager+) | `invalid_request` |
| GET | `/api/missions/my-claims?limit&before` | My claims tab | `invalid_request` |
| GET | `/api/missions/[id]` | Claims panel (`pendingClaims`) | `not_found` |
| PATCH | `/api/missions/[id]` | Edit | as create, plus `not_found`, `not_allowed`, `mission_closed` |
| POST | `/api/missions/[id]/close` | Close | `not_found`, `not_allowed` |
| POST | `/api/missions/[id]/claims` | Done | `not_found`, `already_claimed`, `mission_closed`, `own_mission`, `no_linked_member`, `member_not_assignable` |
| DELETE | `/api/missions/[id]/claims/mine` | Withdraw | `not_found`, `claim_not_pending`, `no_linked_member` |
| POST | `/api/missions/[id]/claims/decide` | Approve / Reject | `invalid_request`, `invalid_reason`, `not_found`, `not_allowed`; per-claim skip codes `not_found`, `not_pending`, `own_claim`, `member_not_assignable`, `over_budget` |
| GET | `/api/points/limits` (existing, tier manager) | Form cap summary; Manager budget line on Approve | via `createPointsMemberApi(...).limits` |

Types (`MissionListItem`, `MissionDetail`, `PendingClaim`, `MyClaim`, `MissionPage`, `MissionListResponse`,
`MissionCreateBody`, `MissionEditBody`, `MissionField`, `DecideBody`, `DecideReport`, `MissionSkipCode`,
`ClaimStatus`, `MissionStatus`, `DECIDE_MAX_IDS`) are imported from `@/lib/points/missions`; none is redefined in
`src/ui`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/nav.test.ts` › "missions is hidden by default and when pointsOn is false (every tier)" | AC 4 |
| › "with pointsOn, missions sits right after portal for user, manager and admin; href /missions, icon flag" | placement default |
| › "pointsOn does not change any other item" (same ids minus missions) | regression |
| `src/ui/AppShellView.test.tsx` › "pointsOn: a /missions link with the label Missions; without it none" | AC 4 |
| `src/ui/missions/missions-api.test.ts` › open(): GET `/api/missions?limit=20`, then `&before=<id>` encoded; reads items, nextCursor and `waiting` (number and null) | client, pagination |
| › manage(), myClaims(): paths and page reading; `nextCursor` not string or null → `internal` | page shape |
| › detail(id): id is URI-encoded; reads `{ mission }` with `pendingClaims` array or null | detail |
| › create(body): POST JSON, 201 `{ mission }`; 422 `invalid_mission` with `field: "link"` → `{ ok: false, code, field: "link", status: 422 }` | field passthrough |
| › edit: PATCH body; 422 `grant_limit` → `limit: "per_grant"`, `cap: 50`, `remaining: null` | cap passthrough |
| › close: POST without body; claim: POST, 201 `{ claim }`; withdraw: DELETE `/claims/mine` | AC 1, AC 2 |
| › decide: body `{ decision, claimIds, note }`; report read (done/skipped arrays, `remaining` number or null); a report with `skipped[0].code` missing → `internal` | AC 3 |
| › error body without code → `internal`; non-JSON 500 → `internal` status 500; fetch throws → `unavailable` status null; `ApiAccessError("signed_out")` → `unauthenticated` | never throws |
| `src/ui/missions/missions-errors.test.ts` › claimErrorAction: `mission_closed`, `already_claimed`, `not_found` → reload with their copy; `own_mission`, `no_linked_member`, `member_not_assignable` → inline; `points_off` → points-off; `forbidden` and an unknown code → inline `apiErrorMessage` | AC 4 |
| › withdrawErrorAction: `claim_not_pending`, `not_found` → reload; `points_off`; fallback | AC 4 |
| › formErrorAction: `invalid_mission` + each `MissionField` → inline at that field; `invalid_mission` without field → general; `invalid_points` → field reward; `grant_limit` per_grant cap 50 → reward "Up to 50 points per mission"; `mission_closed`, `not_found` → reload and close; `not_allowed`, `no_linked_member`, `invalid_request` → inline; `points_off` | AC 2, AC 4 |
| › closeErrorAction: `not_found` → reload; `not_allowed` → inline; `points_off` | AC 4 |
| › settleDecide: report → report; `invalid_reason` → inline at the note, written false; `not_allowed`, `not_found`, `invalid_request` → written false; status null or 500 → written true (refresh) | AC 3, R7 re-send note |
| `src/ui/missions/missions-state.test.ts` › resolveMissionsTab: `?tab=claims` for a user; `manage` for a user → open; `manage` for a manager; repeated or unknown values → open; super-admin has no `claims` tab | tabs |
| › claimControl: isMine → own; superAdmin → none; myClaim pending → pending (withdraw); approved / rejected / withdrawn → status only (no Done again, one claim ever); closed → reason closed; `dueDate < today` → past due; `takenCount >= maxClaimants` → full; acceptsClaims false otherwise → closed; else done | AC 1 |
| › claimControl today edge: dueDate `"2026-12-09"`, today from `workDateUtc7(new Date("2026-12-09T16:59:59Z"))` → done; at `17:00:00Z` → past due | UTC vs UTC+7 |
| › statusLabel: each `ClaimStatus` has text and an icon (pending schedule, approved check, rejected block, withdrawn undo) | never colour alone |
| › dueText: null → "No due date"; `"2026-12-24"` → "Due 24 Dec 2026"; malformed → as is | empty/null |
| › claimedText: maxClaimants null → "3 claimed"; 5 → "3 of 5 claimed" | empty/null |
| › isoDayUtc7: `"2026-12-09T17:30:00Z"` → "10 Dec 2026"; invalid → "" | UTC+7 |
| › selectAllIds: 3 pending → 3; 150 pending → first 100 (`DECIDE_MAX_IDS`), `capped: true` | pagination bounds |
| › pruneSelection: keeps only ids still present in the new pendingClaims | AC 3 |
| › decideSummary: approve 3, done 2 (one replay), skipped `over_budget`, `remaining: 10` → heading "Approved 2 of 3 claims", reason "Over your monthly budget (10 points left)", names from the snapshot ("Nguyễn Thị Lan" kept NFC); `remaining: null` → budget text without the number; `own_claim`, `not_pending`, `member_not_assignable`, `not_found` → their reasons; unknown code → fallback; unknown id → id shown; done 0 → tone alert | AC 3, diacritics |
| › totalPoints: reward 50 × 3 → "+150 points" | dialog summary |
| `src/ui/missions/mission-form.test.ts` › empty draft → title error; 100-char Vietnamese title typed NFD → ok, body title NFC | diacritics, NFC |
| › reward `""`, `"0"`, `"1.5"`, `"abc"` → reward error; `"60"` with cap 50 → "Up to 50 points per mission"; `"50"` ok; limits null → cap check skipped | reward |
| › link `"http://x"` → link error; `""` → `null`; `"  https://forms.example/x  "` → trimmed | https only |
| › maxClaimants `""` → null; `"0"` and `"2.5"` → error; `"1000"` ok, `"1001"` error | bounds |
| › dueDate `""` → null; yesterday (UTC+7) → error; today ok | UTC+7 |
| › description 1,001 code points → error with counter; CRLF counted as one line break | description |
| › toEditBody: unchanged draft → `{}` (no request); only reward changed → `{ rewardPoints }`; link cleared → `{ link: null }`; due date cleared → `{ dueDate: null }` | partial edit |
| `src/ui/missions/MissionsView.test.tsx` › gate unknown → `aria-busy`, no tabs; gate off → "Points are turned off", no tabs | AC 4 |
| › on, user: h1 Missions, tabs Open and My claims, no Manage tab, not-evaluated line | tiers |
| › on, manager with waiting 3: "3 claims are waiting for your decision" line and Manage tab count with screen-reader label; waiting 0 or null → no line | AC 2 |
| › super-admin: no My claims tab, note "Super-admin accounts cannot claim missions" | Assumption 10 |
| `src/ui/missions/MissionCard.test.tsx` › title as h3 with Vietnamese diacritics; reward "+50 points" with icon; "Due 24 Dec 2026"; "3 of 5 claimed" | AC 5 |
| › link: `target="_blank"`, `rel="noopener noreferrer"`, sr-only "(opens in a new tab)"; null link → no anchor | AC 1 |
| › not claimed: Done button and the hint "simap does not check the external site"; busy → disabled and "Sending…" | AC 1 |
| › pending: chip text "Pending" and icon, Withdraw button | AC 1, AC 5 |
| › past due / full / closed: reason as text, no Done button | AC 1 |
| › isMine: "Your mission", no Done | own mission |
| › empty description → no paragraph; long description → "Show more" button with `aria-expanded="false"` | empty/null |
| `src/ui/missions/MyClaimsView.test.tsx` › rows newest first as given; status chip text; note shown for approved and rejected; Withdraw only on pending; empty → "You have not claimed any mission yet"; Load more when hasMore | AC 1 |
| `src/ui/missions/ManageView.test.tsx` › New mission button; open mission → Edit, Close; closed → chip Closed, no Edit or Close, claims expander still shown; pendingCount 3 → "3 waiting"; Admin row of another creator → "Created by Trần Văn Bình"; empty → "You have not created a mission yet" | AC 2 |
| `src/ui/missions/MissionFormDialog.test.tsx` › create: every field labelled (title, description, link, reward, max claimants, due date `type="date"` with `min` today); cap summary; counter; field error rendered next to its field with `aria-invalid`; edit title "Edit mission" with initial values and the reward hint | AC 2, AC 5 |
| `src/ui/missions/MissionClaimsPanel.test.tsx` › each row has a checkbox labelled "Select <name>"; "Select all" checkbox; 0 selected → Approve and Reject disabled and the bar hidden; 2 selected → "2 selected" in `role="status"`; capped note at > 100; no pending → "No claims waiting" | AC 3, AC 5 |
| `src/ui/missions/DecideResult.test.tsx` › heading `tabIndex="-1"`; skipped table with caption, member and reason columns; role status vs alert; Dismiss button | AC 3 |

## Approach
1. **Nav and shell** (`src/lib/nav.ts`, `AppShellView.tsx`, `AppShell.tsx`, `shell.ts`, `icons.ts`).
   - Add the item as in the Files table. The filter in `navItemsFor` runs before the User home remap (lines 105–115),
     so the order logic is unchanged: `NAV_ITEMS.filter((i) => atLeastTier(tier, i.minTier) && (!i.needsPoints ||
     opts.pointsOn === true))`.
   - `configurationItemsFor` keeps calling `navItemsFor(tier)` (Configurations has no `needsPoints` child).
   - The gate state "unknown" maps to `on: false` (points-gate.tsx line 59), so the entry never flashes before the
     settings call answers. A `points_off` answer anywhere calls `markOff()`, which hides the entry at once.
   - No nav badge (Assumption 7).
2. **Copy** (`src/ui/copy/missions.ts`, `missionsCopy`): page title "Missions"; tabs "Open", "My claims", "Manage"; the
   waiting line and tab count label; empty, loading and error texts; card texts (reward, due, claimed, "Open link",
   "(opens in a new tab)", "Done", "Sending…", "Withdraw", the external-site hint, "Your mission", the reasons Closed /
   Full / Past due); status labels; form labels, hints and errors; the close confirm ("Members can no longer claim.
   Pending claims can still be decided."); decide texts (titles, note label and hint "Shown to the members in My
   claims.", total, budget line, selected count, cap note, result heading, skip reasons, fallback); refusal texts per
   code (Approach 4). Functions take numbers and return strings, as in `copy/points.ts`. Reuse
   `pointsCopy.tab.notEvaluated` and `apiErrorMessage` instead of copying them.
3. **API client** (`missions-api.ts`). Copy the `call` pattern of `points-member-api.ts` lines 77–126 (never throws;
   `ApiAccessError` → its code; other throw → `unavailable`; non-2xx → body `code` or `internal`) into a local helper.
   - The result type is `MissionsResult<T> = PointsMemberResult<T>` widened with `field?: MissionField` (read from the
     error body when it is a string among the five fields). Do not change `points-member-api.ts`.
   - Hand-written readers for `MissionListItem` (id, title, rewardPoints, status, takenCount, acceptsClaims, isMine,
     canManage, `myClaim` object or null, `pendingCount` number or null, `dueDate` string or null, `createdBy.id`),
     `MyClaim`, `PendingClaim` and `DecideReport`. A page with a bad item fails as a whole (`internal`).
   - Methods: `open(before?)`, `manage(before?)`, `myClaims(before?)`, `detail(id)`, `create(body)`, `edit(id, body)`,
     `close(id)`, `claim(id)`, `withdraw(id)`, `decide(id, body)`. Page size 20 (the server default), path ids
     `encodeURIComponent`.
   - No request id on any call. SIM-169 accepts none: decide is idempotent per claim (ref = claim id, re-send →
     `replay`), a second claim answers `already_claimed`, and close and withdraw are idempotent 200s.
4. **Refusal maps** (`missions-errors.ts`), in the `points-errors.ts` style (lines 5–64). Each returns `{ kind: "inline",
   text, field? } | { kind: "points-off" } | { kind: "reload", text }`:
   - `claimErrorAction`:
     - `mission_closed` → reload, "This mission is closed, full or past its due date. The list was refreshed."
     - `already_claimed` → reload, "You already claimed this mission."
     - `not_found` → reload, "This mission is no longer available."
     - `own_mission`, `no_linked_member`, `member_not_assignable` → inline with mission-specific copy.
   - `withdrawErrorAction`: `claim_not_pending` → reload, "This claim was already decided."; `not_found` → reload.
   - `formErrorAction`:
     - `invalid_mission` → inline at `field`.
     - `invalid_points` → inline at reward.
     - `grant_limit` → inline at reward with the cap.
     - `mission_closed` → reload, "This mission was closed; it can no longer be edited."
     - `not_found` → reload.
     - `not_allowed`, `no_linked_member`, `invalid_request` → inline.
   - `closeErrorAction`: `not_found` → reload; `not_allowed` → inline.
   - `settleDecide(result)` → `{ kind: "report" } | { kind: "error", text, field?: "note", written }`. `written` is false
     for a 4xx refusal and true for `status === null` or ≥ 500 (`submitOutcome` in `points/request-id.ts`). On written,
     the panel refreshes and keeps the selection.
   - Every map has `points_off` → points-off, and the default branch is `apiErrorMessage(code)` (covers `forbidden`,
     `unauthenticated`, `unavailable`, `internal` and any code SIM-169 adds later).
5. **Pure state** (`missions-state.ts`):
   - `MissionsTab = "open" | "claims" | "manage"`. `missionsTabsFor(tier, superAdmin)` (manage for Manager+; no claims
     for a super-admin). `resolveMissionsTab(values, tabs)` works like `portal-state.ts` lines 31–45. Also
     `missionsTabHref`, `tabId` and `panelId`.
   - `claimControl(item, today, superAdmin)` → `own | none | pending | status(ClaimStatus) | reason(closed | full |
     pastDue) | done`. The reason is for display only; the server's `acceptsClaims` decides whether Done is shown, and
     a 409 is trusted over the display.
   - `statusLabel(status)` → `{ text, icon }`.
   - `dueText`, `claimedText`, `rewardText` (reuse `amountText` / `formatPoints` from `points/history-format.ts`).
   - `isoDayUtc7(iso)` = `formatPointsDate(workDateUtc7(new Date(iso)))`, with "" for an invalid date.
   - Selection on `ReadonlySet<string>`: `toggle`, `selectAllIds(pending)` (cap `DECIDE_MAX_IDS`), `pruneSelection`.
   - `snapshotClaims(pending, ids)` and `decideSummary(report, snapshot)`. The heading counts done (replays included)
     of `requested`. The `over_budget` reason uses `report.remaining`. Tone alert when nothing is done. Same idea as
     `devices/bulk-result.ts` lines 8–50, with missions copy.
   - `today` is always passed in by the caller (`workDateUtc7(new Date())`), so the tests fix it.
6. **Form logic** (`mission-form.ts`):
   - `MissionDraft` holds strings for title, description, link, reward, maxClaimants and dueDate. `draftFrom(mission?)`
     gives the initial values.
   - `validateMissionDraft(draft, limits, today)`:
     1. Parse reward and max claimants with `/^[1-9]\d*$/` (an error for anything else).
     2. Check the reward against `limits.perGrantCap` when limits are loaded.
     3. Build the body and run SIM-169's `validateMissionCreate(body, today)` from `@/lib/validate/missions`, so the
        client and server rules cannot drift.
     4. Map `kind: "mission"` + `field`, and `kind: "points"`, to field errors.
   - `toCreateBody(draft)`.
   - `toEditBody(draft, mission)` sends only changed keys. `{}` means no request: the dialog just closes.
   - `descriptionLength` counts NFC code points for the "n/1000" counter, like `grant-form.ts` line 19.
7. **Paged hook** (`useMissionPages.ts`). Same as `usePointsHistory.ts` lines 27–76 (stale-answer guard,
   `appendUnique`, `moreErrorCode`), plus two things:
   - `refresh()` re-fetches the first page **without** going back to `loading`. On success it replaces the items and
     the cursor; on failure it keeps the rows and sets `errorCode` for an inline alert.
   - An `onFirstPage(value)` callback, which the page uses to read `waiting`.
   Every mutation calls `refresh()` (consult: reload rather than patch). Rows and focus stay in place.
8. **Member view** (`MissionCard`, `OpenMissionsTab`, `MyClaimsView`):
   - Cards, one column, `Card` with `min-h-control` buttons and `flex-wrap` rows. The h3 is the title. Then the reward,
     the due text, the claimed text and the description (`whitespace-pre-line`, `line-clamp-3` and a "Show more" toggle
     only when it is longer than 200 code points).
   - The link is an `<a>` styled as a tonal button, with `target="_blank" rel="noopener noreferrer"`, the
     `open_in_new` icon (aria-hidden) and an sr-only "(opens in a new tab)".
   - Done is a separate button; opening the link never claims (consult FE Q6). The control follows `claimControl`.
   - `OpenMissionsTab` keeps `busy: Set<id>` in state and a `busyRef` against double clicks. On success it refreshes.
     On reload actions it refreshes and shows the text. Inline actions show the text in the card. The outcome goes to
     one `aria-live="polite"` line ("Claim sent. Waiting for approval." / "Claim withdrawn.").
   - `MyClaimsTab` lists `MyClaim` rows. Each row has the title (h3), status chip, reward, "Claimed 9 Dec 2026", the
     decision date and note when present, and Withdraw on pending rows (same handler and busy rules). After a
     withdraw, both the My claims list and the page's open list refresh.
9. **Manage view** (`ManageView`, `MissionFormDialog`, `CloseMissionDialog`):
   - `ManageTab` uses `useMissionPages(api.manage)`. It is rendered only for Manager+ (tab hidden otherwise). The
     "New mission" button is hidden for a super-admin, with a note (SIM-169 Assumption 11: `no_linked_member`).
   - Each card shows the title (h3), status chip (Open / Closed, icon + text), "N waiting" (from `pendingCount`),
     "Created by …" when not `isMine`, and the reward, due date and claimed count. Open missions also get Edit and
     Close (`canManage`). Every mission with `pendingCount > 0` gets a "Review N claims" expander button with
     `aria-expanded` and `aria-controls`, so closed missions stay decidable.
   - `MissionFormDialog` is keyed by `mission?.id ?? "new"`, like the `GrantPointsDialog` remount (lines 86–110). On
     open, it loads `createPointsMemberApi(apiFetch).limits()` and shows "Up to N points per mission". While limits
     load, submit is disabled; `points_off` from limits → markOff and close.
     - Fields use `DialogField` / `DialogTextarea` from `EntityFormDialog.tsx` lines 154–230, with `scrollable`.
     - Each field error renders under its field with `aria-invalid` and `aria-describedby`.
     - The due date uses `type="date"` with `min={today}` and the hint "Last day to claim (UTC+7). Leave empty for no
       due date."
     - Edit shows the hint "A new reward applies to claims approved from now on."
     - A `busy` ref blocks double submit. Success closes the dialog, refreshes the manage and open lists, and announces
       "Mission created" / "Mission saved".
   - `CloseMissionDialog`: an `EntityFormDialog` with submit "Close mission" and the confirm text. On success it
     refreshes the lists.
10. **Claims and bulk decide** (`MissionClaimsPanel`, `DecideDialog`, `DecideResult`):
    - When expanded, the panel loads `api.detail(id)` (`useLoaded`) and lists `pendingClaims` oldest first. Each row is
      a native checkbox (44 px label target) labelled "Select <displayName>", plus the name and "Claimed <date>". A
      "Select all" checkbox (`selectAllIds`) shows the cap note when more than 100 are pending.
    - Once something is selected, an action bar shows "N selected" (`role="status"`), Approve, Reject and Clear. It
      wraps at 390 px, `sticky bottom-0` inside the panel, below z-10.
    - Approve or Reject opens `DecideDialog` with the summary "Approve 3 claims, +150 points total" (reward from the
      detail), the optional note (`DialogTextarea`, counter n/200, client check with `pointsReason` from
      `@/lib/validate/points` when not blank) and, for an approving Manager, the budget line from `limits()`
      (`limitsSummary` from `points/grant-form.ts` lines 76–90). Submit is disabled while in flight.
    - The submit flow:
      1. Take the snapshot.
      2. `api.decide(id, { decision, claimIds: [...selected], note })`.
      3. `settleDecide`.
      4. On a report: close the dialog, render `DecideResult` with focus on its heading (`tabIndex -1`, as
         `BulkResult`), reload the detail, `pruneSelection` (decided ids drop out; skipped ones stay selected for a
         retry), and refresh the manage list and the page's open list (for `waiting`).
      5. On an error: show it inline in the dialog. If `written`, also refresh.
    - `points_off` → `markOff()` **after** state is set, so the page swaps to the off state without a half-rendered
      panel (consult FE risk).
11. **Page** (`MissionsPage`, `MissionsView`, `page.tsx`):
    - `MissionsPage` = `<Suspense>` + `MissionsLoaded`, like `PortalPage.tsx` lines 23–67.
    - Gate `unknown` → skeleton (`aria-busy`). `off` → an off card. `on` → `MissionsView` with `TabBar` (`TabBar.tsx`
      lines 9–35; `count`/`countLabel` on Manage = `waiting`) and one `role="tabpanel"`.
    - The page owns the open-list hook (always mounted, source of `waiting`). The My claims and Manage hooks live in
      their panels and load when first shown.
    - Any list `errorCode === "points_off"` → `markOff()` in an effect (`PointsTab.tsx` lines 20–27).
    - Headings: h1 page, h2 per panel (sr-only when it repeats the tab), h3 per mission.
12. **Checks and manual run.** Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
    Manual (`pnpm dev` with points on, after `pnpm migrate`):
    - A Manager creates a mission with a link and a due date, edits the reward and sees the waiting count.
    - A User opens the link (new tab), clicks Done, sees Pending, withdraws, and sees Withdrawn with no Done.
    - A second User claims. The Manager approves two claims with a note, with one over budget (lower the budget in
      Configurations → Points), and sees the skip reason. The User sees Approved and the note in My claims.
    - The Manager closes the mission and the pending claim is still decidable.
    - Turn points off: the nav entry disappears and `/missions` shows the off state.
    - 390 px in devtools.
    Record the results in the impl-log.

Rules: R1 (ui imports `@/lib/*` and `src/ui/**` only; the page imports `@/ui`; checked by `pnpm check:layers`); R3 (no
config); R4 (nav badge, notifications and Ranking left out); R5 (tests above); D36 (copy only in `copy/missions.ts`,
plus `shell.ts` for the nav label); R6 and R7 are server rules. The UI hides controls only, and the API stays the
authority.

## Specialist input used
- **frontend-developer**
  - Adopted:
    - Nav via a `navItemsFor` option fed by `usePointsGate().on` in `ShellWithBadge` (unit-testable). It is generalised
      as `needsPoints` on the item.
    - Hidden while "unknown".
    - The `points-member-api` client pattern and its test style.
    - The `points-errors` style action maps with an `apiErrorMessage` fallback.
    - Pure `...View` components with markup tests.
    - `mission-form.ts`, edit remount by key, and the cap summary from `api.limits()`.
    - Reload after every mutation.
    - Per-row busy and an `aria-live` line.
    - Native labelled checkboxes, select all, "N selected", and buttons disabled with 0 selected or in flight.
    - Result panel with skipped names and reasons, kept until dismissed.
    - Text + icon status; "Past due" as text.
    - sr-only new-tab suffix; h1/h3 order.
    - Off state only after the gate resolves.
    - No nav badge (Q2).
    - Link and Done kept separate (Q6).
    - Closed missions decidable from Manage (Q7).
  - Changed:
    - DTO location: types come from SIM-169's `@/lib/points/missions`, not `src/lib/missions/` and not local copies
      (caller instruction).
    - Validation reuses SIM-169's `validateMissionCreate` instead of a parallel rule set.
    - Request ids: none, because SIM-169 rejected them (its plan "Rejected": requestId on create; decide is idempotent
      by claim id). Q3 is answered by the contract.
    - The due date is a UTC+7 calendar day (SIM-168/169), not the "org's timezone" (Q4).
    - Paging: a small `useMissionPages` with `refresh()` instead of one `useLoaded` for everything, because SIM-169
      splits the list into three paged routes.
- **ux-architect**
  - Adopted:
    - One page with tabs Open | My claims | Manage (Manage for Manager+).
    - Manager sees own missions, Admin all, "Created by" on Admin rows (Q2, matches SIM-169 `/manage`).
    - "Your mission" instead of Done.
    - Cards, not a table.
    - Reward / due / "N of M claimed".
    - "Show more" toggle.
    - Link button naming the new tab.
    - Done states and reasons as text.
    - The "simap does not check the external site" hint.
    - No confirm on Done (Q4).
    - My claims with note for approved and rejected (Q5).
    - Manage cards with status and waiting chips and a claims expander.
    - Create/edit dialog fields and hints (UTC+7 due date).
    - Reward-edit hint (Q7, matches SIM-169 Assumption 6).
    - Close confirm text.
    - One decide dialog with the note and total points (Q6).
    - Result panel with heading focus, status/alert, skipped table and reason map.
    - Skipped claims stay selected.
    - Empty, loading and error texts.
    - Off state.
    - The not-evaluated line (PTS-10).
    - Super-admin: no Done and no claims; Manage as Admin (Q9).
    - 390 px and a11y rules.
  - Changed:
    - Waiting count: on the page (Open line + Manage tab count), not in the nav (Q3). The ux default is conditional on
      "cheap through badges", and it is not: the shell would need a new missions call on every page.
    - "Sort missions with waiting claims first" is rejected. The Manage list is keyset-paged newest first by the server,
      so a client sort would only reorder the loaded page. The "N waiting" chip is the cue instead.
    - Skip-reason keys follow the SIM-169 codes (`not_pending`, `own_claim`, `member_not_assignable`, `over_budget`,
      `not_found`) instead of `already_decided`.

## Assumptions
1. **Contract from unmerged plans.**
   - The wire contract is the SIM-169 plan (`/home/user/simap-wt169/work/tickets/SIM-169/plan.md`, "API contract", and
     the types in `src/lib/points/missions.ts`). The field limits are those of the SIM-168 plan
     (`/home/user/simap-wt168/work/tickets/SIM-168/plan.md`): title 1–100, description ≤ 1,000, link `https` ≤ 2,048,
     reward 1–1000, max claimants 1–1000 (SIM-169), note 1–200 one line, due date a UTC+7 day ≥ today.
   - SIM-170 imports the shared types from `@/lib/points/missions` and the validator from `@/lib/validate/missions`, and
     redefines neither. It must branch from `main` after SIM-169 merges.
   - If merged names differ (for example the validator's `kind` values or a type name), the implementer follows the
     merged code and records it in the impl-log.
2. **SIM-169's open questions, and how the UI handles each default.**
   - **Q1, claimant notification on decision.** Default: a follow-up ticket. The UI notifies nobody. A claimant sees
     the decision and the note in My claims (and the Open card's chip), and the decide dialog's note hint says "Shown to
     the members in My claims." If Ming picks alternative A (notify in SIM-169), nothing in this plan changes, because
     the bell text belongs to that ticket. If Ming picks alternative B (no notification), nothing changes either.
   - **Q2, a User refused with 403 `forbidden` from the wrapper.** Default: yes. The UI never shows create, edit, close,
     decide or the Manage tab to tier `user`, so a User only meets this after a demotion mid-session. `apiFetch`
     re-mints once, and the remaining `forbidden` shows `apiErrorMessage("forbidden")` ("You don't have permission")
     inline. A non-creator Manager's 409 `not_allowed` shows "Only the creator or an Admin can change this mission."
     Under the alternative (422 `not_allowed` for a User), the same `not_allowed` map applies, so there is no plan
     change.
3. **No request ids** on missions calls (SIM-169 rejected them; Approach 3). Double clicks are blocked by busy refs and
   disabled buttons. A re-send after an unknown outcome is safe: a claim answers `already_claimed` (mapped to reload),
   and decide answers `replay: true` (counted as done).
4. **One claim ever per member per mission** (SIM-169 Assumption 4). After a withdraw or a rejection the card shows the
   status only, with no Done button.
5. **Display-only "past due" and "full".** The server's `acceptsClaims` and its 409 decide. The UI computes the reason
   text with `workDateUtc7(new Date())`, the same UTC+7 day as the server (D79).
6. **Page size 20** with "Load more" on every list (server default; the limit is 1–50). The claims panel gets all
   pending claims from the detail route (not paged by SIM-169); "Select all" is capped at `DECIDE_MAX_IDS` (100).
7. **No nav badge** for the waiting count (both consults' open question). The count shows on the page: a line on the Open
   tab and the Manage tab count. A nav badge is a follow-up if Ming wants it.
8. **Nav placement** right after My Portal, `minTier: "user"`, icon `flag` (ticket default). At 390 px a User's bottom bar
   has four entries.
9. **`/api/points/limits`** (tier manager) is reused for the reward cap in the form and the Manager budget line on
   Approve. A failed limits call leaves the cap check to the server (`grant_limit`).
10. **Super-admin (D86, memberless):** no Done, no My claims tab, no New mission (with notes). As Admin they can still
    edit, close and decide (SIM-169 Assumption 11).
11. **Hotspots:**
    - `src/lib/nav.ts`, `src/ui/copy/shell.ts`, `src/ui/AppShellView.tsx`, `src/ui/AppShell.tsx` and `src/lib/icons.ts`
      are shared shell files. No open ticket in IN_PROGRESS / REVIEW / DONE edits them today (SIM-167, DONE, is the
      listening slider; SIM-178, DONE, is decor). SIM-173 (BACKLOG) will add the Ranking link to this page later.
    - `src/ui/copy/api.ts` and `src/lib/api/error.ts` are changed by SIM-169 only; SIM-170 reads them.
12. Every user-facing string is English in copy files (D36). Names and titles are shown as stored (NFC, diacritics
    kept); no case folding or truncation beyond the CSS line clamp.
13. **D98 in the ticket's scope reference** is taken as a typo. D98 covers room chat grouping and avatars and adds no
    missions rule. If Ming meant another decision, it is a non-blocking copy or layout follow-up.

## Blocking questions
None. The open choices (nav badge, nav placement, Done confirm, decide dialog shape, sort order) have consultant or
ticket defaults applied as assumptions above. SIM-169's two questions do not change this plan under any answer
(Assumption 2).

## Split proposal
The estimate is about 3,500 changed lines (about 2,200 product, 1,300 tests), well over one cycle. Following the
SIM-169 precedent, there are three implement/review cycles on this one plan with no re-plan, each a commit on
`ticket/SIM-170`. Ming merges once at the end; the orchestrator may also open one PR per slice.

- **Slice A: shell, client and member side** (~1,500 lines).
  - Approach 1–5 and 7, the member part of 8, and 11, with the Open and My claims tabs (the Manage tab is hidden until
    slice B).
  - Files: nav, icons, shell, AppShell and AppShellView (+tests), `copy/missions.ts`, `missions-api` (all methods),
    `missions-errors`, `missions-state` (+tests), `useMissionPages`, `MissionsPage`, `MissionsView`, `MissionCard`,
    `OpenMissionsTab`, `MyClaimsView` (+tests), `index.ts`, `page.tsx`.
  - Covers AC 1, AC 4 (member codes and nav), AC 5 for these views, and the waiting line on Open (part of AC 2).
- **Slice B: manage, create, edit and close** (~1,000 lines).
  - Approach 6 and 9; the Manage tab with its count.
  - Files: `mission-form` (+test), `ManageView` (+test), `MissionFormDialog` (+test), `CloseMissionDialog`.
  - Covers AC 2 and the form and close codes of AC 4.
- **Slice C: bulk decide** (~1,000 lines).
  - Approach 10.
  - Files: `MissionClaimsPanel` (+test), `DecideDialog`, `DecideResult` (+test), and the decide parts of
    `missions-state` / `missions-errors` (+tests).
  - Covers AC 3 and the decide codes of AC 4.

If the orchestrator prefers the strict "plan the first slice only" rule, slices B and C become tickets SIM-170.2 and
SIM-170.3, and this plan's Approach 6, 9 and 10 are their plans.
