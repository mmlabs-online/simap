Status: READY

# Plan — SIM-091: Find a colleague on the room map

## Scope summary
From `docs/spec-v1.md` PRE-12 (D158; Ming 2026-12-08, M-110):
- "The check-in view has a search box for members of the org by display name (diacritics-insensitive, like DSH-02). Results show name, pixel head and the room and seat code of each of their seats, or "No seat"."
- "Choosing a member with a seat switches the map to that room if needed, centres the camera on their seat (eased, VIS-05 camera rules; instant with reduced motion) and highlights the seat briefly (not by colour alone). The result says "Checked in today" or "Not in today" from PRE-06 presence. A member with several seats lists each; the checked-in seat comes first."
- "Seat-based only: it never follows a PRE-09 position".
- "Uses existing org-scoped reads (members, seats, presence); it shows Users nothing beyond what the member directory and PRE-06 already show them (no other members' email, SIM-050). Keyboard-operable, works at 390 px."

DSH-02: "Search ignores case and Vietnamese diacritics: "nguyen" finds "Nguyễn"." Out of scope (ticket): directions/paths, following a PRE-09 position.

No new server read is needed. Existing, org-scoped, `tier: "user"` reads cover it:
- `GET /api/chat/mentionable?q=` (`src/app/api/chat/mentionable/route.ts`, `src/server/chat/mentionable.ts:25-55`): active members whose folded display name contains the query, at most 8, fields `id, displayName, character, hasPhoto, photoVersion` only (no email). Gives name + pixel head (D158 "member directory").
- `GET /api/search?kind=seat&q=` (`src/lib/search/types.ts:7-13`, `SeatHit` has `id, code, roomId, roomCode, occupant{id,displayName}`; rooms filtered by `visibleRoomSql` for the viewer's tier, `src/server/search/search.ts:103`). Gives each seat of a member; the client keeps hits whose `occupant.id` equals the member id.
- `GET /api/rooms/[id]/presence` (`createPresenceApi(...).room(roomId)`, `src/ui/checkin/presence-api.ts:73`): members checked in per room, with `seatId`. Gives "Checked in today" and which seat is the checked-in one (PRE-06).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Typing part of a name (diacritics-insensitive) lists matching members of the org from existing org-scoped APIs. | `FindColleague.test.tsx › typing "nguyen" lists "Nguyễn Văn A" (mock mentionable answers)`; `find-colleague.test.ts › foldText-based client filter keeps diacritic matches`; code check: only `/api/chat/mentionable`, `/api/search?kind=seat`, `/api/rooms/:id/presence` are called. Local run: type "nguyen" finds "Nguyễn". |
| 2 | Choosing a member with a seat opens their room, centres the map on the seat (eased; instant with reduced motion) and highlights it, not by colour alone. | `find-colleague.test.ts › focusPlan` (other room → `navigate` + pending focus; same room → focus now; seat not on map → no focus); `FindColleague.test.tsx › choosing a result calls onFind with room and seat code`; `RoomMap` focus test (extend `src/ui/roomlayout/` test if one covers focus, else a small new one): `flash` sets `data-found` on the seat button and removes it after the timeout; scroll behaviour is `smooth`, `auto` under reduced motion. Local run: pick a colleague in another room, map switches, seat centred, dashed outline (shape) around it, announcement text in the live region. |
| 3 | A member with several seats lists each, checked-in seat first; a member with no seat shows "No seat". | `find-colleague.test.ts › seatRows orders the checked-in seat first, then by room code and seat code`; `› member with no seat gives one "No seat" row`; `FindColleague.test.tsx › renders one option per seat and "No seat"` (the "No seat" row is not selectable for focus). |
| 4 | Shows "Checked in today" / "Not in today" from PRE-06 presence. | `find-colleague.test.ts › checkedIn is true only when the room presence lists the member`; `FindColleague.test.tsx › shows "Checked in today" / "Not in today"`. |
| 5 | Users see nothing beyond what the member directory and PRE-06 already show them (no other members' email, SIM-050). | Code review: the UI reads only the three reads above (no `/api/members`); no email field in any type used. `find-colleague-api.test.ts › ignores unknown fields` (only id, displayName, character, photo flags kept). No server change. |
| 6 | Keyboard-operable (combobox pattern) and works at 390 px. | `FindColleague.test.tsx › combobox keys`: `role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`; ArrowDown/ArrowUp move, Enter picks, Escape closes (pattern of `src/ui/RoomSwitcher.tsx`, `src/ui/checkin/MentionList.tsx`). Manual: keyboard only; 390 px width, the box and list fit, no horizontal scroll. |

## Ming verification after merge
None. (A real-device check at 390 px is covered by the reviewer's local run at that viewport.)

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/find-colleague.ts` | Create. Pure logic: `seatRows({members, seatHits, presentSeatIds})` -> per member rows (checked-in seat first, then room code, seat code; "No seat" row); `focusPlan({shownRoomCode, target})` -> `{navigateTo: string \| null, focusNow: boolean}`; `readyToFocus({pending, shownRoomCode, placedCodes})`. Uses `foldText` from `@/lib/search/fold`. | Rule 6, pure logic first | no |
| `src/lib/find-colleague.test.ts` | Create. Unit tests (see below). | R5 | no |
| `src/ui/search/search-api.ts` | Modify (small): add `searchSeats(q)` calling `/api/search?kind=seat&q=` and reading `seats` group with `readGroup` (existing `searchAll` loads all three groups). | Need seats only | no |
| `src/ui/search/search-api.test.ts` | Modify: one test for `searchSeats`. | R5 | no |
| `src/ui/checkin/useFindColleague.ts` | Create. Debounced (150 ms, like `useMentionSuggest`) query -> `chatApi.mentionable(q)`, then `searchApi.searchSeats(name)` per result (or one call for the top results, filtered by `occupant.id`), then `presenceApi.room(roomId)` once per distinct `roomId`; abort/sequence guard; failure shows a short error, never throws. Returns `{rows, status}`. | Orchestrates existing reads | no |
| `src/ui/checkin/FindColleague.tsx` | Create. Search box + listbox (combobox pattern), result = `PixelHead` (`./PixelHead`, same as `WhosHere.tsx`), name, "<room code> · <seat code>" or "No seat", text status "Checked in today" / "Not in today" (with an icon-free text badge, not colour alone), `aria-live="polite"` line announcing "Showing seat X in room Y". Pure props except the hook. | UI | no |
| `src/ui/checkin/FindColleague.test.tsx` | Create. Component tests. | R5 | no |
| `src/ui/copy/find-colleague.ts` | Create. English copy (label, placeholder, "No seat", "Checked in today", "Not in today", no-results, error, announcement) (D36). | UI copy rule | no |
| `src/ui/checkin/CheckinPage.tsx` | Modify (small, hotspot with SIM-090): add `pendingFind` state + `onFind` handler; an effect that sets `focus` (`{code, n, flash: true}`) once `readyToFocus` is true; render `<FindColleague/>` inside the existing `switcher` slot next to `RoomSwitcherView` (lines ~608-617), so `CheckinView.tsx` needs no change. | Wiring | no |
| `src/ui/roomlayout/RoomMap.tsx` | Modify (small, hotspot with SIM-090): `focusSeat` type gets optional `flash?: boolean` (line ~115); the focus effect (lines ~438-447) uses `scrollIntoView({behavior: reduced ? "auto" : "smooth", ...})` when `flash` is set and sets `data-found` on the seat button for ~3 s (timer cleared on unmount). Existing Online-card focus is unchanged. | Eased centring + highlight | no |
| `src/app/globals.css` | Modify: `[data-map-seat][data-found]` rule: 3 px dashed outline with offset (shape cue) and a short pulse that is disabled under `prefers-reduced-motion`. | Highlight not by colour alone | no |
| `work/tickets/SIM-091/impl-log.md` | Create by implementer. | Workflow | no |

No file matches a High path.

## Data model / migration
None.

## API contract
None. (No endpoint change; the three existing reads above are reused.)

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/find-colleague.test.ts › matches diacritics-insensitively` | "nguyen" vs "Nguyễn", "đ" vs "d", case; empty query -> no results |
| `› seatRows: checked-in seat first` | member with 3 seats, one present in another room: that seat first, rest by room code then seat code |
| `› seatRows: no seat` | member with no seat hit -> one row "No seat", `checkedIn` false |
| `› seatRows: seat hit of another occupant is ignored` | filter by `occupant.id`, not by name (two members with the same name) |
| `› checked in only from presence` | `checkedIn` true only for the seat id listed in room presence |
| `› focusPlan: same room` / `other room` / `seat not on map` | room switch + focus logic: no navigation when shown room equals target; navigation plus pending focus otherwise; no focus for a seat missing from the map |
| `› readyToFocus waits for the target room's map` | pending focus is not applied while the old room is shown or the layout has no such code |
| `src/ui/checkin/FindColleague.test.tsx › combobox keys` | ArrowDown/Up, Enter, Escape, `aria-activedescendant` |
| `› shows rows and status text` | pixel head, seat code, "Checked in today" / "Not in today", "No seat" |
| `› no seat row is not focusable on the map` | no `onFind` call |
| `› error and empty states` | failed read shows the error line; no match shows the empty line |
| `src/ui/search/search-api.test.ts › searchSeats` | URL `kind=seat`, reads `seats` group, failure -> `{ok:false}` |
| RoomMap focus (existing roomlayout test file for focus, otherwise `src/ui/roomlayout/RoomMap.focus.test.tsx`) | `flash` sets/removes `data-found`; smooth vs auto by reduced motion |

## Approach
1. `src/lib/find-colleague.ts` + tests first (pure, uses `foldText`).
2. `searchSeats` in `search-api.ts`; `useFindColleague` hook composing `createChatApi(...).mentionable` (`src/ui/checkin/chat-api.ts:142`), `searchSeats` and `presenceApi.room`. Use the page's existing `apiFetch` and `presenceApi` (`CheckinPage.tsx:111`).
3. `FindColleague.tsx` + copy (combobox pattern as `RoomSwitcher.tsx`; 44 px targets via `min-h-control`, full width, list scrolls inside a max-height box so it fits 390 px).
4. Selecting a result: `onFind({roomCode, seatCode})`. `CheckinPage` runs `focusPlan`: other room -> `router.push(checkinRoomHref(pathname, roomCode, null))` (as the switcher does, `CheckinPage.tsx:612-615`) and stores the pending target; the effect applies it when `readyToFocus` is true (shown room equals target and `mapView.layout.seats` has the code) by `setFocus({code, n, flash: true})`. Same room: set focus at once. The existing `focus` mechanism (`RoomMap.tsx:435-447`) focuses the seat button and scrolls it to centre; the `flash` flag adds the eased scroll and `data-found`.
5. Highlight: dashed outline + live-region text, so it is not colour alone. Respect `prefers-reduced-motion` through the existing `reduced` value of `RoomMap` (`useReducedMotion`).
6. Rules: R1 (page code imports `ui`/`lib` only; no `src/server`), R3/R6 (no new reads, nothing across orgs), R4 (stay inside the list), D36 (copy in `src/ui/copy`). Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Specialist input used
None (fast lane, no consult).

## Assumptions
- Builds on SIM-090's plan (emote reactions, same batch, built first). I could not read `origin/ticket/SIM-090:work/tickets/SIM-090/plan.md` in this planning session (no shell), so the exact SIM-090 edits are unknown. Both tickets edit `src/ui/checkin/CheckinPage.tsx` and `src/ui/roomlayout/RoomMap.tsx`; this plan keeps its edits there small and local (a new state + effect + one JSX element in the `switcher` slot in `CheckinPage.tsx`; the `focusSeat` type and the focus effect in `RoomMap.tsx`). Expect a rebase onto SIM-090 and re-check that `presenceView` / the `focusSeat` type were not reshaped by it.
- Mentionable returns at most 8 members (`MENTIONABLE_LIMITS.maxResults`); that is the result cap. A query that matches more asks the user to type more. No new "list all members" read.
- Seats come from `/api/search?kind=seat` (first page, up to 50 hits), filtered by occupant id. Seats in rooms the viewer cannot see (disabled rooms for a User) are not returned by the server and count as "No seat" for that room; nothing extra is shown.
- "Checked in today" = the member appears in `GET /api/rooms/:id/presence` of that seat's room (the PRE-06 active check-in of the work date). A member checked in at one seat shows "Checked in today" on that seat row and "Not in today" on their other seats. A member without a seat shows "No seat" and "Not in today".
- Eased centring: native `scrollIntoView({behavior: "smooth"})`, `auto` under reduced motion, rather than a new camera API. If the implementer finds that `useCameraEase` cancels or fights the smooth scroll, use the existing `createCameraEase` pan from `src/ui/roomlayout/useCameraEase.ts` instead and record it in impl-log.
- The search box sits in the `switcher` slot (top of the left column on desktop, stacked above the map at 390 px); no change to `CheckinView.tsx`.
- Highlight lasts about 3 s. The mover's own seat or an own seat is found like any other (no special case).

## Blocking questions
None.

## Split proposal
None. Estimated 300 to 400 changed lines including tests; if the implementer goes clearly beyond 400, split the RoomMap highlight/ease change into its own follow-up and keep the instant `focus` behaviour.
