Status: BLOCKED

# Plan — BUG-048: On wide screens the music volume card can cover the arena button

## In short
From `lg` up, the music card (volume, "Click to listen", "Now playing", lounge queue button) leaves the map and shows in
the side column, above the Chat / Online panel. Below `lg` nothing changes. No JavaScript measuring, no moved button.

## Scope summary
- ticket.md *Scope*: "From `lg` up the volume card never covers the arena button."
- ticket.md *Technical notes*: "Options for the plan: the card above the map at every width, as below `lg`, or in another
  place on the page."
- `docs/spec-v1.md` PRE-13 *Listening* (lines 2463-2468): the slider "sits in the top-right corner of the map, drawn over
  the map frame on the check-in view and always shown there" (D174, D175). This ticket changes the place, so the spec
  changes too.

**Root cause (confirmed):** `RoomMap.tsx:1111-1121`, `data-map-top-right`, is `lg:absolute ... lg:z-10` over the frame.
The arena button is inside the `isolate` scroll region (line 874), so it cannot rise above the card.

**Options**
| Option | Result |
|---|---|
| Card in the flow above the map at every width | Rejected. From `lg` the frame is `flex-1` in a bounded column, so the map gets at least 54 px smaller, more with "Now playing" or the queue button, and changes size when a line appears (criterion 4) |
| In the Capture / Set status / Emote row (below the frame) | Rejected. The 214 px card does not fit beside three or four buttons in a narrow map column, so the row wraps and the map shrinks; its extra lines do the same. Below `lg` the card would move or need a second copy |
| Another corner | Rejected. The arena can stand anywhere, so the card can still cover the button; bottom left and right already hold zoom and lights |
| Page header | None on this page: the `h1` is `sr-only`, and the app header belongs to the shell |
| **Side column from `lg`** | **Chosen.** Cannot cover anything on the map at any zoom or pan; the map keeps its size and does not move; below `lg` is untouched. Cost: the chat panel is shorter by the card's height |

**Smaller option checked: stay on the map, top left when the arena needs it (decided once per layout). It fails
criterion 1.** Calculated from the code, not measured in a browser. The button is 72 x 44 px, the arena 96 x 64 room px,
the stage starts at the frame's left edge (no centring), the volume card is 214 px wide, at `top-3 right-5`.
- Failing case: a 10 x 8 room, arena on tiles x 5-7 in row 0 or 1 (centre at 208 room px, right of the middle), frame
  about 450 to 640 px wide and at least 480 px high.
  - Zoom 1: the button's centre is at x 208, y 22. A top-left card (x 12 to 226) covers it; top right is free.
  - Fit zoom (1.8 at 600 px): the centre is at x 374, y 22. The map is narrower than the frame, so it cannot be panned.
    A top-right card (x 366 to 580) covers it; top left is free.
  - So neither fixed corner passes both zooms. A threshold on the arena's place only moves the failing band to other
    room sizes, because the button's screen place depends on zoom and frame width.
- Small maps also break "right half means top left": 8 x 6 room, arena on tiles x 4-6, zoom 1 puts the button (x 176)
  under a top-left card, where today it is free.
- Both corners can reach the button only when the frame is 480 px wide or less (side panel dragged very wide).
- Top left itself is free: zoom is bottom left, the zoom-limited text is above the frame, name tags stay under either
  card as today. With the lights off the card would cover the fake terminal's decorative dots and the start of its text.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | At 1024, 1100 and 1440 px, arena upper right, a click on the middle of the button reaches it at fit zoom, 1 and 3, far and near | Browser: 14 x 11 room, faked server (SIM-272 harness approach). Real click or `elementFromPoint` at the button's centre, panning it into view first where needed; repeat with arena row 0 and row 1, with the hint, "Now playing" and the queue button shown |
| 2 | A test fails on `main` and passes after | `RoomMap.test.tsx` "the slot shows above the map below lg only"; `CheckinView.test.tsx` "music slot: in the side column from lg only" |
| 3 | Mute and slider work, also with the lights off and with "Now playing" | Browser at 1100 and 390: set the slider, mute, unmute, in both light states, with the line shown. From `lg` the card is outside the lights-off screen; below `lg` it is over it, as today |
| 4 | The map is not smaller and does not jump more than today; no change below `lg` | Browser: frame rectangle at 1024, 1100 and 1440 equals `main` and does not change when the card gains a line or the lights go off. At 390 and 1023 the card and frame rectangles equal `main` |
| 5 | The PR shows screenshots | `screenshots/`: 1100 x 800 with the arena upper right (button clear, card in the side column), lights off at 1100, and 390 |
| 6 | (from the chosen option) The chat composer stays usable | Browser at 1024 x 700 and 1100 x 800, with all card lines shown: composer visible, message list scrolls, no page scroll added, no horizontal scroll at the 300 px panel width |
| 7 | Only one copy is shown or reachable at any width | Browser: at 1023 and 1024, one visible "Music volume" slider and one Tab stop for it |

## Ming verification after merge
- On a real desktop in a room with music and an arena: the card is above Chat, **Accept** / **Battle** can be clicked, and
  sound starts and mutes from the card.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/ui/roomlayout/RoomMap.tsx` (1110-1122) | Both class strings of `data-map-top-right` get `lg:hidden` and lose the `lg:absolute lg:top-3 lg:right-5 lg:z-10 lg:mb-0` part. Covered: `absolute top-3 right-5 z-30 flex flex-col items-end gap-1 lg:hidden`. Else: `order-first mb-2 flex flex-col items-end gap-1 empty:mb-0 lg:hidden`. Update the comment; update the `topRight` doc comment (line 237) if it names the corner | No overlay from `lg` | no |
| `src/ui/checkin/CheckinView.tsx` (40-50, 107-122) | New prop `music?: ReactNode`. Inside the `<section>`, after the `h2` and before `sidePanel`: `{music && <div data-slot="checkin-music" className="hidden lg:mb-2 lg:flex lg:flex-col lg:items-start lg:gap-1">{music}</div>}` | Place in the side column | no |
| `src/ui/checkin/CheckinPage.tsx` (920-932, 959-962) | Put the `topRight` fragment in one `const` and pass it to both `topRight` and `CheckinView music` | Same controlled controls in both places | no |
| `src/ui/roomlayout/RoomMap.test.tsx` (550-560, 604-618) | New class assertions | Tests pin the old classes | no |
| `src/ui/checkin/CheckinView.test.tsx` | One new test | R5 | no |
| `docs/spec-v1.md` (2463-2465) | Replace "sits in the top-right corner of the map, drawn over the map frame on the check-in view and always shown there" with "sits, on the check-in view, in the side column above Chat / Online from `lg` up, so it never covers the map, and directly above the map below `lg` (over the lights-off screen there); it is always shown (BUG-048)" | The spec places the card | no |

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `RoomMap.test.tsx` › "the slot shows above the map below lg only" (replaces "renders above the map below lg and top-right over it from lg, apart from the zoom stepper") | the slot has `order-first mb-2` and `lg:hidden`, and no `lg:absolute`; the zoom stepper stays bottom left. Fails on `main` |
| `RoomMap.test.tsx` › "while covered, topRight rises to z-30 and the corner stepper is not rendered" (change) | covered: `z-30` and `lg:hidden`; open: `lg:hidden` |
| `CheckinView.test.tsx` › "music slot: in the side column from lg only" | with `music` and a room: inside `<section>`, before `sidePanel`, classes `hidden lg:flex`; without the prop, and in loading/error: no `checkin-music` |

`VolumeControl.test.tsx` and `RoomMapSection.test.tsx` stay unchanged.

## Approach
1. Write the two failing tests, then change `CheckinView`, `CheckinPage` and `RoomMap`.
2. The duplicate is safe: `VolumeControl`, `NowPlaying` and `LoungeQueueButton` are controlled or stateless, and the
   unused copy is `display: none` (not focusable, not announced). `data-music-toggle` is matched with `closest`
   (`useMusicListening.ts:58`), so both copies work.
3. Spec line, browser checks, screenshots. R1 holds (ui only); R3, R6, R7 untouched.

Estimate: about 20 product lines and 30 test lines.

## Specialist input used
None (fast lane). SIM-272 `review.md` and `impl-log.md` Attempt 2 give the baseline below `lg`: card 8 px above the map,
32 of 32 taps at 390 px.

## Assumptions
- The card shows from `lg` whenever the check-in view is in the room state, also while the map itself is still loading.
- Tab order: from `lg` the card comes after the map and its buttons and before the Chat tabs, as before the panel it now
  belongs to. Below `lg` the SIM-272 follow-up (card seen above the map, tabbed after it) stays: this option does not fix
  it for free, so it is not touched.
- Shared files in this batch: only `docs/spec-v1.md` may be shared (SIM-275 GAM-11, SIM-274 GAM-09/10; this ticket edits
  PRE-13 only). `RoomMap.tsx`, `CheckinPage.tsx` and `CheckinView.tsx` are not in SIM-275's listed files
  (`arena-painters.ts`, `arena-scene.ts`, `useArenaScene.ts`, dev demo) and SIM-274 is server only.

## Blocking questions
1. The top-right corner was your choice (D174), and a fixed second corner cannot keep the button free (see above). Where
   should the card go from `lg` up? Below `lg` it stays above the map in every choice.
   - (a) **Default:** the left column, above Chat / Online. This plan. The button is always free.
   - (b) Stay on the map and switch corner when zoom or window size puts the button under the card (not on scroll). The
     card then moves while the member zooms in some rooms; needs measuring the frame and a new plan.
   - (c) Stay on the map with a fixed rule per layout and accept that some rooms and zooms still cover the button
     (criterion 1 is then narrowed).
2. For (a): the chat panel gets shorter by the card (about 54 px, up to about 170 px with "Click to listen", "Now
   playing" and the queue button). Default: accept it.

## Split proposal
None.
