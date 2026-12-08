Status: READY

# Plan — SIM-089: Presence status on the map (busy, in a meeting, at lunch)

## Scope summary
`docs/spec-v1.md` **PRE-10 Presence status** (D156; Ming 2026-12-08, M-108), quoted:
- "While checked in (PRE-03), a member picks one status from a fixed list or clears it, from the check-in view:
  **Busy**, **In a meeting**, **At lunch**, **Focus**. No free text, no custom statuses, no calendar link. A member
  without an active check-in cannot set one: 409 `not_checked_in` (domain refusal, never 401/403 after the auth
  wrapper, R7); a status value outside the list is 422 (validator in `src/lib/validate/`)."
- "The status is stored on the member's presence row (Presence entity, D76): a forward-only expand migration (R2).
  It ends with the presence: cleared on check-out and when the check-in ends (PRE-05: a row of an earlier work date
  counts as ended, so no job is needed); a seat move (PRE-03) keeps it; a new check-in starts with none."
- "Every member of the org viewing the room sees the status as a small icon over the character (with the always-visible
  name tag, PRE-06, readable at every zoom like name tags, D80) and as icon + text beside the name in the Online list.
  Never shown by colour alone (D98); the icon has screen-reader text."
- "Changes reach other viewers through the presence room signal (D93) and the PRE-06 fallback poll."
- "Org-scoped (R6), display-only (D78): never in exports, search (DSH-02), the Dashboard or reports. Setting or
  clearing a status writes no audit row (amends SYS-03 "every change" for statuses, as D92 did for chat posts)."
- "Hand-slot props for statuses (VIS-02 P3, VIS-06) are not part of PRE-10; they stay a later candidate (§10)."

`work/decisions.md` D156: "a checked-in member picks one of four fixed statuses (Busy, In a meeting, At lunch, Focus)
or none; shown as an icon over their character and beside their name in the Online list, never by colour alone;
cleared on check-out, seat move keeps it, ended with the check-in (PRE-05). Stored on the presence row (migration,
High). Icon only ... Display-only (D78)."

Related rules used: PRE-03 (reopen same day, D81: "reopens that day's row with the new seat, source and time"),
PRE-05 ("a record whose work date is before "today" (UTC+7) counts as ended when read"; D82 system check-out), PRE-06
(D93 signal + 30–60 s fallback poll; name tags always visible, D80), D45 (original art), D36 (copy in `src/ui/copy/`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A checked-in member can pick one of the four statuses and clear it from the check-in view. | `PresenceStatusPicker.test.tsx` (four options, `aria-pressed` on the current one, pick calls `onPick(key)`, "Clear status" calls `onPick(null)`); `status.test.ts › showStatusPicker` (shown only while checked in to the shown room); `presence-api.test.ts › setStatus sends PUT /api/me/presence/status`; DB test "set, change and clear". Local run: check in, open the Online tab, pick each status, clear. |
| 2 | Without an active check-in the API refuses with 409 `not_checked_in`; an unknown status is 422 (validator in `src/lib/validate/`). No 401/403 after the auth wrapper (R7). | `validate/presence.test.ts › validateStatus`; `api/me/presence/status/route.test.ts` (409 passthrough, 422 `invalid_status` with the service not called, 400 bad body, 503 no pool, auth refusal before the body is read); DB test "no active check-in -> 409 not_checked_in". Reviewer reads `setPresenceStatus`: only 409 refusals, no 401/403 anywhere in the service or route body. |
| 3 | Other members viewing the room see the icon over the character and icon + text in the Online list within about a second (presence signal) or the PRE-06 fallback poll. | `setPresenceStatus` calls `notifyRoom(c, scope, roomId, "presence")` (reviewer reads the code: same call as check-in and move). `read.ts` returns `status` (DB test). `SeatOverlay.test.tsx` icon in tag; `WhosHere.test.tsx` icon + text; `CheckinPage` passes `statuses` keyed by a value key that includes the status (reviewer reads; Manual check below). |
| 4 | The status is gone after check-out and after the work date ends (earlier work date counts as ended); a seat move keeps it; a new check-in starts with none. | DB tests: "check-out clears", "reopen the same day starts with none", "move keeps it", "earlier work date: read omits it, set is 409, the next day's check-in starts with none", "D82 system end clears". |
| 5 | Org-scoped (R6), display-only (D78): not in exports, search, the Dashboard; no audit row. | DB tests "org scope" and "no audit row on set/clear" (audit count unchanged). Reviewer: `git grep -n "status_key"` hits only `db/migrations/<new>.sql`, `src/server/presence/{presence,read,sql,end}.ts`, `scripts/schema-check.mjs` and tests; no export, search, dashboard or report file changed. |
| 6 | Icon has screen-reader text; readable at every zoom like name tags (D80); reduced motion respected. | `SeatOverlay.test.tsx` (seat button `aria-label` ends with the status label; icon is in the screen-px tag, so zoom-independent); `WhosHere.test.tsx` (row `aria-label` includes the status, visible text label present); `StatusIcon.test.tsx` (four distinct shapes, `aria-hidden`). No animation is added (reviewer: no `animate-`/`transition` in new components except `motion-safe:`). `tag-layout.test.ts` proves the icon width is reserved so tags do not overlap. |

Manual (implementer records in impl-log; local run with `pnpm dev` and two browsers in one room): set each status in
browser A, see the icon on A's tag and icon + text in B's Online list within about a second; stop the stream
(DevTools offline for the events request) and confirm the fallback poll still updates; move seat (status stays);
check out and back in (status gone); 390 px width and min/max zoom (tag readable, no overlap).

## Ming verification after merge
- Production: `pnpm migrate` applies `20261208120000_presence_status.sql` cleanly on the shared Postgres during the
  release (Ming's release step); the previous image keeps running while it is applied.
- On a real phone (390 px): the picker in the Online tab and the tag icon read well next to colleagues' tags.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261208120000_presence_status.sql` | New: `alter table presence add column status_key text null` + CHECK on the four keys | AC2/AC4 storage (R2, expand only) | **Yes** (`db/migrations/**`, `**/*.sql`) |
| `scripts/schema-check.mjs` | After section 14 (l.1283-1373): checks that `status_key` is nullable, the four values are accepted, `'x'` is refused (23514 `presence_status_key_check`) | Tickets that change migrations run `pnpm schema:check` (loop.config Prepare) | No |
| `src/lib/presence/status.ts` | New: `PRESENCE_STATUSES = ["busy","meeting","lunch","focus"] as const`, `PresenceStatus`, `isPresenceStatus`, `statusBySeat(members)`, `statusKey(members)`, `showStatusPicker({ myRoomId, shownRoomId })`, `statusOutcome(result)` (pure, like `moveOutcome`) | Shared by api, server and ui (R1); pure logic first | No |
| `src/lib/presence/types.ts` | Add `status: PresenceStatus \| null` to `MyPresenceDto` (l.3-10) and `RoomPresenceMember` (l.18-25) | One source for map and list | No |
| `src/lib/presence/whos-here.ts` | `WhosHereRow.status`; copy `m.status` in `whosHereRows` (l.43-59) | Online list | No |
| `src/lib/validate/presence.ts` | Add `validateStatus(body)`: `{ status: <key> \| null }` only | AC2 validator in `src/lib/validate/` | No |
| `src/lib/sprites/tag-layout.ts` | `STATUS_W` constant; `tagWidth(text, extra = 0)`; `TagSeat.extra?: number` used for the full and short widths and the reserved slots (l.28-31, 82-91) | Reserve icon width so tags do not overlap (D80) | No |
| `src/lib/api/error.ts` | Add `"invalid_status"` to the code list (near l.71) | New 422 code | No |
| `src/server/presence/sql.ts` | Add `p.status_key` to `ACTIVE_COLUMNS` (l.15-16) | `MyPresenceDto.status` | No |
| `src/server/presence/presence.ts` | `ActiveRow.status_key` + `toDto` (l.56-73); `status_key = null` in the reopen UPDATE (l.152-153) and in `checkOut` (l.322-323); new `setPresenceStatus`; `Refusal` code list unchanged (`not_checked_in` exists) | AC1, AC2, AC4, no audit | No |
| `src/server/presence/end.ts` | `status_key = null` in `endWhere`'s UPDATE (l.40-41) | AC4 (D82 system end) | No |
| `src/server/presence/read.ts` | Select `p.status_key`, map to `status` (l.29-49) | AC3 | No |
| `src/app/api/me/presence/status/route.ts` | New: `PUT` with `withAuth({ tier: "user" })` | AC1, AC2 | No |
| `src/app/api/me/presence/status/route.test.ts` | New: route codes | AC2 | No |
| `src/ui/presence/StatusIcon.tsx` | New: original pixel-style inline SVG per key (`currentColor`, `shape-rendering="crispEdges"`, `aria-hidden`), distinct shapes | AC3, AC6 (D45, D98) | No |
| `src/ui/checkin/PresenceStatusPicker.tsx` | New: pure fieldset picker (props: `current`, `busy`, `errorCode`, `onPick`) | AC1 | No |
| `src/ui/checkin/usePresenceStatus.ts` | New: calls `api.setStatus`, applies via `statusOutcome`, one request at a time | AC1 | No |
| `src/ui/checkin/presence-api.ts` | Add `setStatus(status)` → `PUT /api/me/presence/status` (after l.69) | AC1 | No |
| `src/ui/checkin/WhosHere.tsx` | Status chip (icon + text) under the name line; status in the row `aria-label` (l.60-73) | AC3, AC6 | No |
| `src/ui/checkin/CheckinPage.tsx` | `statuses` memo keyed by `statusKey` (beside l.217-227, separate from `memberKey`); `presenceView.statuses`; render the picker above `WhosHere` in the `whosHere` slot (l.512-525) when `showStatusPicker`; refresh room presence after a successful set | AC1, AC3 | No |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps.statuses` (l.94-111); pass to `SeatOverlay` (l.515-524) | AC3 | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | `statuses` prop; `NameTag` renders `StatusIcon` after the dot; `extra: STATUS_W` in the `layoutTags` input (l.167-176); status label appended to the seat button `aria-label` (l.189-191) | AC3, AC6 | No |
| `src/ui/copy/presence.ts` | `status` block: labels per key, picker legend, "Clear status", hint, `focusLabel(name, code, status?)`, `statusError(code)` | D36 | No |
| `src/ui/copy/roomlayout.ts` | `presence.seatLabel(..., status?)` appends the status label (l.43-44) | AC6 | No |
| `src/ui/copy/api.ts` | `invalid_status` message (near l.81) | New code | No |
| `docs/spec-v1.md` | §4 Presence row (l.153): add "status (optional; one of four keys, PRE-10, D156; cleared when the presence ends)" | Spec is the source of truth; keep §4 in line with D156 | No |
| Tests (new or extended): `src/lib/presence/status.test.ts`, `src/lib/validate/presence.test.ts`, `src/lib/presence/whos-here.test.ts`, `src/lib/sprites/tag-layout.test.ts`, `src/ui/presence/StatusIcon.test.tsx`, `src/ui/checkin/PresenceStatusPicker.test.tsx`, `src/ui/checkin/WhosHere.test.tsx`, `src/ui/roomlayout/SeatOverlay.test.tsx`, `src/ui/checkin/presence-api.test.ts`, `src/server/presence/presence.db.test.ts` | See Tests | R5 | No |
| Type fixups only (add `status: null` to fixtures): `src/app/api/me/presence/route.test.ts`, `src/lib/checkin-popup.test.ts`, `src/lib/presence/move.test.ts`, `src/lib/presence/open-tags.test.ts`, `src/lib/presence/seat-presence.test.ts`, `src/server/realtime/positions.test.ts`, any other file `pnpm typecheck` flags for the new required field | Required field on the DTOs | No |

## Data model / migration
`db/migrations/20261208120000_presence_status.sql` (header comment in the style of `20261126150000_presence.sql`:
SIM-089, PRE-10, D156, expand-only, previous image never reads or writes the column):
```sql
alter table presence add column status_key text null;
alter table presence add constraint presence_status_key_check
  check (status_key is null or status_key in ('busy', 'meeting', 'lunch', 'focus'));
```
- Column `status_key text null`, no default (null = no status). Named `status_key`, not `status`, because the read
  queries join `members m`, which has its own `status` column.
- No index (always read with the existing active-row predicates).
- Adding a nullable column without default and a CHECK that every existing row (all null) passes is metadata-only plus
  one validation scan of `presence`; the table is small (one row per member per day).
- Downgrade: none (forward-only, D3). Rollback = deploy the previous image; it ignores the column. A later contract step
  is not needed.
- Deliberately **not** added now: a CHECK `status_key is null or checked_out_at is null`. It would make the previous
  image's check-out fail for a row whose status the new image set, during the rollout window (breaks expand-then-contract).
  Possible follow-up (contract migration) once this image is live.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/me/presence/status` | `{ "status": "busy" \| "meeting" \| "lunch" \| "focus" \| null }` (null clears; no other keys) | 200 `{ "presence": MyPresenceDto }` (now with `status`), `Cache-Control: no-store` | 200; 400 `invalid_request` (not JSON, not an object, missing or extra key); 422 `invalid_status` (value not one of the four keys or null, any type); 409 `not_checked_in` (no active check-in today, or no member row); 503 `unavailable`; 401/403 only from `withAuth` | `withAuth({ tier: "user" })`, own presence only (by token `sub` + `org`) |
| GET | `/api/me/presence` | unchanged | `presence` gains `status` | unchanged | unchanged |
| GET | `/api/rooms/[id]/presence` | unchanged | each `members[]` entry gains `status` | unchanged | unchanged |

Setting the same value again returns 200 (it rewrites the same value and signals again; harmless and idempotent for an
`apiFetch` re-send).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/presence.test.ts › validateStatus accepts the four keys and null` | AC1, AC2 |
| `src/lib/validate/presence.test.ts › validateStatus: "Busy", "away", "", 1, true, {} -> field status` | AC2 (422) |
| `src/lib/validate/presence.test.ts › validateStatus: non-object, array, missing key, extra key -> field body` | AC2 (400) |
| `src/lib/presence/status.test.ts › isPresenceStatus / PRESENCE_STATUSES has exactly four keys` | AC1 |
| `src/lib/presence/status.test.ts › statusBySeat maps seat id -> status and skips null; statusKey changes on a status-only change` | AC3 (redraw on status change) |
| `src/lib/presence/status.test.ts › showStatusPicker: true only when myRoomId equals shownRoomId (both non-null)` | AC1 |
| `src/lib/presence/status.test.ts › statusOutcome: ok -> apply; not_checked_in -> refreshMine + error; invalid_status / unavailable -> error only` | AC1, AC2 |
| `src/lib/presence/whos-here.test.ts › row carries the member's status (and null)` | AC3 |
| `src/lib/sprites/tag-layout.test.ts › tagWidth(text, STATUS_W) adds the icon width; a truncated tag keeps it` | AC6 |
| `src/lib/sprites/tag-layout.test.ts › two adjacent tags with status do not overlap` | AC6 (D80) |
| `src/app/api/me/presence/status/route.test.ts › 200 returns { presence } and calls setPresenceStatus with (scope, sub, status)` | AC1 |
| `src/app/api/me/presence/status/route.test.ts › null clears (service called with null)` | AC1 |
| `src/app/api/me/presence/status/route.test.ts › unknown value -> 422 invalid_status, service not called` | AC2 |
| `src/app/api/me/presence/status/route.test.ts › bad body / not JSON -> 400 invalid_request; no pool -> 503` | AC2 |
| `src/app/api/me/presence/status/route.test.ts › service 409 not_checked_in -> 409 not_checked_in` | AC2 |
| `src/app/api/me/presence/status/route.test.ts › no bearer -> 401 from withAuth, body not read, service not called` | AC2 (R7) |
| `src/ui/checkin/presence-api.test.ts › setStatus sends PUT /api/me/presence/status with { status } and reads { presence }` | AC1 |
| `src/ui/presence/StatusIcon.test.tsx › each key renders a different svg shape, aria-hidden, currentColor only` | AC6 (D98) |
| `src/ui/checkin/PresenceStatusPicker.test.tsx › four options with visible labels; aria-pressed on the current one` | AC1 |
| `src/ui/checkin/PresenceStatusPicker.test.tsx › clicking an option calls onPick(key); Clear status shown only when set and calls onPick(null)` | AC1 |
| `src/ui/checkin/PresenceStatusPicker.test.tsx › busy disables the buttons; errorCode shows role=alert text` | AC1 |
| `src/ui/checkin/WhosHere.test.tsx › a row with a status shows icon + text and the aria-label includes the status; null shows neither` | AC3, AC6 |
| `src/ui/roomlayout/SeatOverlay.test.tsx › a present seat with a status renders the icon inside its tag (data-status-icon=key)` | AC3 |
| `src/ui/roomlayout/SeatOverlay.test.tsx › the seat button aria-label ends with the status label; no status -> label unchanged` | AC6 |
| `src/ui/roomlayout/SeatOverlay.test.tsx › an away seat or a seat without a tag shows no icon` | AC3 |
| `src/server/presence/presence.db.test.ts › status (PRE-10): set, change and clear; GET me and the room read return it` | AC1, AC3 |
| `src/server/presence/presence.db.test.ts › status: no active check-in -> 409 not_checked_in; a caller with no member row -> 409` | AC2 |
| `src/server/presence/presence.db.test.ts › status: set and clear write no audit row` | AC5 |
| `src/server/presence/presence.db.test.ts › status: check-out clears status_key; set after check-out -> 409` | AC4 |
| `src/server/presence/presence.db.test.ts › status: reopen the same day starts with none` | AC4 |
| `src/server/presence/presence.db.test.ts › status: move seat keeps it` | AC4 |
| `src/server/presence/presence.db.test.ts › status: earlier work date: next day the read omits it, set is 409, a new check-in starts with none` | AC4 (PRE-05) |
| `src/server/presence/presence.db.test.ts › status: D82 system end (releaseSeat) clears status_key` | AC4 |
| `src/server/presence/presence.db.test.ts › status: org scope: org B with the same sub cannot set or see org A's status` | AC5 (R6) |
| `scripts/schema-check.mjs › 14 presence.status_key nullable; four values accepted; 'x' refused (23514 presence_status_key_check)` | Migration |

## Approach
1. **Migration** (R2): write the SQL above; run `pnpm migrate`, `pnpm migrate:smoke`, `pnpm schema:check` locally
   (`docker compose -f compose.dev.yml up -d`); extend `schema-check.mjs` section 14.
2. **lib** (R1, pure): `src/lib/presence/status.ts`, `validateStatus` in `src/lib/validate/presence.ts` (returns
   `{ ok:false, field:"body" }` for shape errors, `field:"status"` for a bad value, as `validatePixelLookV2` does for
   `/api/me/look`), DTO fields, `whosHereRows`, `tagWidth`/`layoutTags` extra width, `invalid_status` code.
3. **Server** (`import "server-only"` stays first):
   - `ACTIVE_COLUMNS` + `ActiveRow` + `toDto` carry `status_key` -> `status`.
   - `setPresenceStatus(db, scope, sub, status, now = new Date())` in `presence.ts`, inside `inTx`: lock the member row
     `for no key update` by `(org_id, sub)` (missing -> `Abort(409, "not_checked_in")`); then
     `update presence p set status_key = $4, updated_at = now() from seats s where p.org_id = $1 and p.member_id = $2
     and s.org_id = p.org_id and s.id = p.seat_id and ${activeWhere("$3")} returning s.room_id` (bound `$4`, today =
     `workDateUtc7(now)`); no row -> 409 `not_checked_in`; `notifyRoom(c, scope, roomId, "presence")`; return
     `toDto(loadActive(...))`. **No `writeAudit`** (PRE-10 amends SYS-03).
   - Clear on end of presence: add `status_key = null` to the reopen UPDATE in `writeCheckIn`, the `checkOut` UPDATE and
     `endWhere` (D82). The provider path only inserts (default null), and `moveSeat` only sets `seat_id` (keeps it).
     Earlier work dates need nothing: every read and the setter use `activeWhere` (today only).
   - `read.ts`: select and map `status`.
   - R6: every query uses `orgQuery` with `org_id = $1` and repeats `org_id` on joins. R7: the route returns 401/403
     only via `withAuth`; the service refuses only with 409.
4. **Route** `src/app/api/me/presence/status/route.ts`: `PUT` = `readJson` (400) -> `validateStatus` (400/422) ->
   `getPool` (503) -> `setPresenceStatus` -> `apiError(r.status, r.code)` or `{ presence }` with `no-store`. Same shape
   as `src/app/api/me/presence/route.ts` PATCH.
5. **UI**:
   - `StatusIcon` (`src/ui/presence/`): 16-unit grid of rects/paths, `currentColor`, original art (D45). Shapes, all
     different silhouettes (D98): Busy = no-entry (ring with a horizontal bar); In a meeting = two heads and shoulders;
     At lunch = fork and knife (not a cup, to stay distinct from the PRE-11 coffee emote); Focus = headphones.
   - Map: `NameTag` gets `status?: PresenceStatus`; renders `<StatusIcon className="size-3 shrink-0" data-status-icon>`
     after the dot, before the name; the tag stays `aria-hidden`. `layoutTags` input sets `extra: STATUS_W` (12 px icon
     + 4 px gap = 16) for seats with a status, so placement and truncation stay correct. The screen-reader text goes
     into the seat button's `aria-label` via `roomlayoutCopy.presence.seatLabel(..., statusLabel)`. Tags are screen px,
     so the icon is readable at every zoom like the tag (D80). Icon placement follows wherever the tag is drawn today.
   - Online list: under the name line add a caption chip `<StatusIcon/> <span>{label}</span>` (wraps to its own line
     at 390 px, the "Checked-in" marker stays); extend `presenceCopy.focusLabel(name, code, statusLabel?)` so the
     row's `aria-label` announces it.
   - Picker: `PresenceStatusPicker` = `<fieldset>` with visible `<legend>` "Your status", four toggle buttons (icon +
     label, `aria-pressed`, `min-h-control`, 2×2 grid below `sm`, one row above) and a "Clear status" button when one
     is set; `role="alert"` error line via `presenceCopy.statusError(code)`. Rendered at the top of the Online tab
     (inside the `whosHere` slot in `CheckinPage`, above `WhosHere`) only when `showStatusPicker({ myRoomId: my?.roomId,
     shownRoomId: roomId })`. `usePresenceStatus({ api, apply: myPresence.apply, refreshMine: myPresence.refresh,
     refreshRoom: poll.refreshNow })`: one request at a time, non-optimistic (buttons disabled while busy), on success
     `apply(presence)` and `refreshRoom()` so the own tag and list update even without the stream.
   - Redraw: `CheckinPage` builds `statuses = useMemo(() => members ? statusBySeat(members) : undefined, [statusKey])`.
     `memberKey` stays as is, so a status change does not re-read positions; `presence`/`bubbleText` memos unchanged.
   - No animation is added; nothing to gate for reduced motion.
   - All strings in `src/ui/copy/` (D36; `no-literals.test.ts`, `copy.test.ts`).
6. **Docs**: §4 Presence row gains the optional status.
7. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; locally
   `pnpm test:db` and `pnpm schema:check`; manual two-browser check (see table).

## Specialist input used
- frontend-developer: adopted — status on `RoomPresenceMember`/`MyPresenceDto` as the single source; icon inside
  `NameTag` with width reserved in `layoutTags`; sr text in the seat button label; clear status in reopen, check-out
  and `end.ts` (the stale-status risk); `notifyRoom` in the setter; no audit; redraw key. Adapted — separate
  `statusKey`/`statuses` memo instead of adding the status to `memberKey` (that key also re-reads positions). Provider
  path needs no change (it only inserts; it never reopens, `presence.ts` l.286-294). Answers to its open questions:
  Q1 Online tab (UX pick); Q2 the icon follows the name tag wherever it is drawn; Q3 the provider never sets a status,
  but a member checked in by the provider can set one (the spec says any active check-in); Q4 alongside the dot;
  Q5 inline SVG, no atlas change (`sprites:pack` stays out).
- ux-architect: adopted — picker in the Online tab, exact labels, shape-distinct icons with `currentColor`, shared
  `StatusIcon`, keys in `src/lib`, status in the row `aria-label`, chip that can wrap at 390 px, `role="alert"` errors,
  no animation. Adapted — inline fieldset of toggle buttons instead of a popover (no focus trap or Esc handling needed,
  fewer lines); icon inside the tag instead of a separate round badge (same reserved width, no new layer to stack).
  Rejected for this ticket — a shared stacking function for tag/emote/bubble (that is SIM-090's layout choice; PRE-11
  says "layout: plan choice"); optimistic set with rollback (non-optimistic is simpler and the call is quick).

## Assumptions
- The picker is shown only while the member is checked in to the **shown** room (`my.roomId === roomId`); the status
  itself is per presence row, so it also shows if they view another room. Ming can move it beside the Check out button
  in plan review if he prefers.
- The icon rides on the always-visible name tag. Where no tag is drawn today (e.g. a character walking away from the
  seat under PRE-09), the map shows no icon; the Online list still shows icon + text.
- Super-admin without a member row (D86) gets 409 `not_checked_in`, as positions do (`src/server/positions/positions.ts`
  l.129-138).
- Rollout window: if the previous image checks out and reopens a row whose status the new image set, the old reopen
  does not clear `status_key`. Accepted (seconds-long window during a deploy, display-only data).
- Size: about 350–450 product lines plus tests; kept as one slice because the schema, API and UI are only useful
  together. If review finds it too big, split as: (a) migration + server + route, (b) UI.
- Hotspots: no other ticket is IN_PROGRESS, REVIEW or DONE (`work/backlog.md`). SIM-090 (PRE-11 emotes, BACKLOG) will
  also edit `SeatOverlay.tsx`, `tag-layout.ts` and `CheckinPage.tsx`; expect a rebase there.

## Blocking questions
None.

## Split proposal
None (fallback split in Assumptions).
