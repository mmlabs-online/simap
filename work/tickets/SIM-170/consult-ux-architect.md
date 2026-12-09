# Consult — ux-architect (SIM-170)

## Findings
- Missions API (SIM-169) is not merged and no client/DTO exists yet. UI work must code against an agreed contract. Pin it in the SIM-170 plan: list returns open missions, own claims and, for creator/Admin, pending claims per mission plus a waiting count. Bulk decide returns per-claim `done[]` and `skipped[{id, code}]`, like the devices BulkReport.
- Nav: `src/lib/nav.ts` is a static `NAV_ITEMS` list filtered by tier only. `AppShellView` renders `navItemsFor(tier)` with `shellCopy.nav[item.id]` labels and a `badges` prop per NavId. It has no points-gate awareness. The gate (`usePointsGate()` in `src/ui/points/points-gate.tsx`) is a client context and `AppShellView` is presentational, so the "hidden while points are off" filter needs a new `hiddenIds`/`pointsOn` input to the shell. The container that wraps it must supply it. `NavId` needs `"missions"`, and a `shellCopy.nav.missions` label plus an icon (e.g. `flag` or `target`; check the `IconName` set).
- The waiting count can reuse the existing `badges`/`badgeLabels` mechanism (`badgeLabels.missions` = "N claims waiting"). The spec only says the count is shown "on the list", so the nav badge is optional.
- The gate is `unknown` until `GET /api/points/settings` answers. The page must treat `unknown` as loading, not as off (as `PointsTab` and `PortalPage` do), and call `markOff()` on any `points_off` response.
- Reusable pieces:
  - `EntityFormDialog`, `DialogField` and `DialogTextarea` (src/ui/EntityFormDialog.tsx).
  - `GrantPointsDialog` shows the pattern for a view/container split, an idempotent request id, a `points-off` action and an inline error.
  - `points-errors.ts` shows the pattern for mapping error codes to actions.
  - Devices bulk: `BulkActionBar`, `BulkResult` (skipped table with caption, `role=status/alert`, heading focus) and `bulk-result.ts` (snapshot of names before the action, a code-to-reason map).
  - `Card`, `Button` (variants tonal/text, size sm) and `table.ts` (TABLE_HEAD/CELL/ROW).
- Copy goes in `src/ui/copy/missions.ts`. Refusal codes go through `apiErrorMessage` (`src/ui/copy/api.ts`). SIM-169 adds `mission_closed` there; check it also adds the skip-reason codes.
- Spec PTS-06 constraints: title 1-100, description ≤1000, link https only, reward within the creator's per-grant cap, optional max claimants and due date, claims decidable after close, no delete, and no per-claim notification. PTS-08 puts a Ranking link on the Missions list, which belongs to SIM-173.

## Recommendations
**Information architecture (one page, `/missions`)**
- Everyone sees "Open missions" and "My claims" sections. Manager+ also sees a "Manage" section: a "New mission" button and, per mission, Edit, Close and a pending-claims panel.
- Use an in-page tab/segmented control "Open | My claims | Manage" (Manage only for Manager+). Plain links or buttons with `aria-current` work. Sections stacked on one page also work, but tabs keep 390 px short.
- Manager vs Admin: a Manager sees and manages only their own missions. An Admin sees all missions in "Manage" and can decide any claim (SIM-169 rule). Show "Created by <name>" on Admin rows.
- The creator does not get a Done button on their own mission (API refuses it). Show the text "Your mission" instead.
- Nav: a `missions` item, `minTier: "user"`, placed right after `portal` (the ticket default), hidden when the gate is not `on`. Super-admin accounts: check whether they are members; if not, do not offer claims.

**List layout**
- Use cards, not a table, so 390 px works with no horizontal scroll: title (h3), reward ("+50 points", text plus icon), due date ("Due 24 Dec", or "Overdue" as text), a "N of M claimed" line, a truncated description with a "Show more" toggle, and a link button "Open link" with `target=_blank rel="noopener noreferrer"` and an accessible name that says it opens in a new tab.
- Member Done states, shown with text plus an icon, never colour alone:
  - not yet claimed: **Done** enabled.
  - pending: a "Pending" chip plus **Withdraw**.
  - approved, rejected or withdrawn: a status chip, and a note when rejected.
  - closed, full or past due: Done is disabled with the reason as text.
- "Done" should confirm lightly. Show a one-line hint "simap does not check the external site" near the button. An inline confirm is optional; a double click must not create a second claim (the API is unique per member, so treat 409 as already claimed and reload).
- My claims: a list sorted newest first, each with the mission title, status chip, date and note. Withdraw appears only on pending claims.
- Manage list: each mission is a card with a status chip (open/closed), a waiting-count chip ("3 waiting"), Edit, Close and an expander for claims. Sort missions with waiting claims first.

**Create/edit dialog**
- Use `EntityFormDialog` with these fields: title, description (with counter, like the grant reason), link (https hint), reward (numeric; show the creator's per-grant cap from the existing `api.limits()`), max claimants (optional) and due date (`type="date"`, UTC+7 end of day; say so in the hint).
- Validate client-side in `src/lib/validate/missions.ts` if SIM-169 exports it, otherwise a local pure `mission-form.ts` with tests.
- Edit: if claims exist, warn that a reward change affects only future approvals (confirm with SIM-169). Close: a confirm dialog ("Members can no longer claim. Pending claims can still be decided.").
- Errors inline: `not_allowed`, `grant_limit` (per_grant cap, reusing `grantErrorAction`), `invalid_request`, `not_found` (mission gone, reload), `points_off` (markOff and close).

**Bulk decide flow**
- Per mission, an expander "N pending claims" lists claim rows, each with a checkbox labelled "Select <member name>", name, claim date and a member-visible note field if any. Add a "Select all pending" checkbox for the mission.
- When at least one is selected, show a `BulkActionBar`-style bar (sticky at the bottom on mobile, above the bottom nav, z below 10): "3 selected", a Note input (optional, max length from the API), **Approve**, **Reject** and Clear.
- Approve opens no extra dialog, but Reject and Approve both show an inline confirm with the total points ("Approve 3 claims, +150 points") and a note. A single dialog with a note textarea, the summary and the two buttons is simpler and gives one place for the note. Recommended: Approve/Reject buttons open one `EntityFormDialog` "Approve 3 claims" with the optional note and the point total.
- Result: reuse `BulkResult` shape. Heading "Approved 2 of 3 claims" with focus moved to the heading (`tabIndex -1`), `role=status`, or `role=alert` when nothing was done. A skipped table (member, reason). Reason map: over budget -> "Over your monthly budget (N points left)", `already_decided`/`not_pending` -> "Already decided or withdrawn", `not_found` -> "Not found", and a fallback. Skipped claims stay selected/listed so the creator can retry. Refresh the list after every response, including errors that may have written.
- Send a stable request id per submit (as the grant dialog does), though the API is idempotent per claim.
- Keep the selection in state by claim id; clear the selection of decided claims only.

**Empty/error/loading states**
- Loading: skeleton or "Loading missions…" with `aria-busy`.
- Empty: member "No open missions right now"; My claims "You have not claimed any mission yet"; Manage "You have not created a mission yet" with a New mission button; no pending claims "No claims waiting".
- Gate off: `/missions` shows "Points are turned off" (no data) and the nav entry disappears. Mid-session `points_off` calls `markOff()`.
- List error: inline alert with Retry. Refusal 401/403 are handled by `apiFetch`.
- Every refusal code gets a message in `missions.ts`: `mission_closed` ("This mission is closed, full or past its due date. The list was reloaded."), `not_allowed`, `not_found`, `points_off`, `grant_limit`, `invalid_request`, plus the generic fallback.

**390 px and a11y**
- Cards stack one column; buttons wrap with `min-h-control`; the bulk bar wraps; the skipped table sits in `overflow-x-auto` (as `BulkResult` does) or becomes a list at narrow width.
- Dialogs are native (`EntityFormDialog`), full width on mobile. Checkbox touch targets ≥ 44 px.
- Status: text label plus icon, never colour only. Announce results and count changes via `role=status`. Focus returns to the trigger after a dialog closes and to the result heading after a bulk action. Headings: h1 page, h2 sections, h3 mission titles. Labels on every input, and the link button's name says "opens in a new tab".

**Tests (R5)**
- API client with a fake fetcher, a pure view-state module (status label, Done enabled/disabled reason), a bulk summary mapper, the mission form validator, view markup tests (renderToStaticMarkup, as the existing `*View.test.tsx` do), and a nav test (hidden when off, tier rules).

## Risks
- Contract drift with SIM-169 (field names, skip codes, whether the list includes a creator's name, whether a `limits`/cap endpoint exists for missions). Build against the merged SIM-169, or freeze the DTO in a plan note first.
- The nav gate requires changing the shell container and `AppShellView` props; make sure existing nav and shell tests still pass and that `unknown` does not flash the entry (default hidden until `on`).
- R1: UI may import only from `@/lib` and `ui`; the DTO types must live in `src/lib/missions/*` (or `src/lib/points`), not `src/server`.
- A late 401/403 on bulk decide could make `apiFetch` re-send; the API is idempotent per claim, so it is safe, but the UI should not assume the first response is the only one.
- A past-due mission is still shown as open until the server says otherwise; compute "Overdue" only for display and trust the server's 409.
- Dates: due date is UTC+7 (D35 convention); a browser in another time zone could show the wrong day. Use the app's existing UTC+7 date helper.
- Points data privacy (PTS-10): do not show arrival times or ranking on this page; the "Points are for fun and never used to evaluate work" line should be reused.

## Open questions (with proposed default)
1. Nav placement: after My Portal (ticket default). Keep.
2. Does a Manager see other Managers' missions in Manage? Default: no, only their own; Admin sees all.
3. Should the Missions nav entry carry the waiting-count badge? Default: yes for creators/Admins, since it is cheap through `badges`; if it needs an extra request on every page, then no and the count appears only on the page.
4. Is Done confirmed before sending? Default: no confirm (the claim is reversible by withdraw), with the "simap does not check the external site" hint.
5. Is the note on a decision shown to the claimant in My claims? Default: yes, shown for approved and rejected claims.
6. Approve/Reject in one shared dialog or two? Default: one dialog opened from the action bar, with the note and total points.
7. Can a creator edit the reward after claims exist? Default: allowed, applies to later approvals only; confirm with SIM-169.
8. Does a closed mission stay visible to members with their claims? Default: it leaves "Open" but their claim stays in "My claims"; creators see closed missions with pending claims in Manage until all are decided.
9. Super-admin accounts: default is no Done button and no claims; they see Manage only as Admin (D86), with a note.

Files read: /home/user/simap-wt170/src/lib/nav.ts, /home/user/simap-wt170/src/ui/AppShellView.tsx, /home/user/simap-wt170/src/ui/points/points-gate.tsx, /home/user/simap-wt170/src/ui/points/GrantPointsDialog.tsx, /home/user/simap-wt170/src/ui/points/points-errors.ts, /home/user/simap-wt170/src/ui/devices/BulkResult.tsx, /home/user/simap-wt170/src/ui/devices/BulkActionBar.tsx, /home/user/simap-wt170/src/ui/devices/bulk-result.ts, /home/user/simap-wt170/docs/spec-v1.md (PTS-03 to PTS-10).
