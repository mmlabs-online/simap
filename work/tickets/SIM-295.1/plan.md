Status: READY

# Plan — SIM-295.1: Play the tug-of-war machine from the room map (GAM-21), slice 2 of 2

Line numbers are of the current checkout (SIM-295 merged, SIM-298 not). No High path (`.github/risk-tiers.yml`): nothing
under `src/server/**` or `src/app/api/**`, no migration, no config. Risk tier by default: medium.

## Scope summary
`docs/spec-v1.md`:
- GAM-21 *Play button* (4539): "On the near member's own screen **Play** floats on the nearest free machine. A busy machine shows who is playing."
- GAM-20 *Where* (4511): "Starting needs an active check-in in the machine's room and the member's own character within 2 tiles of the machine (the GAM-03 *Where* rule), checked only at the start."
- GAM-20 *One at a time* (4525): "A machine takes one player at a time and is free again when the result arrives, or when the match time is over. A member has one match at a time in the org".
- GAM-18 *During an event* (4484): "while the event ranking is on [...] no new play starts (409 `event_running`), and the section and the machine say so."
- GAM-18 *Stopping* (4486): "A running play finishes and pays, also while points are off".

D256, D257. Who is playing and the wins are done (SIM-295). No new scope.

## Changes to the decisions settled in SIM-295's plan
| # | Settled | Now, and why |
|---|---|---|
| C1 | `<TugSheet key={owner} />` is the first child in all three returns of `CheckinPage` | It is mounted **once in `CheckinPage()`** (1210), as a sibling before `<Suspense>`, so it is outside `CheckinPageInner` and its returns (879, 897, 1027). Same effect, no rule a later return can forget, and a test can check it. The page reaches it through a ref |
| C2 | `TugSheet` holds `useAtlas`, `useWornSheets`, `useMyCharacter` | Those sit in an inner component that is mounted only while the sheet is open. Otherwise every check-in page would load the atlas a second time with the game off |
| C3 | "Xì dách and cookie pop-ups do not open over an open dialog; grep the other `showModal` users" | Grepped. **Pet battle sheets do open by themselves and check nothing**: the result of a battle that ran (`usePetBattle.ts:249-256`) and the Accept sheet when the walk to the arena arrives (`:103`, D245). Either would cover a running match. The page does not render `PetBattleHost` while the tug sheet is open (636); the sheet then shows after it closes. No change under `ui/pet-battle` |
| C4 | Choose the machine; the `play-api` payload has the "rounded tile" | The payload's `x, y` are the **machine's** tile (the server matches them with the fixture, `plays.ts:155-157`). The member's tile is never sent: the server uses its own stored position (`server/lottery/near.ts:57-73`). The rounded tile is only for showing the button |
| C5 | Conditions listed in one place | Split: the page knows the viewer (`tugViewer`), the map picks the machine (`playMachine`), because busy machines free themselves at their end time, which only `useTugScene` follows. Added: no button while `ownMemberId` is unknown (own match could not be told apart); a candidate must be in the layout **and** in the read |
| C6 | Machine labels avoid the button | `tugPlaces` pills ignore `avoid` today (only win bubbles use it). It gets a `button` box that narrows or drops a pill at the same height |
| C7 | Button above the machine art | For a machine with another in the row above, the button sits on its own cabinet, or it would cover the busy neighbour's screen |
| C8 | "A match ends without asking if Back goes to another page" | Also true for three more: a tapped push notification while on `/` (it goes to `/checkin`, `usePushOpenRoom.ts:17`), the maintenance screen, and sign-out or organization change from another tab |

## Behaviour, settled
**Who gets the button.** `viewer` = `steer`, not super admin, `ownMemberId` known, and `ownTile.roomId === roomId`; tile
rounded with `Math.round`. `playMachine` then needs a read of this room, `enabled`, `pointsOn`, and no busy machine with
`memberId === viewer.memberId`. Candidates: layout machine boxes that the read lists, that are not busy, within
`isNearKiosk`. Order: `chebyshevToRect` to the footprint, then distance to the footprint's centre, then upper, then left.
`eventRunning` does not hide it.

**Payload.** `TugSheet` gets `open({ roomId, x, y })` and no opponent. `play-flow.ts:376-389` already builds exactly
`{ requestId, roomId, x, y, opponent, rulesVersion: TUG_RULES_VERSION }`, the keys of `validateStartPlay`
(`lib/validate/tug.ts:29`). `requestId` = `crypto.randomUUID()` (the server requires a canonical uuid). `x, y` are the
fixture's whole tile numbers, `roomId` the shown room at the press. Nothing changes the target while the sheet is open.

**The button under changes** (one DOM element, moved by `left`/`top`, never keyed by machine):
| Case | Result |
|---|---|
| Its machine becomes busy | Moves to the next free one in reach, else goes |
| It goes while focused (busy, out of reach, game or points off) | Focus moves to the map frame (`preventScroll`), so arrows walk |
| Read not yet there, or of another room | No button |
| Stream down, machine taken meanwhile | Press gives 409 `machine_busy` in the sheet, fee not taken; the map re-reads on close |
| Pressed while walking away (the server already holds the destination) | 422 `too_far`, "Walk up to the machine.", fee not taken |
| Own match runs (this or another tab), or was left with time still running | No button until the result or the match time (about 18 s) |
| Own result still being sent, match time over | Button shows; **Play** opens that result first (`play-flow.ts:309-311`), no second start (`:373-374`) |
| Own match in another room | Button shows; the server refuses 409 `already_playing` |

**Walking and scene spots** (PRE-17). The server checks distance only at the start (`plays.ts:247-248`: no check on the
result), so nothing the character does afterwards affects a match: a walk that goes on, a scene spot, or being displaced
from one. A character held on a scene spot is a sit rest: it can get the button when in reach, and `tugFacing` leaves it.

**The one sheet.** `owner` = `session.orgId` + `session.email` (never `ownMemberId`, which is null during a room change).
| Event | Sheet | Match / result |
|---|---|---|
| Re-render, room change, welcome or request card (also auto check-out), seats error | Stays | Goes on |
| Sheet closed while sending | Gone | `tugResultSender` (module-wide) goes on; next **Play** shows it |
| Leave `/` or `/checkin` (C8, Back, tier change to the dashboard) | Unmounted, `drop()` | Running match lost, no question. A result goes on |
| Maintenance screen (not for Admins) | Unmounted | Running match lost. A result retries `org_maintenance` up to its deadline, then "could not confirm" |
| Sign-out or auth lost | Unmounted | Running match lost. A result retries as `unauthenticated`; signing in again before the deadline delivers it; `beforeunload` asks until then |
| Organization switch | Unmounted; a new `owner` | Running match lost. A result's next try uses the other org's token, gets 404 and stops (SIM-294.1 step 2) |

Reload and close already warn (`useTug.ts:95-100`, `result-sender.ts`). The sheet is modal, so the last four need another
tab, a notification, or the server.

**Other dialogs.** `useXidach` (`:44-50`) and the cookie celebration (`CookieCelebrationProvider.tsx:135`) wait for
`dialog[open]`. What's-new opens only at page mount. Image, seat, music and lottery dialogs open from a press or an URL
change. Pet battle: C3. Not rendering its host while the tug sheet is open loses nothing: its state lives in
`usePetBattle`, and no pet sheet can be open when **Play** is pressed.

**Focus after closing.** `LotteryDialog` returns to the opener while it is connected (`LotteryDialog.tsx:61-70`), else
`[data-map-tug]`, else `[data-map-frame]`. This also covers Safari, where a tap may not focus the button.

## Acceptance criteria → verification
| # | Criterion (ticket) | How the reviewer verifies it |
|---|---|---|
| 1 | Play only on the near member's own screen, nearest free machine, also side by side | `map-scene.test.ts` (`tugViewer`, `playMachine`), `RoomMap.tug.test.tsx`; demo `?play=1&n=3`, walk with arrows and clicks |
| 2 | Busy offers no Play; it moves to the next free one in reach, or goes | Same tests; `TugPlayButton.test.tsx`; demo `?play=1&n=3&take=4000` with the button focused, and `n=1&take=4000` (focus goes to the map, arrows walk) |
| 3 | Nothing on the map or in another room ends a match or loses a result | `CheckinPage.tug.test.tsx`, `TugSheet.test.tsx`; read the `CheckinPage` diff (C3); demo matches below |
| 4 | Focus to the button, else to the map | Demo by keyboard: Play, finish, Done, focus on Play; Leave a match, focus on the map, then on Play when it returns |
| 5 | Nothing while the game is off | `tugHere` keeps `TUG_AVAILABLE` (665); `RoomMap.tug.test.tsx` (off, no viewer, no prop); `TugSheet.test.tsx` renders nothing closed; demo `?play=1&state=off` |

**Playing on the demo** (`pnpm dev`, `/dev/tug/map?play=1&state=free&n=3`; the real `RoomMap`, `TugSheet`, `useTug` and
sender over `createDemoTugApi`): walk under a machine, **Play**, choose, Pay, play with Space or the button to the result.
Add `conn=`:
- `lost-start`: the first answer is lost, the same request is re-sent and the match starts, one play.
- `late-start`: ends "too late", no match.
- `lost-result`: two 503, then the result arrives.
- `no-result`: close the sheet while sending, walk away, come back, **Play** shows the same sending match; after 2 minutes "could not confirm".
- `refused`, `outdated`, `busy`: the refusal words.

Also: during a match use Escape (question), Leave, and check that the machine shows the own name with no button, then is
free again. Screenshots for the PR: button, button moved, sheet over the map, at 390 px.

**What the demo cannot show** (it has no `CheckinPage`): the sheet's place outside the page (`CheckinPage.tug.test.tsx`),
survival of new props and of the owner (`TugSheet.test.tsx`), who counts as viewer (`tugViewer` tests). Only read in the
diff, with no automated test: that `CheckinPageInner` passes `viewer`, `onPlay` and the refresh, and hides `PetBattleHost`.

## Ming verification after merge
Nothing to check now: the feature stays off (`TUG_AVAILABLE` false; SIM-296 flips it, and should depend on this ticket).
After SIM-296, on real devices: Android Back during a match asks and does not end it, also twice; iOS Safari tapping and
holding never zoom or scroll, and an edge swipe is checked; a screen reader reads the button, the busy state and one result.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/tug/map-scene.ts` + `.test.ts` | `tugViewer`, `playMachine` | AC 1, 2 | No |
| `src/lib/sprites/tug-board.ts` + `.test.ts` | `tugButtonAt`; optional `button` box in `tugPlaces` | Place (C6, C7) | No |
| `src/ui/roomlayout/TugPlayButton.tsx` + `.test.tsx` | Create | AC 1, 2 | No |
| `src/ui/tug/TugSheet.tsx` + `.test.tsx` | Create | AC 3, 4 | No |
| `src/ui/tug/TugHost.tsx` (80-88) | `fallbackFocus={["[data-map-tug]", "[data-map-frame]"]}` (today the kiosk button) | AC 4 | No |
| `src/ui/roomlayout/RoomMap.tsx` + `RoomMap.tug.test.tsx` | Step 4 | Mount | No |
| `src/ui/checkin/CheckinPage.tsx` + new `CheckinPage.tug.test.tsx` | Step 5 | Wiring, AC 3 | No |
| `src/ui/copy/tug.ts` | `tugMapCopy.play: "Play"`, `playName: "Play tug-of-war"` | D36 | No |
| `src/app/dev/tug/map/{page.tsx,TugMapDemo.tsx,page.test.tsx}` | `play=1`, `conn`, `take` | Review, screenshots | No |
| `work/tickets/SIM-295.1/screenshots/*.png` | Create | PR body | No |

**Not touched:** `play-flow.ts`, `useTug.ts`, `result-sender.ts`, `play-api.ts`, `useRoomTug.ts`, `LotteryDialog.tsx`,
`ui/pet-battle/**`, `WalkLayer.tsx`, `follow.ts`, `src/server/**`, `src/app/api/**`.

## Data model / migration
None.

## API contract
None changed. Existing `POST /api/tug/plays` (payload above) and `POST /api/tug/plays/[id]/result`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `map-scene.test.ts` › viewer | Null unless steering, not super admin, member id known, tile of this room; rounds a mid-walk tile |
| › playMachine | 1 machine; 3 side by side; both tie breaks; nearest busy, next one; all busy; 2 tiles yes, 3 no; own busy machine anywhere gives none; disabled, points off; box not in the read and read entry without a box ignored; event running still gives one |
| `tug-board.test.ts` › button | 64 x 44 above the art, inside the map at both edges and the top row; on the cabinet under a stacked machine; moves above a box in `avoid`; a neighbour pill is narrowed or dropped and never meets the button; places unchanged without `button` |
| `TugPlayButton.test.tsx` | Visible "Play", accessible name, `aria-haspopup`, `data-map-tug`; removal while focused focuses the frame, else not (fake element and document, `hook-harness`) |
| `RoomMap.tug.test.tsx` | Button only with `viewer` near a free machine; none when off, other room, no `onPlay`; press gives that machine's `x, y`; its box reaches seat tags, follow tags and the table's `avoid`; markup as before without it |
| `TugSheet.test.tsx` | Renders nothing closed; handle opens with the target; a pay sends the six keys; new props (other room callbacks) keep the running flow; `onOpenChange` true then false, also on unmount; `onMatch` on start, result and close, not on mount; unmount drops |
| `CheckinPage.tug.test.tsx` | `CheckinPage()` returns `TugSheet` keyed by org and email as a sibling outside `Suspense`; the key changes with the org |
| `dev/tug/map/page.test.tsx` | Production and test still `notFound` with `play=1` |

## Approach
1. **Pure** (R1): `tugViewer`, `playMachine` (box type written inline, so `lib/tug` does not import `tug-board`), `tugButtonAt`
   (moves up past `avoid` like the win bubbles, stops at 0), the `button` option of `tugPlaces`.
2. **`TugPlayButton`**: the pixel `<button>` of `XidachOverlay`, `z-30`, `aria-haspopup="dialog"`, `data-map-tug`. The inner
   node is its own component whose `useLayoutEffect` cleanup focuses `closest("[data-map-frame]")` when it holds focus;
   in the parent's effect the node would already be gone. A real button, so a press starts no walk (also with SIM-298's
   scene click, which skips controls); Enter and Space work.
3. **`TugSheet`** `{ handle, onOpenChange, onMatch, api? }`: `useTug(api ?? createTugPlayApi(useApiFetch()), { newId, owner })`
   (`owner` is a prop set by the parent, which also uses it as `key`; `useTug` reads it once). Fill `handle.current = { open }`
   in an effect. While `phase !== "closed"` render `OpenSheet`: `useAtlas`, `useMyCharacter(apiFetch, true)`,
   `useWornSheets`, then the one `TugHost`. `onMatch` when the phase changes to `playing`, `result`, `failed` or `closed`.
4. **`RoomMap.tsx`, small edits, away from SIM-298 and SIM-302 hunks:**
   - `PresenceMapProps.tug` (234): add `viewer?` and `onPlay?: (t: { x: number; y: number }) => void`.
   - After `machines` (653): `const play = tug?.viewer && tug.onPlay && tugRead && tugScene ? playMachine(...) : null`.
   - 870: build `avoid` also when `play`. Then compute the button box from the arena, kiosk and jukebox entries, push it to
     `avoid` **before** `tugPlaces`, and pass it as `button`.
   - 945-950: add the box to `obstacles` and `followStore.current.avoid.boxes` (the table gets it through `avoid`).
   - Mount `<TugPlayButton>` **between `KioskOverlay` and `ArenaOverlay`** (1219-1220). Not next to `TugMachines`:
     SIM-298 inserts `SceneOverlay` right there, before `SeatOverlay`.
5. **`CheckinPage.tsx`:**
   - `CheckinPage()`: `useSession`, a `handle` ref, a `refresh` ref, `tugOpen` state; return
     `<><TugSheet key={owner} .../><Suspense>...<CheckinPageInner tug={{ handle, refresh, open: tugOpen }}/></Suspense></>`.
   - Inner: `refresh.current = roomTug.refresh` in the effect at 299; 636: `tug.open ? null : <PetBattleHost/>` (C3);
     770: `tug: tugHere ? { snapshot, viewer: tugViewer(...), onPlay: (t) => handle.current?.open({ roomId, x: t.x, y: t.y }) } : undefined`.
6. **Demo** `play=1`: own lobby member with `move={{ ownSeatId: null, ownMemberId, ... }}` (as `roommap-lobby/LobbyDemo.tsx:127`),
   `viewer` from the real `tugViewer` over `onListenerTile`, real `TugSheet` with `api` = `createDemoTugApi({ state: conn })`
   wrapped so a start marks that machine busy with the own id for 18 s and a result frees it (a win adds a bubble).
   `take=<ms>`: the machine under the button becomes another member's. Then Checks and screenshots.

**Size.** About 330 production lines, 90 demo, 400 test.

**Conflicts with SIM-298 (PR 628), for whichever merges second.** Keep both everywhere.
| File, place | SIM-298 keeps | This ticket keeps |
|---|---|---|
| `CheckinPage` imports | `positionAnswers` after `usePositions` | Imports beside the tug ones (129-132) |
| `CheckinPage` `usePositions`, `positions.interrupt` effect, `move` props | `positionAnswers`, the effect, `onStay`, `onAsk` | Nothing there; our nearest edit is the `tug:` entry just above `move:` |
| `RoomMap` imports, `MoveInputProps`, handle effect, `onStageClick`, stage `onClick`, `SceneOverlay` | All of it | Nothing there; neighbouring import lines only |
| `RoomMap` `followStore` block (946) and `onStageClick` (952) | Its `if (!grid) return` | Our `boxes` entry, a few lines above |

**SIM-302 / SIM-302.1** (xì dách, not visible here): the nearest shared place is line 870, `if (table || tugShows)`, and
the `avoid` list around it. Keep their table conditions and add `|| play`.

**Rules.** R1: geometry and choice in `lib`, `ui` imports no server code. R2, R3, R6, R7: no server change; the sender
keeps owners apart. R4: only the table above. R5: tests listed. D36: words in `copy/tug.ts`.

## Specialist input used
None (no consult files for this ticket).

## Assumptions
**Defaults Ming should see in the PR:**
1. Ties: the machine whose centre is closest, then the upper, then the left one.
2. No **Play** while your own match runs, also about 18 s after leaving one.
3. During an event ranking **Play** still shows and the sheet says why it cannot start.
4. Changing room on the page keeps a match. Without asking, it is lost on: Back to another page, a tapped notification while on the home page, the maintenance screen, sign-out or organization change from another tab.
5. An organization switch also drops a result not yet confirmed.
6. A pet battle pop-up waits until the tug-of-war sheet closes.
7. Zoomed far out the button keeps its size, so it can cover part of a neighbouring machine; a neighbour's name pill is shortened or left off beside it.

**Not changed, waiting for Ming** (name twice, pill and tag): the smallest change is to filter `tugShown.labels` in
`RoomMap` to players not standing near their machine.

**Hotspots.** SIM-298 (PR 628) and SIM-302 / SIM-302.1 edit `RoomMap.tsx`; SIM-298 also `CheckinPage.tsx`. The ticket
says not to build together with another map ticket: the orchestrator should expect a rebase.

## Blocking questions
None.

## Split proposal
None.
