Status: READY

High path: none of the files below match a High path in `.claude/loop.config.md`. Gate none, fast lane, no consult.

# Plan — SIM-114: Check-in view: `?room=`/`?seat=` links, every open room, Check in only where the member has a seat

## Scope summary
`docs/spec-v1.md` PRE-01 (lines 1001-1012), quoted:
- "A `?room=<code>` URL parameter (D108 ...) shows that room instead when it is an open room of the org, with `?seat=<code>` opening that seat's detail (SEA-05); an unknown or disabled room code falls back to the rule above. For a member who has not checked in today, the welcome card rule of PRE-02 applies first (OQ-89)." (the welcome-card ordering is SIM-118, out of scope here)
- "Room switcher (D108 ...): lists every open (not disabled, ROO-03) room of the org by room code, for every tier, not only rooms where the member has a seat."
- "The floating "Check in" button shows only in a room where the member has an assigned seat (PRE-03). In any other room the view is view, request and chat only: no Check in button. The Check out button and the open tag (PRE-06) are unchanged."

Out of scope (ticket): seat panel actions (SIM-115), welcome card browse mode (SIM-116), deep link before today's check-in (SIM-118).

Current state found in the code (so the slice is small):
- `?room=` / `?seat=` parsing, fallback and switcher already exist: `CheckinPage.tsx:75-78` (`roomCodeFromQuery`, `parseSeatParam`), `:84` (`offeredRooms`), `:99-104` (`shownRoom`, which falls back to `first` when the code is not in the offered list, `src/lib/checkin-room.ts:27-37`), `:393-402` (switcher uses `goodRooms` = every offered room, not only seat rooms). `GET /api/rooms` is open to `tier: "user"` (`src/app/api/rooms/route.ts:19`).
- The gap: `buttonAction` (`src/lib/checkin-popup.ts:132-145`) returns `{ kind: "openPopup" }` in a room without the member's seat, and `CheckinButton` renders that as a "Check in" button (`CheckinButton.tsx:16-21`). That is what must be hidden.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | `/checkin?room=<code>` opens that room; `&seat=<code>` also opens that seat's detail | Unit: `src/lib/checkin-room.test.ts › shownRoom` requested open code wins over `first` (add case if missing). Local run: with a member who has checked in today (welcome card off), open `/checkin?room=B2&seat=B2-03`; map of B2 and seat panel show. |
| 2 | Unknown or disabled room code falls back to the first-room rule, no error screen | Unit: `shownRoom` with a code not in `roomCodes` returns `first`; `roomCodeFromQuery` invalid, duplicated and lower-case values give null (`src/lib/room-switcher.test.ts`). Local run: `?room=NOPE` and `?room=<disabled code>` show the normal first room. |
| 3 | Switcher lists every open room for every tier | Existing/added unit: `offeredRooms` drops disabled only (`src/lib/rooms/visibility.test.ts`). Local run as User, Manager, Admin: switcher shows all open rooms, including ones without the member's seat; a disabled room is absent. |
| 4 | Check in shows only in a room where the member has a seat; Check out and open tag unchanged | Unit: `src/lib/checkin-popup.test.ts › buttonAction`: shown room without seat (and `shownCode: null`) gives `hidden`; shown seat room gives `checkin`; `active` set gives `checkout` in any room (unchanged). `src/ui/checkin/CheckinButton.test.tsx`: `hidden` renders nothing. Local run: switch to a room without a seat, no Check in button; the chat composer's inline check-in (`CheckinPage.tsx:364-372`, keyed on `action.kind === "checkin"`) also absent. |
| 5 | Works at 390 px and by keyboard | Local run at 390 px and desktop: switcher and seat panel reachable by Tab; no layout change expected (button just absent). |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/checkin-popup.ts` | `buttonAction`: shown room not a seat room returns `{ kind: "hidden" }`; remove the `openPopup` variant from `ButtonAction`. Keep `popupReducer` as is unless `openFromButton` becomes unused (then remove it and its test case) | Hide Check in where no seat | no |
| `src/lib/checkin-popup.test.ts` | Update `buttonAction` cases at lines ~210-213 (`openPopup` becomes `hidden`) | Tests | no |
| `src/lib/rooms/visibility.ts` | Add pure `hasSeatInRoom(seats: readonly { roomCode: string }[], roomCode: string \| null): boolean` | Reusable "member has a seat in this room" logic for SIM-115/116/118 | no |
| `src/lib/rooms/visibility.test.ts` | Tests for `hasSeatInRoom` | Tests | no |
| `src/ui/checkin/useCheckinFlow.ts` | Drop the `openPopup` branch in `press()` (lines ~99-101) | Variant removed | no |
| `src/ui/checkin/CheckinButton.tsx` | No label branch change needed (`checkin` / `checkout` / `retry` only); update doc comment | Variant removed | no |
| `src/ui/checkin/CheckinButton.test.tsx` | Replace the `openPopup -> Check in` assertion (line 15) with `hidden` renders nothing | Tests | no |
| `src/ui/checkin/CheckinPage.tsx` | Compute `const seatHere = hasSeatInRoom(mySeats.seats, shownCode)` next to `shownCode` (line ~104) and pass it where later tickets need it; no other behaviour change | Named hook for follow-up tickets | no |
| `src/lib/checkin-room.test.ts`, `src/lib/room-switcher.test.ts` | Add the fallback/URL cases from criteria 1-2 only if not already covered | Tests | no |

The implementer must not touch files outside this list without recording why in impl-log.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/checkin-popup.test.ts › buttonAction` (updated) | No seat in shown room: `hidden`; `shownCode: null`: `hidden`; seat room: `checkin`; active check-in: `checkout` in any room; presence error with a seat: `retry`; no seats at all: `hidden` |
| `src/lib/rooms/visibility.test.ts › hasSeatInRoom` | null code, empty seats, match, no match, case-sensitive room codes |
| `src/lib/checkin-room.test.ts › shownRoom` | requested open code wins; unknown/disabled code falls back to `first`; list not loaded gives `loading` |
| `src/lib/room-switcher.test.ts › roomCodeFromQuery` | valid code, invalid, duplicate `room` params give null |
| `src/ui/checkin/CheckinButton.test.tsx` | `hidden` renders nothing; checkin/checkout/retry labels unchanged |

## Approach
1. Add `hasSeatInRoom` to `visibility.ts` with tests (pure logic first; Domain focus: empty/null inputs).
2. Change `buttonAction` and remove `openPopup` (types, `useCheckinFlow.press`, `CheckinButton` test); update tests.
3. In `CheckinPage.tsx` add `seatHere` after `shownCode`; leave unused-var lint-free by using it only if needed now, otherwise export it from a small return of an existing hook instead (do not add dead code: if no current use, skip the const and leave the helper for SIM-115/116/118).
4. Add missing URL/fallback tests; run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
5. Manual: User, Manager, Admin at desktop and 390 px (R4: nothing else changes; R1: all edits are in `lib` and `ui`, imports via `@/`).

Reuse map for the next tickets in batch 2026-12-03-1 (all in `src/ui/checkin/CheckinPage.tsx` unless noted):
- Room/seat query state: `requested` (`:75`, validated `?room=` or null), `param`/`openCode` (`:77-78`, `?seat=`), `shown`/`shownCode` (`:99-104`, effective room after fallback), `checkinRoomHref(pathname, room, seat)` (`src/lib/room-switcher.ts:27`) for building links and `router.replace/push` (see `openSeat` `:249`, `onClose` `:408`).
- Open rooms: `offered` (`:84`) and `goodRooms` (`:82-87`, last good list), `useRooms(roomsApi)`.
- Member's seats: `mySeats` from `useMySeats` (`:80`; `.seats[].roomCode/roomId`), plus new `hasSeatInRoom` (`src/lib/rooms/visibility.ts`); `buttonAction` (`src/lib/checkin-popup.ts`) for the Check in/out decision.
- Welcome card and its gating: `useCheckinFlow` (`autoOpen`, `checkedInToday`, `seatPanelOpen: openCode !== null` at `:265`) for SIM-116/SIM-118; seat panel: `SeatDetailPanel` with its `actions` slot (`:405-423`) for SIM-115.

## Specialist input used
None (fast lane).

## Assumptions
- Most of PRE-01's URL and switcher behaviour is already implemented; this ticket's real change is hiding Check in in non-seat rooms, plus tests that pin the rest. If a manual run shows the switcher or fallback is wrong, fix it in the files already listed and note it in impl-log.
- Removing `openPopup` is safe: it was the only path that reopened the welcome card from the button, and the welcome card rule for members without a check-in today stays in `autoOpen` (SIM-118 owns the link ordering).
- Hotspots: SIM-115, SIM-116 and SIM-118 (same batch, same branch) edit `CheckinPage.tsx` and `useCheckinFlow.ts`; SIM-116 and SIM-118 also touch `src/lib/checkin-popup.ts`. They run after this ticket, so expect rebases on those files.

## Blocking questions
None.

## Split proposal
None. Expected diff well under 400 lines.
