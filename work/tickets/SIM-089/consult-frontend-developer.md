# Consult — frontend-developer (SIM-089)

**SIM-089 consult: frontend and data flow for PRE-10 (read-only)**

I did not read the full spec section for PRE-10, so check the ticket's wording against it.

**Findings**
- The Online list is `src/ui/checkin/WhosHere.tsx`. It is pure and gets `WhosHereRow[]` from `whosHereRows()` in `src/lib/presence/whos-here.ts`. Each row is built from `RoomPresenceMember` in `src/lib/presence/types.ts` and has no status field. The right-hand cell already shows a dot plus the "present" text.
- The map "character tag" is not drawn on the canvas. The name tag is an HTML overlay, `NameTag` in `src/ui/roomlayout/SeatOverlay.tsx`. It is `aria-hidden`, positioned by `layoutTags` (`src/lib/sprites/tag-layout.ts`), and it has a dot marker.
- PRE-08 bubbles are also drawn in `SeatOverlay.tsx`. A status icon belongs with the tag, so it follows D80 zoom and non-overlap behaviour for free.
- Data flow, in `src/ui/checkin/CheckinPage.tsx`:
  - The `presence` room signal makes `useRoomEvents` call `poll.refreshNow()`. That runs `useRoomPresence`, which reads `GET /api/rooms/[id]/presence` (`src/server/presence/read.ts`). `usePresencePoll` is the PRE-06 fallback.
  - `members` is then passed to `seatPresenceMap`, `bubbleSeats`, `positionsBySeat` and `whosHereRows`. The status can ride on `RoomPresenceMember`. That gives both the map and the list a single source.
- The check-in view reads `my` from `useMyPresence` and `MyPresenceDto`.
- The picker has no obvious home yet. The floating `CheckinButton` is built in `useCheckinFlow.ts` and sits in `CheckinButtonSlot` in `CheckinView.tsx`. `CheckinSeatActions` belongs to the seat-detail panel, not to the member's own state.
- Server (`src/server/presence/presence.ts`):
  - **Same-day reopen:** `checkOut` only sets `checked_out_at`. A same-day re-check-in reuses the row through the reopen `UPDATE` at about line 152. The provider path (`applyProviderCheckIn`) and `end.ts` (day end) also touch the row. A "new check-in starts with none" rule therefore needs status reset in all four places, or the old status comes back.
  - **Seat moves:** `moveSeat` (line ~397) only sets `seat_id`, so a move keeps the status as the ticket wants.
  - **Signals:** `notifyRoom(..., "presence")` is already called after check-in, check-out and move. The status setter must call it too.
  - **Audit:** `checkOut` writes an audit row. The status setter must not, per the ticket.

**Recommendations**
1. **Picker placement** (AC1). Put a small `PresenceStatusPicker` in `src/ui/checkin/`, shown only while `my` is set and checked in to this room. Put it next to `CheckinButton`, or at the top of the side panel above the tabs. It is a segmented control or menu: four radio-style buttons plus "Clear", with `aria-pressed` or a radiogroup and a visible label. It is hidden or disabled when not checked in (the API 409 `not_checked_in` is the backstop). The state comes from a new `useMyStatus` hook, or an extension of `usePresenceMove`'s pattern. It calls a new route such as `PUT /api/me/presence/status` with `{status|null}` next to `src/app/api/me/presence/route.ts`, and then calls `myPresence.refresh`.
2. **Types and validation.** Add `PresenceStatus = "busy"|"meeting"|"lunch"|"focus"` in `src/lib/presence/`. Add the validator in `src/lib/validate/` and have it return 422 on unknown values. Add `status: PresenceStatus | null` to both `RoomPresenceMember` and `MyPresenceDto`. Add the SQL column (migration with CHECK, nullable) and select it in `read.ts` and `ACTIVE_COLUMNS` in `sql.ts`.
3. **Map.** Extend `NameTag` (via `seatPresenceMap` or a parallel `statusBySeat` map keyed by seat id) with a small pixel icon next to the dot. Use an inline SVG or a sprite, drawn with original art (D45), with `shape` differing per status (D98). Add screen-reader text. The tag is `aria-hidden` today, so either expose the status in the seat button's `aria-label` (`roomlayoutCopy`) or add an `sr-only` span. Reserve the icon width in `layoutTags` so the tag width and collision logic stay correct. Check it at all zoom levels. Put motion, if any, behind `motion-safe:`.
4. **Online list.** Add `status` to `WhosHereRow`. Render the icon and text (from `presenceCopy`) in `WhosHere`, by the name or in the right cell. Include it in the button `aria-label` or as visible text.
5. **Redraw key.** `memberKey` in `CheckinPage.tsx` (line 217) is `seatId|memberId`. A status-only change would not update the memoised `presence` or `bubbleText`, so the map would not redraw. Add the status to the key. Also add `status` to `positionsBySeat` if the walking sprite carries a tag.
6. **Server.**
   - Add a `setStatus` service in `presence.ts`: lock own member, `UPDATE presence ... where org_id, member_id, work_date=today and checked_out_at is null`, return 409 `not_checked_in` when no row matches, `notifyRoom`, no audit.
   - Set `status = null` in `checkOut`, in the reopen UPDATE, in the provider path and in `end.ts`.
   - Make read queries ignore the status of a checked-out or earlier-work-date row.
   - Auth stays in the wrapper only (R7).
7. **Copy.** `src/ui/copy/presence.ts`: labels, sr text, picker legend, error text.

**Tests**
- Unit: validator; `whosHereRows` and `WhosHere` rendering icon plus text for each status and none; `SeatOverlay` test for the icon and its sr text; picker component (choose, clear, hidden when not checked in); `memberKey` redraw on a status-only change.
- Service unit: set and clear; 409 when not checked in; kept on move; reset on re-check-in; ended at a previous work date.
- Route test: 409, 422, and no 401/403 after side effects.
- DB (`pnpm test:db`): org scoping; cleared on check-out, reopen and day end; the read does not return status for non-active rows. Also update `pnpm schema:check` if it lists columns.
- Update existing snapshots or fixtures that build `RoomPresenceMember` (`presence-api.test.ts`, `room-presence-state.test.ts`, `WhosHere.test.tsx`).

**Risks**
- The reopen/provider/day-end paths can leak a stale status (the biggest correctness risk).
- The `memberKey` omission means no map update.
- The always-visible tag layout can overflow narrow tags. Check truncation at 390 px and low zoom.
- Using `PUT` under `/api/me/presence/*` must follow the existing route patterns.
- Non-colour distinctness and a screen-reader label for an `aria-hidden` tag need an explicit solution.
- Migration is a High path, so plan approval is required. It must be expand-only: a nullable column, with the old image ignoring it.

**Open questions**
1. Should the picker sit beside the check-in button, or at the top of the side panel?
2. Should the status also show on the walking (PRE-09) character, or only on the seat tag? Walkers away from the seat have positions but the tag is seat-based.
3. Should a provider-sourced check-in (D93 provider) be allowed to set a status? Presumably not, and the ticket is silent.
4. Does the status icon replace or sit alongside the "present" dot on the tag?
5. Icon format: pixel sprites from the atlas, or inline SVG? Sprites need `pnpm sprites:pack`, which adds scope.
