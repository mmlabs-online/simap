## Findings

1. The members list IS paginated. The ticket's risk note says it isn't. `useMembers` loads by cursor, and `MembersView` has a "Load more" button (`hasMore`). `MemberListResponse` is `{items, nextCursor, groups}` and has no total. Two things follow:
   - Ticked rows can only come from loaded pages.
   - The "(N)" in "Give cookies to all active members (N)" has no data source today.
2. The session has no own member id. `src/lib/session.ts` `Session` carries only `tier`, `email`, `displayName`, `orgId` and `superAdmin`. "The granting Admin's own row can't be ticked" therefore needs one of two things:
   - An own-member id exposed to the client.
   - A match on email, which is fragile because the email can be null, hidden or differently cased.
   A D86 super-admin has no member row (`superAdmin: true`), so there is no row to hide for them.
3. The tier gate already exists in `MembersPage`:
   - `canManage` (manager or above).
   - `pointsOn = usePointsGate().on && canManage`.
   - `atLeastTier(session.tier, "admin")` for Admin-only actions.
   The Admin-only bulk gate is `pointsOn && atLeastTier(session.tier, "admin")`. This is UI gating only. The server stays the authority, and `members.tier` is never used for authorization (D127).
4. Reusable pieces:
   - `grant-form.ts`: `validateGrantForm(draft, limits)` already checks the cap and reason. For an Admin `remaining` is null, so only the cap and the whole-number check apply. Also `toGrantInput`, `REASON_MAX`, `reasonLength` and `canGrantTo(m)` (active, `leftOrgAt === null`, `!removalPending`). `canGrantTo` is exactly the "selectable" predicate.
   - `GrantPointsDialogView` is single-member and has `DialogField` and `DialogTextarea` in `EntityFormDialog`. A bulk dialog should be a sibling in `src/ui/points/`, for example `BulkGrantDialog.tsx` plus a pure `bulk-grant-state.ts`. It should copy the structure: a pure View, an Inner component holding state, and an `api.limits()` call for `perGrantCap`.
   - `request-id.ts`: `submitOutcome` and `nextRequestId` implement D168. Keep the id on a 5xx or network error so a retry replays. Rotate it after a 2xx or 4xx.
   - `usePointsGate().markOff` handles `points_off`.
5. Grid and table: rows live in `MemberRow` inside `<table className="w-full min-w-224">` in a scroll container. Add a leading `<th>` and `<td>` checkbox column, shown only when bulk is allowed. The select-all header checkbox applies to loaded and selectable rows only, which is not the same as the server "all".
6. The status line `<p role="status">` fed by `notice` already exists for the post-submit announcement.
7. `PendingInvitations` is a separate list, so it gets no checkboxes anyway. Deactivated rows appear only under the status filter. Deactivated, `leftOrgAt` and `removalPending` rows are unticked via `canGrantTo`.

## Recommendations

- **N for "all" (AC 1, scope).** Pick one source for N, and decide it before planning:
  - (a) Preferred: SIM-232 adds `activeCount` to the bulk preview or `/api/points/limits`, or the members list returns `total`. This is a cheap count, excludes the caller and respects R6.
  - (b) Fallback: show "all active members" without a count, and put the real count in the confirm line using the dry-run-free `granted` count after submit. This weakens the AC "shows recipient count and total before confirming".
  If SIM-232 is already planned, add the count there. Otherwise this ticket needs a small API addition, which R4 treats as out of scope.
- **Selection model (AC 2).** Use a pure `bulk-selection-state.ts` with `selected: Set<string>` and `mode: "ids" | "all"`.
  - Toggle a row only if `canGrantTo(m)` and it isn't self.
  - The header checkbox toggles the loaded selectable rows.
  - A separate "Give cookies to all active members (N)" button sets `mode: "all"` and sends `all: true`.
  - Drop any id that disappears after a reload.
  - Keep ticks across search and filter changes only if the ids are kept, and state this. Otherwise clear them on a query change, which is simpler and less surprising.
  - Cap ticked ids at 1,000. Disable further ticks and show a hint at the limit.
- **Self row (AC 2).** Add an own-member id to the session or a `GET /api/members/me` field (best), then disable that checkbox with an aria-label such as "You can't give cookies to yourself". The server already skips `self_grant` and drops self from `all`, so the UI guard is a nicety only. Say so in the plan.
- **Dialog (AC 3).**
  - Fields: amount (numeric text) and reason textarea with the n/200 counter.
  - Confirm line: `pointsCopy.bulk.confirm(amount, count, total)`, for example "Give 5 cookies to 42 members, 210 cookies in total". Use singular and plural: "1 member", "1 cookie".
  - Show the line only once the amount validates. Compute the total with plain multiplication. With 1,000 recipients and a cap of at most about 100,000 this is at most about 1e8, which is a safe integer, but guard with `Number.isSafeInteger`.
  - For `all` mode with a count, show "all N active members".
- **Double click (AC 3).** Use the same `busy` ref plus `submitting` disabled pattern as `GrantInner`, with one `requestId` ref per dialog mount (fresh `crypto.randomUUID()`). After a 4xx or success rotate it. After an unknown outcome keep it, and say "Try again" so a replay is idempotent. A key remount per open gives a fresh id.
- **Result (AC 4).** After a 2xx, replace the form with a result view:
  - "Granted N" and a list of skipped `{id, reason}`.
  - Resolve names from the loaded items. Fall back to a generic "Unknown member" for ids not loaded, which matters in `all` mode.
  - Map reasons: `self_grant` "That is you", `inactive` "No longer active", `not_found` "Not found in this organization", `not_allowed` "Already granted by someone else".
  - Reload the list on close, announce the outcome via `notice`, and use `role="status"` or `aria-live="polite"` in the dialog.
  - A 422 `grant_limit` stays on the form as an inline error ("max N per grant"). Nothing is granted and the request id rotates, since 4xx counts as `refused`. Add `grant_limit` to `apiErrorMessage` or `points-errors.ts` if missing. Also handle 409 `points_off` with `markOff()` and close, and 422 `not_allowed` with a generic error.
- **A11y (AC 5).**
  - Use native `<input type="checkbox">` with `aria-label` "Select {name}", a visible focus ring, and a 44 px hit area (wrap in a `min-h-11 min-w-11` label).
  - The selection bar is a sticky region with `role="region"` and `aria-label`, and announces the count changes politely.
  - At 390 px the table already scrolls horizontally, so make the bar `fixed` or `sticky bottom` and wrap its buttons.
  - Restore focus to the opener when the dialog closes.
  - Dialog is `EntityFormDialog`, which already gives modal semantics.
- **Copy (AC 5).** Add `pointsCopy.bulk` in `src/ui/copy/points.ts` with:
  - bar and select-all labels
  - dialog title and fields
  - confirm line
  - result lines
  - reason map
  - checkbox labels
  - hint for the 1,000 limit
  Keep "cookies" wording per PTS-11 and English per D36. Also check whether the existing `grant.pointsLabel` says "Points". If so, the bulk dialog must use the cookie label.
- **API client.** Add `bulkGrant(input)` to `points-member-api.ts` (or a new `points-bulk-api.ts`) returning `{granted, skipped}`. The response type should come from SIM-232's `src/lib/` type, so the UI imports no server code (R1).
- **Tests (Vitest).**
  - Unit: selection state (disabled rows, self, the 1,000 limit, a reload dropping ids, filter change) and `validate` plus total and pluralization.
  - View: render tests like `MembersView.test.tsx` for no checkboxes as Manager or User, and for the points-off state.
  - Dialog: double submit sends one request, retry after a network error reuses the id, and skip rendering with a name fallback.

## Risks

- **Hard dependency on SIM-232's response and any count field.** If the shape differs, rework the client and view.
- **Select all versus visible rows.** An Admin who has a filter or search active may assume "all" means filtered. Copy must say "all active members", and the bar must appear even with a filter. It is also unclear whether the bar should show with 0 ticks, so decide that explicitly.
- **Ticking with no total (finding 1).** Without a count source the AC "shows recipient count and total" can't be met for `all`.
- **Stale ticks.** A member deactivated since load comes back as an `inactive` skip. That is the intended path, and the result view must not treat it as an error.
- **Large result lists.** Up to 1,000 skipped ids. Cap the visible list (for example the first 50, then "and N more") to stay readable.
- **Identity.** If the self row can't be identified, an Admin could tick themselves and get a harmless `self_grant` skip. This is only cosmetic.
- **Double click versus a re-opened dialog.** A reopened dialog gets a new id, so an accidental second gift is possible. A confirm step plus the explicit total line mitigates this.
- Mixing `isAdmin` (a display hint) for gating would break D127. Use `session.tier`.

## Open questions

1. Where does N for "Give cookies to all active members (N)" come from: a new count in SIM-232, or in this ticket? Should it exclude the caller?
2. How does the client learn its own member id, or should the self checkbox simply be left tickable and rely on the server skip?
3. Should the selection survive a search or filter change, or clear on change? Is the select-all header checkbox "loaded rows only", and is a "Select all" bar action also needed?
4. Does `pointsCopy.grant.pointsLabel` say "Points" or "Cookies"?
5. Is a super-admin (no member row, D86) shown the bulk UI? The server allows it.
6. Should 'Give cookies (N)' show when N is 0, or only with at least one tick?

Files read: /home/user/simap/work/tickets/SIM-233/ticket.md, /home/user/simap/work/tickets/SIM-232/ticket.md, /home/user/simap/docs/spec-v1.md (PTS-15, around line 3196), /home/user/simap/src/ui/points/GrantPointsDialog.tsx, /home/user/simap/src/ui/points/grant-form.ts, /home/user/simap/src/ui/points/request-id.ts, /home/user/simap/src/ui/members/MembersView.tsx, /home/user/simap/src/ui/members/MembersPage.tsx, /home/user/simap/src/ui/members/useMembers.ts, /home/user/simap/src/lib/members/types.ts, /home/user/simap/src/lib/session.ts.
