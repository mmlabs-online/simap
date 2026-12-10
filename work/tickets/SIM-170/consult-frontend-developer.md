# Consult — frontend-developer (SIM-170)

SIM-170 consult (frontend). Not verified: SIM-169 wire shapes (not written), the missions section of docs/spec-v1.md, and the page-level components (src/ui/portal/PortalPage.tsx, ApprovalsView).

## Findings
- **Gate:** `PointsGateProvider` wraps the whole app in `AppShell.tsx`. `usePointsGate()` returns `{state, on, markOff, refresh}`. `on` is false while the state is "unknown" or "off". Dialogs and tabs call `markOff()` when a call answers `points_off`.
- **Nav today:**
  - `navItemsFor(tier)` in `src/lib/nav.ts` is a pure function of tier only. `AppShellView` renders rail items and gets badge counts through the `badges` and `badgeLabels` props.
  - `shellCopy.nav` is `satisfies Record<NavId, string>`, so a new NavId needs a label in `src/ui/copy/shell.ts`.
  - `shellCopy.badge.byNav` holds the optional screen-reader text for badges.
  - The Points nav item lives under Configurations and is Admin-only, so no existing gating by gate state exists in the nav.
  - Because `AppShellView` takes the session as a prop and `navItemsFor` has no gate input, hiding "Missions" while points are off needs a new parameter. `src/ui/AppShell.tsx` (`ShellWithBadge`) is where `usePointsGate().on` is read.
- **API client pattern** (`points-member-api.ts`):
  - `createXApi(fetcher: ApiFetch)` returns methods that never throw.
  - Result is `{ok:true,value,status} | {ok:false,code,status|null,...extras}`.
  - Responses are shape-checked with hand-written readers.
  - The error body's `code` is read, and anything else becomes `internal`.
  - `ApiAccessError` becomes `unauthenticated`, and any other thrown error becomes `unavailable`.
  - Tests inject a fake fetcher; see `points-member-api.test.ts`.
- **Request ids** (`request-id.ts`, D168): `submitOutcome` treats a 2xx as success, a 4xx as refused, and null/5xx as unknown. `nextRequestId` keeps the same id after an unknown outcome so a retry replays. `GrantInner` keeps the id in a `useRef`, uses a `busy` ref against double submit, and the wrapper remounts the dialog with `key={member.id}`.
- **Errors** (`points-errors.ts`): pure `xErrorAction(refusal)` maps a code to `{kind: inline | points-off | gone | reload}`. Unknown codes fall back to `apiErrorMessage(code)` in `copy/api.ts`. `points_off` is already there.
- **Dialogs:** `EntityFormDialog`, `DialogField`, `DialogTextarea`, `DialogSelect` and `DialogCheckbox` exist. Dialogs are split into a pure `...View` (props only) and a connected wrapper, which is what the tests render.
- **Data hooks:** `useLoaded(api.fn)` returns `{status,data,errorCode,reload}`. `usePointsHistory` handles paging. Pages (`configurations/points/page.tsx`) are one-line wrappers around an exported `@/ui` component.

## Recommendations
**Files (R1: ui imports lib only, pages import ui):**
- `src/ui/missions/missions-api.ts` (+test)
- `missions-errors.ts` (+test)
- `missions-state.ts` (pure helpers, +test)
- `MissionsPage.tsx` (connected)
- `MissionsView.tsx` (pure)
- `MissionCard.tsx`
- `MissionFormDialog.tsx`
- `MissionClaimsPanel.tsx`
- `mission-form.ts` (validation and `toInput`, +test)
- `src/ui/copy/missions.ts`
- `src/app/(app)/missions/page.tsx`
- Export `MissionsPage` from `@/ui`.
- Put shared DTO types in `src/lib/missions/` (SIM-169 will own them). If they are not merged yet, define the types locally and flag the dependency.

**Nav:**
- Add `missions` to `NavId` and `NAV_ITEMS`: `minTier: "user"`, icon "flag" or "task_alt", placed right after `portal` (default from the ticket).
- Add `shellCopy.nav.missions`.
- Change `navItemsFor(tier, opts?: {pointsOn?: boolean})` and filter `missions` out unless `pointsOn`. Pass the flag from `AppShellView` as a prop that `ShellWithBadge` fills with `usePointsGate().on`. Alternative: filter in `AppShellView` and leave `navItemsFor` untouched. The first option is unit-testable in `nav.test`.
- While the gate is "unknown" the entry is hidden, which avoids a flash.
- The waiting count can go in `badges.missions`. Fetching it needs a second call, so avoid adding a poll just for the badge. Keep the count on the page list only, as the ticket requires, and treat a nav badge as a follow-up.
- Page: if `!gate.on` after the gate resolves, render a "Points are not turned on" empty state. If any call returns `points_off`, call `markOff()` in an effect, like `PointsTab`.

**State and data:**
- One `useLoaded(api.list)` for the page. The list returns open missions, own claims, and for the creator or Admin the pending claims per mission plus the waiting count.
- After any mutation, reload the list. This is simpler and safer than patching, and the list is small.
- Show claim status as text plus an icon (Pending / Approved / Rejected / Withdrawn), never colour alone.
- Role split: members see claim controls. Creators and Admins see manage controls for missions they created. Admins see all. The server enforces this; the UI only hides controls. Use `session.tier` and the creator id from the DTO.

**Mutations:**
- All methods return `PointsMemberResult`-style results. Claim, withdraw, create, edit, close and decide each get a `requestId` (idempotency) only if SIM-169 accepts one. The ticket says re-sending bulk approve is harmless via the ledger ref, so bulk decide may not need an id. Confirm with SIM-169.
- Done and Withdraw are small inline buttons. Each keeps per-row `busy` state (a `Set<id>`) and an `aria-live="polite"` status line.
- Refusal map: `mission_closed` (closed, full or past due: show the message, then reload), `not_allowed` (inline), `not_found` (reload and say "no longer available"), `points_off` (markOff), `already_claimed` or similar. Name the codes only after SIM-169 settles them. Every code must also have a fallback via `apiErrorMessage`.

**Forms:**
- `mission-form.ts` holds `validateMissionForm(draft, limits)` and `toMissionInput`. Fields: title, description, link (https only, same rule as the server validator in `src/lib/validate/missions.ts`), reward (integer, at most the per-grant cap from `api.limits()`, reusing `/api/points/limits`), max claimants (empty means unlimited, or an integer of at least 1), due date (a date input; decide how the server interprets it, see open questions).
- Edit reuses the dialog with initial values. Remount it by `key={mission?.id ?? "new"}`. A request id per open, as in GrantInner.
- Show the cap summary like `limitsSummary`.

**Bulk decide:**
- Per mission, a pending-claims list with checkboxes (native `<input type=checkbox>`, each labelled with member name), a "Select all" checkbox, one shared note textarea (max length per the server), and Approve / Reject buttons disabled while the selection is empty or a request is in flight.
- Show "N selected" in an `aria-live` region.
- Result handling: the response has applied claims and skipped claims with reasons (budget skip, from SIM-169). Render a result panel listing "Applied N" and "Skipped N" with each skipped member name and reason text. Map reason codes to copy in `missions-errors.ts` (unknown code gives a generic fallback). Reload the list, keep the result panel visible until dismissed.
- Reject should ask for no extra confirm. Approve costs the approver's monthly budget, so show the remaining budget from `api.limits()` next to the Approve button if cheap; otherwise leave it out.

**Testability:**
- Pure tests: api client with a fake fetcher (success, each refusal code, malformed body, network failure, `ApiAccessError`); errors map; form validation; selection helpers; nav filtering with and without the gate.
- `renderToStaticMarkup` tests on the pure `...View` components, as the existing `*View.test.tsx` and `GrantPointsDialog.test.tsx` do: loading, error, empty, member view, creator view, waiting count, skip-reasons panel, link `target="_blank" rel="noopener noreferrer"`, and the labelled checkboxes.
- Keep the connected pieces thin: no logic outside the hooks and pure helpers.

**Accessibility and 390 px:**
- Single-column cards at 390 px with no horizontal scroll. Buttons use `min-h-control`. Dialogs reuse `EntityFormDialog` (already keyboard and focus managed).
- The page needs an h1 and each mission an h2 or h3. Due dates and status are text; overdue is "Past due", not just a red colour.
- The external link text should say it opens a new tab (visually hidden suffix).

## Risks
- SIM-169 contract drift (field names, codes, bulk result shape, whether requests carry ids). Writing the client against assumptions can force rework. Build the client's response readers from the SIM-169 plan once it exists and keep them in one file.
- `navItemsFor` is shared by AppShellView and tests, so a signature change touches `nav.test.ts` and the shell tests.
- Gate "unknown" on a direct visit to `/missions`: do not render the "off" state until the gate resolves.
- After a late `points_off` the dialogs close; make sure a mid-mutation `markOff` does not unmount before the result panel is shown.
- Double-submit on Done or bulk decide: use a busy ref plus disabled controls. A retry after an unknown outcome must not create a second claim. The server rejects a second pending claim, which the UI should treat as already done and reload.
- Due-date timezone: a date-only input compared against a server clock could make "past due" disagree with what the member saw.

## Open questions (with proposed default)
1. Where does the nav entry sit? Default: right after My Portal, minTier "user".
2. Does the nav show a waiting-count badge? Default: no, the count is on the page only. Follow-up for a badge.
3. Do mutating missions routes take a client request id? Default: only create and bulk decide if SIM-169 supports it; otherwise rely on server idempotence and per-row busy state.
4. Due date semantics (end of day, which timezone)? Default: send a `YYYY-MM-DD` string, treat it as the end of that day in the org's timezone as SIM-169 defines, and display it as the same string.
5. Does a rejected claim allow a new claim from the same member? Default: show the server's answer only; do not pre-block in the UI.
6. Can the Done button open the link in the same click? Default: the link is a separate anchor, Done is a separate button. No auto-claim on link click.
7. Do closed missions stay visible to creators (their claims stay decidable after close)? Default: show them in a collapsed "Closed" section for the creator and Admin only, with the pending claims still actionable.
8. Max note length and skip-reason codes: take them from SIM-169; the default is to reuse the reason limit from `grant-form.ts` until then.
