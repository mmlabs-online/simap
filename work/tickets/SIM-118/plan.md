Status: READY

High path: none of the files below match a High path in `.claude/loop.config.md`. Gate none, fast lane, no consult.

# Plan — SIM-118: Deep link to a room and seat for a member who has not checked in today

## Scope summary
`docs/spec-v1.md` PRE-02 (line 1042-1045), quoted:
- "The welcome card still shows for a member who has a seat and has not checked in today (D99 unchanged), also when they arrive by a `?room=`/`?seat=` link (OQ-89, D109): after "Check in & enter room" the view opens the linked room (not necessarily the checked-in room) with the linked seat's detail open; the member can switch back with the room switcher. Browse mode is only for a member with no seat."
- PRE-01 (line 1006): "For a member who has not checked in today, the welcome card rule of PRE-02 applies first (OQ-89)."
- Ticket scope: "Keep `?room=`/`?seat=` through the welcome card and check-in (D109 (1))." Out of scope: anything else in PRE-02 (browse mode / Request-a-seat card is SIM-116; seat panel actions SIM-115).

Current behaviour found in the code (two defects, both small):
1. `autoOpen` (`src/lib/checkin-popup.ts:21-38`) includes `!input.seatPanelOpen`, and `CheckinPage.tsx:265` passes `seatPanelOpen: openCode !== null`. So a `?seat=` link skips the welcome card (contradicts D109). A `?room=`-only link already shows the card.
2. The card dropdown calls `navigate` (`CheckinPage.tsx:266`, `router.replace(checkinRoomHref(pathname, code, null))`), which drops `?room=` and `?seat=`. Changing the dropdown therefore loses the link and opens the picked room instead of the linked one.
After check-in nothing else rewrites the URL (`shownRoom` prefers `requested`, `CheckinPage.tsx:99-104`; `SeatDetailPanel seatCode={openCode}` at `:407`), so once the URL is kept the linked room and seat open by themselves.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | "The welcome card still shows; after "Check in & enter room" the view opens the linked room with that seat's detail open." | Unit `src/lib/checkin-popup.test.ts › autoOpen`: base inputs (seat, not checked in today) give `true` (the `seatPanelOpen: true => false` case is removed). Unit `› welcome → linked room flow`: `autoOpen` true, `popupReducer("pending","auto")` = `open`, `"checkedIn"` = `closed`, and `hasViewLink` stays true (link kept). Local run (member with a seat, not checked in today): open `/checkin?room=B2&seat=B2-03`; card shows; click "Check in & enter room"; URL still has both params, B2 map and seat B2-03 panel show. |
| 2 | "Members who already checked in today, and members with no seat, are unaffected." | Unit `autoOpen`: `today: true` => false, `seatCount: 0` => false (existing cases stay). Local run: member checked in today opens `?room=&seat=` straight to the room and panel; member with no seat unchanged (no card from this ticket). |
| 3 | "The link parameters survive the check-in." | Unit `hasViewLink` (below) drives `onSelect`: with a link, picking a card room does not navigate. Local run: with the link, change the card dropdown, then check in; URL and the linked room/seat are unchanged and the room switcher can go back to the checked-in room. Without any link, picking a room still switches the room that opens (existing behaviour). |
| 4 | Test plan: "Manual: check User, Manager and Admin at desktop and 390 px." | Local run as User, Manager, Admin at desktop and 390 px. |

## Ming verification after merge
None.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/checkin-popup.ts` | Remove `seatPanelOpen` from `autoOpen` input and condition (line 28, 36). Add pure `hasViewLink(input: { requested: string \| null; shownCode: string \| null; openCode: string \| null }): boolean` = `(requested !== null && requested === shownCode) \|\| openCode !== null` | Card shows for `?seat=` links; decide when the card must not rewrite the URL | no |
| `src/lib/checkin-popup.test.ts` | Remove `seatPanelOpen` from `base` (line 29) and the case at line 45; add `hasViewLink` and flow tests | Tests | no |
| `src/ui/checkin/useCheckinFlow.ts` | Drop `seatPanelOpen` input (line 36, 50). Add input `linked: boolean`. Add `const [picked, setPicked] = useState<string \| null>(null)`; `popup.selectedCode = picked ?? initialSelection(seatRooms, shownCode)`; `popup.onSelect = (code) => { setPicked(code); if (!input.linked) input.navigate(code); }`. `checkIn` stays as is (it uses the selected room's id) | Keep the link while the dropdown picks the room to check in to | no |
| `src/ui/checkin/CheckinPage.tsx` | In the `useCheckinFlow({...})` call (lines 259-267): replace `seatPanelOpen: openCode !== null` with `linked: hasViewLink({ requested, shownCode, openCode })`. Nothing else | Wire the flag | no |

`CheckinWelcome.tsx` (named in the ticket's technical notes) needs no change: it is controlled by `selectedCode`/`onSelect` props (`CheckinWelcome.tsx:13-17, 41, 72`). The implementer must not touch files outside this list without recording why in impl-log.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/checkin-popup.test.ts › autoOpen` (updated) | Seat + not checked in today => open regardless of any link; today / no seat / loading / error / active => not open |
| `src/lib/checkin-popup.test.ts › hasViewLink` | requested equals shown => true; requested null, no seat => false; requested not the shown room (unknown code fell back) and no seat => false; seat code with no room => true; both null => false |
| `src/lib/checkin-popup.test.ts › welcome → linked room flow` | `autoOpen` true -> reducer `open` -> `checkedIn` -> `closed`; `hasViewLink` true throughout |

## Approach
1. Pure logic first: `hasViewLink`, `autoOpen` change, tests (domain focus: null/empty inputs).
2. `useCheckinFlow`: remove `seatPanelOpen`, add `linked`/`picked` as above. The card is still `popup.open` (phase from the reducer, once per page load), so the room view and its panel are not rendered until check-in.
3. `CheckinPage`: pass `linked`.
4. Run `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
5. Manual per table above. R1: all edits in `lib` and `ui`, imports via `@/`. R4: no change to browse mode, seat panel actions or the Check in button.

## Specialist input used
None (fast lane).

## Assumptions
- Builds on the SIM-114 plan (`work/tickets/SIM-114/plan.md`), which is not implemented yet. This plan assumes SIM-114 lands first and relies on: `shownCode` at `CheckinPage.tsx:~104`, `useCheckinFlow` inputs `seatPanelOpen`/`navigate` (SIM-114 leaves them as they are), `buttonAction` without `openPopup`, and `openFromButton` possibly removed from `popupReducer`. Line numbers above are from the current tree and will shift; the implementer re-greps after the SIM-114 rebase.
- Hotspot overlap with SIM-115 and SIM-116 (same batch, planned in parallel), kept minimal here:
  - `src/ui/checkin/CheckinPage.tsx`: one prop swap in the `useCheckinFlow({...})` call (`seatPanelOpen` -> `linked`) plus one import. SIM-115 edits the `SeatDetailPanel actions` slot (`~:405-423`); SIM-116 edits the welcome/no-seat rendering (`~:279-300`) and likely the same `useCheckinFlow({...})` call. Expect a trivial rebase on that call.
  - `src/ui/checkin/useCheckinFlow.ts`: input list, `popup.selectedCode`/`onSelect` lines. SIM-116 (no-seat card, browse mode) probably edits the same return object and inputs; SIM-115 may add inputs.
  - `src/lib/checkin-popup.ts` / `.test.ts`: `autoOpen` signature and its `base` test fixture. SIM-116 also changes `autoOpen`/popup logic for the no-seat card; if it removes `seatCount > 0` or reshapes `autoOpen`, merge by keeping its shape and still dropping `seatPanelOpen`.
- A `?room=` link to an unknown or disabled room (fell back to the first room) is not treated as a link (`hasViewLink` compares with `shownCode`); the card then behaves as today. A `?seat=` code is treated as a link whatever room shows (existing seat-panel behaviour).
- `picked` state starts null; `initialSelection` still defaults to the shown (linked) room when it is a seat room, else the first seat room.

## Blocking questions
None.

## Split proposal
None. Expected diff well under 100 lines.
