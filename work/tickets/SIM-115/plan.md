Status: READY

High path: none of the files below match a High path in `.claude/loop.config.md` (all edits are under `src/ui/**`; no `src/server/**`, no SQL, no config). Gate none. No server or API change (so the `security-ai-generated-code-auditor` trigger does not fire).

Planner decisions on the two open consult questions (no blocking question; Ming can override both in the batch approval round, see `## Assumptions` A1 and A2):
1. Manager and Admin **do** see "Request this seat" and "Cancel request" on the check-in panel, as well as "Manage seat" (PRE-01 L1014-1015 "for Manager and Admin, the same plus a "Manage seat" link", D108 (5), REG-01 "any signed-in user with a linked member"; the server already accepts it). The Rooms page `seatButtons` stays Users-only.
2. The caller's pending request id comes from the **client**: `GET /api/requests/mine?limit=100` (existing endpoint, max page) is read when a seat panel opens, and the idempotent `POST /api/requests` response fills any gap. No `SeatDto` field and no `/mine` filter.

# Plan — SIM-115: Check-in seat panel: request and cancel in place, "Manage seat" for Manager+

## Scope summary
`docs/spec-v1.md`:
- SEA-05 L356-358: "Any user opens a seat's detail: code, room, status, occupant, primary device, secondary devices with their owners, group/project tags. For a User, device details at the seat follow DEV-12 ..."
- SEA-05 L360: "Actions in the panel show only to roles allowed to use them."
- SEA-05 L361-363: "... The check-in panel never says "open in room page"."
- SEA-05 L364-367: "Check-in panel actions, in place: on an empty seat, "Request this seat" (REG-01); on a seat where the caller has a pending request, "Cancel request" (D24). For Manager and Admin the check-in panel adds a "Manage seat" link to `/rooms/<room code>?seat=<seat code>`; assign / remove occupant (SEA-03), tags (SEA-04) and "cannot seat" (SEA-01) are not on the check-in panel and stay on the room detail."
- REG-01 L723-730: "(any signed-in user with a linked member) ... use "Request this seat" in the seat panel (SEA-05, D108); they can cancel their own pending request for that seat there too (D24). A second identical pending request (same seat and member) creates nothing new. A request for an occupied seat is refused."
- PRE-01 L1013-1015: "Clicking a seat opens the full seat detail with actions in place (SEA-05): for a User, request an empty seat and cancel their own pending request; for Manager and Admin, the same plus a "Manage seat" link to `/rooms/<code>?seat=<code>`."

`work/decisions.md` D108 (L115): "(1) ... clicking a seat opens the full SEA-05 detail with "Request this seat" (REG-01) and "Cancel request" in place, no "open in room page" link ... (5) On the check-in view, Manager/Admin get the full detail plus a "Manage seat" link to `/rooms/<code>?seat=<code>`; no assign/tag actions there." D24 (L31): "Requesters can cancel pending requests". D21: requests in any room; D23: for themselves only.

Spec conflict (flagged, not blocking): REG-02 L737 "Manager+ assign directly without a request (SEA-03). Only Users go through the approval flow." reads as if Manager+ cannot request. PRE-01, SEA-05, REG-01 and D108 (newer, 2026-12-03) say the panel offers the same request/cancel to every tier, and the ticket AC2 says "any member can request". This plan follows PRE-01/D108 (see A1).

Current state:
- AC1 is already met in code: `CheckinPage.tsx:404-424` mounts the shared `SeatDetailPanel` (`src/ui/seats/SeatDetailPanel.tsx`), the same body as Rooms, fed by the tier-aware seat API. This ticket pins it with a test, no body change.
- The only panel action today is the "Open in room details" `<Link>` (`CheckinPage.tsx:413-422`, `detailHref` at `:257`, copy `checkinCopy.openInRoom` at `src/ui/copy/checkin.ts:9`, no other user). There is no request or cancel wiring on check-in.
- `POST /api/requests` (`src/app/api/requests/route.ts:12-28`) is `{ tier: "user" }` (minimum tier, so Manager/Admin pass) and returns 201 new / 200 duplicate with the request DTO (incl. `id`); `createRequest` has no role check (`src/server/requests/requests.ts`, only `no_linked_member` at :122). `POST /api/requests/:id/cancel` likewise. `GET /api/requests/mine` returns all statuses newest first, `limit` up to `REQUEST_LIMITS.maxLimit` = 100 (`src/lib/validate/request-query.ts:27-35`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Check-in seat panel shows the same detail as the room detail panel (SEA-05, DEV-12 for Users) | Code read: `CheckinPage.tsx` still passes the `panelView(...)` result to the shared `SeatDetailPanel` (no check-in-only body). `src/ui/checkin/CheckinSeatActions.test.tsx › renders inside SeatDetailPanel with the SEA-05 body` (code, room, status, occupant, devices, tags rendered alongside the actions). Local run: same seat opened at `/checkin?room=X&seat=Y` and (as Manager) `/rooms/X?seat=Y` shows the same fields. |
| 2 | On an empty seat any member can request it; own pending request shows "Cancel request"; errors (occupied, duplicate) show inline | Unit: `src/ui/checkin/checkin-seat-actions.test.ts › checkinSeatButtons` (tier × seat state table), `› settleRequest` (201, 200 duplicate, `seat_taken`, `seat_cannot_seat`, `room_disabled`, `no_linked_member`, `not_found`, auth codes), `› settleCancel`, `› pendingRequestFor`. RTL: `CheckinSeatActions.test.tsx` (Request for User/Manager/Admin on empty seat; Cancel when pending; `role="alert"` error; `role="status"` duplicate info). Local run as User and Manager: request, see "Request sent..."; request again from another tab, see "You already requested this seat."; cancel, see "Request cancelled.". |
| 3 | Users see no link to `/rooms`; Manager and Admin see "Manage seat" → `/rooms/<room>?seat=<seat>` | RTL: `CheckinSeatActions.test.tsx › user sees no link`, `› manager and admin see Manage seat with encoded href`. Unit: `checkin-seat-actions.test.ts › manageSeatHref` (encoding of both parts). Grep: `openInRoom` no longer in `src/`. Local run as each tier. |
| 4 | After a request or cancel the panel and the map refresh without a page reload | Unit: `settleRequest` / `settleCancel` return `refresh: true` for success and for state-changing refusals, `false` for auth codes and `invalid_request`. Code read: `useCheckinSeatRequest` calls the passed `refresh` (= `useRoomSeats().refresh` + `map.reload()`) and re-reads pending when `refresh` is true. Local run: after request, button flips to "Cancel request" without reload; after an Admin assigns the seat in another tab and the User clicks Request, the error shows and the panel and map show the occupant. |
| 5 | Keyboard and screen reader labels on every action | RTL: `CheckinSeatActions.test.tsx › accessible names` (`Request seat A-12`, `Cancel request for seat A-12`, `Manage seat A-12`), `› busy uses aria-disabled and ignores clicks`. Local run: Tab through the panel at desktop and 390 px; the primary button keeps focus when its label flips. |

## Ming verification after merge
None. (The manual tier check at desktop and 390 px in the ticket's Test plan is a local run, done by the implementer and reviewer.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/checkin/checkin-seat-actions.ts` (new) | Pure helpers: `PendingLookup` type, `pendingRequestFor`, `checkinSeatButtons`, `manageSeatHref`, `settleRequest`, `settleCancel` (see Approach 1) | Pure logic first; decides the buttons per tier and seat state and the outcome of each write | no |
| `src/ui/checkin/checkin-seat-actions.test.ts` (new) | Unit tests for the helpers | R5 | no |
| `src/ui/checkin/useCheckinSeatRequest.ts` (new) | Thin hook: pending lookup per open seat, busy guard, notice/info, `focusSignal`, `request(seat)`, `cancel(requestId)` | Wires the writes for check-in without mounting the Rooms `useSeatActions`/`SeatActions` bundle | no |
| `src/ui/checkin/CheckinSeatActions.tsx` (new) | Panel actions: inline notice/info, one primary button (Request or Cancel), "Manage seat" link for Manager+ only | Check-in-only actions; assign/tags/cannot-seat/delete/release cannot render here | no |
| `src/ui/checkin/CheckinSeatActions.test.tsx` (new) | RTL tests per tier and state | R5, AC1-3, AC5 | no |
| `src/ui/checkin/CheckinPage.tsx` | Create `requestsApi`; destructure `refresh` from `useRoomSeats`; call `useCheckinSeatRequest`; replace the `actions` `<Link>` (`:413-422`) with `<CheckinSeatActions>`; pass `focusSignal`; drop `detailHref` (`:256-257`) and the now-unused `Link` / `roomDetailHref` imports (`:4`, `:13`) | Mount the new actions; remove "Open in room details" | no |
| `src/ui/copy/checkin.ts` | Remove `openInRoom`; add `seatActions` strings (Approach 4) | D36 copy; old link removed | no |

The implementer must not touch files outside this list without recording why in impl-log. Not touched on purpose: `src/ui/seats/seat-actions.ts`, `SeatActions.tsx`, `useSeatActions.ts`, `SeatDetailPanel.tsx` (Rooms unchanged, R4), `src/lib/seats/types.ts` and all of `src/server/**` (decision 2).

## Data model / migration
None.

## API contract
None (existing `POST /api/requests`, `POST /api/requests/:id/cancel`, `GET /api/requests/mine` used as they are).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `checkin-seat-actions.test.ts › checkinSeatButtons` | Table for tier `user`/`manager`/`admin`/`null` × seat: empty; occupied by someone else; own seat (`mine: true`); cannot-seat; room disabled; pending `ready` with id; pending `ready` null; pending `loading`; pending `error`. Expect: `request` only on empty, not cannot-seat, room enabled, lookup not loading, no pending id, tier not null (all three tiers); `cancel` = the pending id whenever lookup is `ready` with an id (also on an occupied seat); `manage` only for manager/admin; tier null gives nothing |
| `checkin-seat-actions.test.ts › pendingRequestFor` | Picks the `pending` item for the seat id; ignores approved/rejected/cancelled items for the same seat and pending items for other seats; empty list gives null |
| `checkin-seat-actions.test.ts › manageSeatHref` | `/rooms/B2?seat=B2-03`; codes with space, `&`, `#` and Vietnamese diacritics are encoded in both parts; `.`/`..` room code gives null (from `roomDetailHref`) |
| `checkin-seat-actions.test.ts › settleRequest` | 201 → `pending: id`, info `requestSent`, `refresh: true`; 200 duplicate → `pending: id`, info `requestDuplicate` (not an error); 200 whose DTO is not `pending` → `pending: null` and refetch; `seat_taken`, `seat_cannot_seat`, `room_disabled` → inline `apiErrorMessage`, `refresh: true`; `no_linked_member` → message, `refresh: false`; `not_found` → `closePanel: true`; `unauthenticated`/`forbidden`/`member_deactivated`/`org_required`/`invalid_request` → message, `refresh: false` |
| `checkin-seat-actions.test.ts › settleCancel` | `cancelled` → info `requestsCopy.mine.cancelled`, `pending: null`, `refresh: true`; `approved`/`rejected` → info `alreadyDecided(...)`, `refresh: true`; `not_found` → error, `refresh: true`; auth codes and `invalid_request` → error, `refresh: false` |
| `CheckinSeatActions.test.tsx › user` | Empty seat: button named "Request seat A-12"; no element with role `link`; pending: "Cancel request for seat A-12" and no Request button |
| `CheckinSeatActions.test.tsx › manager and admin` | Request (empty) and "Manage seat" link with `href="/rooms/B2?seat=B2-03"`; on their own occupied seat and on an occupied seat: no Assign, Replace, Release, Remove, Tags, Mark/Clear cannot seat, Delete text (`seatsCopy.actions.*`) |
| `CheckinSeatActions.test.tsx › notices` | Error text in `role="alert"`, info in `role="status"`; both render with `seat: null` (detail loading) |
| `CheckinSeatActions.test.tsx › busy uses aria-disabled and ignores clicks` | `aria-disabled="true"`, `onRequest`/`onCancel` not called while busy |
| `CheckinSeatActions.test.tsx › renders inside SeatDetailPanel with the SEA-05 body` | Mount `SeatDetailPanel` with a ready view and `actions={<CheckinSeatActions .../>}`: heading, status, occupant and a device row show next to the actions (AC1 pin) |

## Approach
1. **Pure helpers** in `src/ui/checkin/checkin-seat-actions.ts` (ui layer, imports `@/lib/requests/types`, `@/lib/seats/types`, `@/lib/tier`, `@/lib/nav`, `../copy/*`, `../seats/seat-actions` for `requestResult`/`actionOutcome`, `../requests/requests-state` for `cancelOutcome`, `../requests/requests-api` types; R1 met):
   - `type PendingLookup = { status: "loading" } | { status: "ready"; requestId: string | null } | { status: "error" }`.
   - `pendingRequestFor(items: readonly RequestDto[], seatId: string): string | null`.
   - `checkinSeatButtons(tier, seat: SeatDto, pending: PendingLookup, roomDisabled: boolean): { request: boolean; cancel: string | null; manage: boolean }` with the rules in Tests to write. A `pending` `error` shows Request (the server is idempotent and returns the existing pending request, so Cancel appears after one click).
   - `manageSeatHref(roomCode, seatCode): string | null` = `roomDetailHref(roomCode)` + `?seat=${encodeURIComponent(seatCode)}` (same as today's `CheckinPage.tsx:416`).
   - `settleRequest(r: RequestsResult<RequestCreateResult>)` → `{ pending: string | null | "unknown"; notice: string | null; info: string | null; refresh: boolean; closePanel: boolean }`. Reuse `actionOutcome("request", requestResult(r))` for message/info/closePanel; set `refresh: true` on success too (AC4; the map/seat may be stale) and keep `actionOutcome`'s `reload` on failure. On success `pending` = `r.value.request.status === "pending" ? r.value.request.id : "unknown"` ("unknown" = re-read `/mine`).
   - `settleCancel(r: RequestsResult<RequestDto>)` → same shape, from `cancelOutcome(r)` (tone `status` → info, `error` → notice, `reload` → `refresh`); on success `pending: null`.
2. **Hook** `useCheckinSeatRequest({ requestsApi: Pick<RequestsApi, "create" | "cancel" | "mine">, seatId: string | null, refresh: () => Promise<void>, onGone: () => void })`:
   - On `seatId` change: clear notice/info; if non-null, set `loading` and call `requestsApi.mine(undefined, REQUEST_LIMITS.maxLimit)`; a counter ref drops stale answers (seat changed or unmounted, same pattern as `useMyRequests.ts:37-53`); `ready` with `pendingRequestFor(items, seatId)`, or `error`.
   - `request(seat)` / `cancel(id)`: return at once if `busyRef` is set (one write per click, R7 note on `apiFetch` re-send is already handled by the server wrapper; the client never retries). Apply `settle*`; set pending from `pending` (`"unknown"` → re-read); if `closePanel` call `onGone`; if `refresh` re-read pending and `await refresh()`; then clear busy and bump `focusSignal`.
   - Return `{ pending, busy, notice, info, focusSignal, request, cancel }`.
3. **Component** `CheckinSeatActions({ tier, seat, roomDisabled, pending, notice, info, busy, onRequest, onCancel })`:
   - Order (UX consult 7): notice (`<p role="alert">` as `SeatActions.tsx:44-48`), info (`<p role="status">`), primary button, then the "Manage seat" link. Container `flex flex-col gap-2 sm:flex-row sm:flex-wrap`; button and link `w-full sm:w-auto min-h-control`.
   - Primary button is **one** `<Button variant="tonal">` element rendered in the same position whether it is Request or Cancel (text, `aria-label` and handler switch), so focus stays on it when the label flips; while busy it uses `aria-disabled="true"` (no `disabled`, so focus is not dropped) and the handler returns early.
   - Link: `next/link` with `manageSeatHref(...)`, only when `buttons.manage` and the href is non-null; class as the old link (`CheckinPage.tsx:417`). Nothing is rendered for Users (no `/rooms` link at all).
4. **Copy** `src/ui/copy/checkin.ts`: delete `openInRoom`; add a `seatActions` object with literal strings (no import across copy files): `request: "Request this seat"`, `requestLabel: (code: string) => "Request seat " + code`, `cancel: "Cancel request"`, `cancelLabel: (code: string) => "Cancel request for seat " + code`, `manage: "Manage seat"`, `manageLabel: (code: string) => "Manage seat " + code` (template literals in the code). Success and error texts reuse `seatsCopy.actions.requestSent/requestDuplicate`, `requestsCopy.mine.cancelled/alreadyDecided`, `apiErrorMessage` (no new strings for them).
5. **CheckinPage.tsx** (keep the diff small, hotspot): `const requestsApi = useMemo(() => createRequestsApi(apiFetch), [apiFetch])` next to `seatsApi` (`:70`); add `refresh` to the `useRoomSeats` destructuring (`:106`); `const panelSeat = view.kind === "ready" ? view.seat : null` after `:237`; `const seatRequest = useCheckinSeatRequest({ requestsApi, seatId: panelSeat?.id ?? null, refresh: async () => { await Promise.all([refresh(), map.reload()]); }, onGone: () => router.replace(checkinRoomHref(pathname, requested, null), { scroll: false }) })`; replace `actions` with `<CheckinSeatActions tier={tier} seat={panelSeat} roomDisabled={resolution.kind === "found" && resolution.room.disabled} ... />` (check `map.reload` returns a promise; if it returns void wrap it). Pass `focusSignal={seatRequest.focusSignal}`. Remove `detailHref`, `Link`, `roomDetailHref` imports if unused.
6. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Manual: User, Manager, Admin at desktop and 390 px (request, duplicate, cancel, occupied refusal, Manage seat link, no link for User; long device list keeps the actions reachable by scrolling the dialog).

Rules: R1 (all edits in `src/ui/**`, imports via `@/` for lib); R4 (Rooms `seatButtons` and `SeatActions` untouched); R5 (pure helpers and component tested); R6/R7 unaffected (no server change; client never repeats a write; auth codes do not trigger refresh); D36 (copy in `src/ui/copy/checkin.ts`).

## Specialist input used
- frontend-developer 1 (AC1 already met, pin with a test): adopted.
- frontend-developer 2, ux-architect 6 (replace link with "Manage seat" for Manager+, delete `openInRoom`): adopted.
- frontend-developer 4, ux-architect 1 (do not mount the full `SeatActions`; separate `checkinSeatButtons` helper): adopted; helper lives in a new `src/ui/checkin/checkin-seat-actions.ts` instead of `seat-actions.ts`, so the shared Rooms module (also near SIM-117) is not touched.
- frontend-developer recommendation "write a small `useCheckinSeatRequest` hook" rather than extend `useSeatActions`: adopted.
- frontend-developer pending-source preference (`SeatDto.pendingRequestId`, server change): rejected for this ticket (A2): ticket is ui/ux with UI-only files, D108 (1) "API unchanged (UX only)", and the idempotent create closes the paging gap. ux-architect 3(a) (client lookup): adopted with `limit=100` per open seat instead of reusing the My seat tab data (not loaded on check-in).
- frontend-developer open question 1 (recommend no Request for Manager+): rejected (A1), PRE-01 and D108 (5) say "the same plus Manage seat". ux-architect 2 and open question 2: adopted.
- frontend-developer open question 3 / ux-architect risk (disabled room): Request hidden when `roomDisabled`; Cancel still shows if a pending id is known (cancel never adds anything; the server answers with the current status, normally `rejected` by D96).
- ux-architect 4, 8 (keep focus when Request becomes Cancel, `aria-disabled` while busy, labels with the seat code): adopted. Sticky footer (ux 7): not adopted; manual 390 px check only, follow-up if the actions fall out of reach.
- ux-architect open question 3 (Release on check-in): out of scope (SEA-05 lists request, cancel, Manage seat only). Open question 4 (OQ-55): no check-in-only filter exists; the shared panel and seat API apply DEV-12.
- Both consults on R7 / races (decided request → `alreadyDecided`, refresh after refusal): adopted via `cancelOutcome` and `settleRequest`.

## Assumptions
- **A1 (decision for the batch approval round; default taken).** Manager and Admin get "Request this seat" / "Cancel request" on the check-in panel, like Users, plus "Manage seat". Basis: PRE-01 L1014-1015, SEA-05 L364-365, REG-01 L723, D108 (5), ticket AC2; the server already allows it. REG-02 L737 "Only Users go through the approval flow" conflicts and should be reworded in the spec (follow-up for `/idea`/spec edit, not this ticket). If Ming chooses "Users only", the change is one condition in `checkinSeatButtons` (`request`/`cancel` require `tier === "user"`) plus its test rows.
- **A2 (decision for the batch approval round; default taken).** Pending request id: client lookup via `GET /api/requests/mine?limit=100` when a seat panel opens, plus the id returned by `POST /api/requests` (201 or 200 duplicate). A pending request older than the caller's 100 newest requests would show "Request this seat" instead of "Cancel request"; one click then returns the existing pending request (200, "You already requested this seat.") and the button becomes Cancel. If Ming prefers exact data, a follow-up adds `myPendingRequestId` to the seat detail (server change, `src/server/seats/**`, security review trigger).
- **Builds on SIM-114 (planned, not implemented yet).** This plan targets `CheckinPage.tsx` as it is today and the SIM-114 plan (`work/tickets/SIM-114/plan.md`): SIM-114 adds `seatHere`/`hasSeatInRoom` and changes `buttonAction`, not the `SeatDetailPanel` `actions` slot (`:404-424`), so the two edits do not overlap in lines. Implement after SIM-114 is merged on the batch branch and rebase; line numbers above may shift by a few lines. The `?seat=` deep link that opens this panel already works today (`CheckinPage.tsx:77-78`); one manual deep-link check (`/checkin?room=B2&seat=B2-03`) is part of the manual run.
- **Hotspots.** `src/ui/checkin/CheckinPage.tsx` is also edited by SIM-114 (before), SIM-116 and SIM-118 (after) in the same batch and branch; `src/ui/copy/checkin.ts` may be edited by SIM-116. Expect rebases on both. SIM-116's Request-a-seat card also lists the member's pending requests; it may reuse `pendingRequestFor` or the `mine` call pattern from this ticket.
- A User without a linked member keeps the Request button and gets the existing `no_linked_member` message (consult risk); `/mine` for them is treated like any other answer (empty list or error → Request shown).
- `map.reload()` from `useRoomLayout` is safe to call after every successful write (it is already used by `usePresenceMove`, `CheckinPage.tsx:147`).
- Size: about 300 lines of product code plus about 250 lines of tests; one implement/review cycle.

## Blocking questions
None. (A1 and A2 are recorded as planner defaults for Ming to confirm or override in the batch approval round.)

## Split proposal
None.
