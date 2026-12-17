## Findings

Read-only consult for SIM-233. I read the ticket, PTS-15 (spec lines 3196-3240), MEM-01 (lines 594-617), and these files: `MembersView.tsx`, `MembersPage.tsx`, `GrantPointsDialog.tsx`, `grant-form.ts`, `request-id.ts` and `DeviceTable.tsx`.

1. **The Members page has no selection yet.**
   - `MembersView.tsx` is a pure view driven by `MembersViewProps`. `MembersPage.tsx` holds the dialog state as a `Dialog` union of `{kind, member}` and renders each dialog.
   - There is no selection state, no checkbox column and no bulk dialog.
   - `canManage` means Manager or above. `pointsOn` is `usePointsGate().on && canManage`, which includes Managers. SIM-233 needs a separate Admin-only flag: `atLeastTier(session.tier, "admin") && usePointsGate().on`. The D86 super-admin grant already maps to the admin tier through the session. Please check that.
2. **A selection pattern already exists.** `src/ui/devices/DeviceTable.tsx` has `DeviceSelection`, `SelectAll` and `RowCheckbox`, with an indeterminate header and per-row `aria-label`.
   - Its checkbox is `size-5` (20 px). The row checkbox has no wrapping label. That would fail the 44 px target rule here.
   - `src/ui/table.ts` has the shared TABLE_* classes. `min-h-control` is used elsewhere for 44 px label rows.
3. **The single grant dialog is reusable in part.**
   - `GrantPointsDialog.tsx` is a View plus an Inner component. `EntityFormDialog` provides `DialogField` and `DialogTextarea`.
   - `grant-form.ts` has `validateGrantForm(draft, limits)`, which checks amount, cap and reason. Admin limits have `remaining: null`, so the check works as is for bulk.
   - `request-id.ts` has `nextRequestId` and `submitOutcome`. A definite 2xx or 4xx answer gets a new id. An unknown outcome (network error or 5xx) keeps the same id, so a retry replays. This is the D168 rule and it fits "one request id per dialog submit".
   - A `busy` ref blocks double submit. Copy that.
   - `canGrantTo(m)` is the single-grant "active, not left, no removal pending" filter. Reuse it as the row-selectable rule. Also exclude the viewer's own row.
4. **"Select all" is the server's "all".**
   - The list is paginated (`hasMore`, `loadMore`). `p.items` is only the loaded page and filter.
   - So the "(N)" in "Give cookies to all active members (N)" cannot come from `items.length`. N has to come from SIM-232. Check whether SIM-232 returns a count, for example in the preview or the limits endpoint. If it doesn't, that is a gap.
   - Ticked ids and "all" are two different request shapes. Model the selection as `{mode: "ids", ids:Set} | {mode: "all"}`.
5. **Skip reasons.** Spec reasons are `self_grant`, `inactive` and `not_found`. The result panel must map each to readable English copy in `src/ui/copy/points.ts`.
   - The response gives skipped members as id plus reason. The dialog needs names. For ticked members, look names up in the loaded items by id. For "all", skipped members may not be loaded, so fall back to a generic label such as "Unknown member" (for `not_found`) unless SIM-232 returns names. Open question 2 covers this.
6. **A 422 `grant_limit` must show the cap error and grant nothing.** Keep the dialog open with the inline error. Also check `points_off` (409): mark the gate off and close, as `GrantInner` does.
7. **The `canManage` Actions column is unrelated.** The checkbox column should be its own leading column. It must be gated on the Admin-only flag, not on `canManage`.

## Recommendations

- **R-a (AC 1, 2).** Add a prop such as `bulk?: BulkControl` to `MembersViewProps`. `MembersPage` passes it only when the viewer is an Admin and points are on. When it is absent, render no column, bar or Select-all button.
  - Create `src/ui/members/member-selection.ts` as a pure module. It holds the selection state (ids or all), `isSelectable(m, selfId)`, toggle, and header state none/some/all.
  - The header checkbox only toggles the loaded, selectable rows. It must not be confused with Select all.
  - Unit-test: filter change, disabled rows (pending invitations are in a separate component and never get checkboxes, deactivated rows, left or removalPending rows, self), and the 1,000 cap on ticked ids. At the cap, disable further ticking and show a hint.
  - Clear or reconcile the selection when the filter or search changes. Prefer to keep ticked ids that are still loaded, and show the count honestly.
- **R-b (AC 1).** Render an action bar above the table:
  - "Give cookies (N)" appears when `mode == ids` and N is at least 1.
  - "Give cookies to all active members (N)" is always available to the Admin.
  - Wrap it in `flex flex-wrap` and use `Button` at full 44 px height (check `size` options; `sm` may be below 44 px). Add an `aria-live="polite"` count, or reuse the existing `role="status"` line.
- **R-c (AC 5, 390 px).**
  - The table is already `min-w-224` inside `overflow-x-auto`. Make the checkbox column sticky-left, or keep the bar outside the scroll area, so it stays reachable.
  - Row checkbox: `<label class="flex min-h-control min-w-11 items-center justify-center">` around an `size-5` input, with `aria-label` "Select {name}". That gives a 44 px target with a visual 20 px box.
  - Header checkbox: an sr-only label "Select all loaded active members".
  - Row actions already use `Button size="sm"`. Check that this is not a regression, but it is not SIM-233's job.
- **R-d (AC 3).** New `BulkGrantDialog` in `src/ui/points/`, with a View/Inner split like `GrantPointsDialog`:
  - Reuse `validateGrantForm` and its fields.
  - A confirm line from a `pointsCopy.bulk.confirm(amount, count, total)` function, computed live: "Give 5 cookies to 42 members, 210 cookies in total". Use plural helpers, so it also reads "1 member" and "1 cookie". Put it in `aria-describedby` of the submit button and in a polite live region.
  - Show it only once the amount is valid. For Select all, N is the server count (see Finding 4).
  - Generate the request id once per dialog open with `useRef`. Block double submit with a `busy` ref and `submitting` disabled. Use `nextRequestId` and `submitOutcome`. Send `requestId` as the idempotency key.
  - Skip the weekly "remaining" line. Use the Admin summary only.
- **R-e (AC 4).** After a 2xx, switch the same dialog to a result panel. It shows "Granted to N members" and a list of skipped members as name plus reason.
  - Mark the panel `role="status"` and move focus to its heading or the Close button. Use a single Close button and a `<ul>` for skipped members.
  - If skipped is empty, say so. Do not reload the list before Close, or call `members.reload()` on Close. The balance shown elsewhere may change.
  - The skip reason copy is in English in `points.ts` (D36). Suggested: `self_grant` "You can't give cookies to yourself", `inactive` "No longer an active member", `not_found` "Not found in this organization". Final wording is the implementer's.
  - Reason copy and error messages must never name the granter (D217), and the confirm line does not need to either.
- **R-f (tests).** Add vitest tests: selection state; amount and reason validation and the total; `renderToStaticMarkup` of the result panel with each skip reason; the 422 `grant_limit` inline error; Manager and User views have no `type="checkbox"` (as `DeviceTable.test.tsx` does); the double-submit and request-id reuse flow (copy the shape of `GrantPointsDialog.test.tsx` and `request-id.test.ts`).
- **R-g (layers, R1).** The bulk API client goes in `src/ui/points/points-member-api.ts`, or a sibling file, calling the SIM-232 route through `apiFetch`. Validators (the 1,000 cap, the amount) go in `src/lib/validate/points` only if SIM-232 hasn't already put them there. Reuse them. Do not re-implement.

## Risks

- SIM-232 is not merged. I did not find any bulk code (the grep for "bulk" in points code only hit `src/server/points/missions.ts`). The route path, request shape (`memberIds` vs `all: true`) and response shape (`granted`, `skipped[{id, reason}]`, optional `count` or names) are unconfirmed. Implement against SIM-232's `plan.md` and merged code, not against my guesses.
- The "(N)" count for Select all depends on the server, or on the user's loaded list being incomplete and wrong (Finding 4). If SIM-232 gives no count, the UI would show a wrong number. Resolve this before building.
- Selection may go stale: a member can be deactivated after the list loads. The server reports `inactive`, and the result panel handles it.
- Admin rows are included in "all" (spec OQ-292), apart from self. The wording is shown in the confirm count, so keep the count exact. Do not subtract Admins.
- A 1,000 cap on ticked ids is only meaningful if the page can load more than 1,000 members (it is paginated, so rarely reachable). Still enforce it, since the server would answer 422.
- 390 px: the table is wide. Test that the sticky checkbox column and the action bar don't hide Edit and other row actions.
- Touching `MembersPage.tsx` risks conflicts with other open work on the same file (the SIM-225 or SIM-226 PRs). Keep the diff small.

## Open questions

1. Which SIM-232 response gives the "all" count for the Select all button (preview endpoint, a count in the members list, or the limits call)? If none, should SIM-233 add a count field, or show "Give cookies to all active members" without N until confirm?
2. Does the SIM-232 skipped list include member names? If not, `not_found` and unloaded "all" members have no name to show. Is "Unknown member" acceptable?
3. Does Select all appear while a search or status filter is active, given it ignores the filter? Suggest showing it always, with helper text "applies to all active members, not just the filtered list" in the dialog.
4. What is the selection behaviour on filter or search change (keep ticks vs clear)? I suggest keeping the ticks and showing the total count, but a decision is needed.
5. Does the self row show a disabled checkbox (with a "You" hint) or no checkbox at all? The AC says "can't be ticked". I suggest a disabled checkbox with a sr-only reason for consistency.

Relevant files:
- /home/user/simap/work/tickets/SIM-233/ticket.md
- /home/user/simap/src/ui/members/MembersView.tsx
- /home/user/simap/src/ui/members/MembersPage.tsx
- /home/user/simap/src/ui/points/GrantPointsDialog.tsx
- /home/user/simap/src/ui/points/grant-form.ts
- /home/user/simap/src/ui/points/request-id.ts
- /home/user/simap/src/ui/devices/DeviceTable.tsx
- /home/user/simap/docs/spec-v1.md (PTS-15 at line 3196, MEM-01 at line 594)
