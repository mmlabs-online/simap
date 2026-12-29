Status: READY

# Plan — SIM-287: Xì dách on the room map (GAM-16)

> Checked against `SIM-285/plan.md` and `SIM-286/plan.md` (both READY, not built yet). Build this after both are merged and
> compare *Contract with SIM-285 and SIM-286* with the merged code first.

## Scope summary
`docs/spec-v1.md` GAM-16 (4212):
- *Open and join* (4215): "On the near member's own screen a button floats on the table: **Open a round** when it is free, **Join** while betting is open."
- *On the map* (4223): "Every viewer of the room sees the banker, the bet range while betting is open, the players, face-down cards, and at the reveal all hands and who won. Each bet is shown only to its player and the banker, the bank only to the banker. Nothing lists rounds, wins or losses later."
- *Updates* (4226): "Each change sends a data-free `xidach` room signal (D93) and viewers re-read. While the stream is down players poll every 2 s and other viewers use the PRE-06 fallback."
- (4228): "Reduced motion: cards appear without dealing or flipping. Suits differ by shape, not colour alone. [...] The VIS-05 performance bar holds."
- *Words* (4213): copy in `src/ui/copy/xidach.ts`; "Xì dách" and the hand names stay Vietnamese.

VIS-05 (2779): "a busy room (8 walkers plus ambient animation) stays smooth [...] the overlay canvas repaints only when a frame changes".
D259: the highest bet still covered goes "only to a member near the table who is in no round".
`consult-ux-architect.md`, *Orchestrator decision* (settled): "during play compact stacks with seat digits; at the reveal the faces on the table for the 10 s with `paintCard`, inside the sprite box plus the banker's row as in SIM-281; names, range, phase and results in the label above and the list beside the map. No reveal board over the map."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A near member sees Open a round at a free table and Join while betting is open; reachable by keyboard | When it shows: SIM-285 `sheet.test.ts` › `tableButton`. Here: `XidachOverlay.test.tsx`, `RoomMap.test.tsx`, the `near` wiring in the diff; `/dev/xidach/map`: Tab reaches the button, Enter calls `onPress`, no walk starts |
| 2 | Every viewer sees the banker, the range while betting, the players and card backs, then all hands and who won | `scene.test.ts` › phase × viewer; `table-art.test.ts`; `XidachBoard.test.tsx`; `XidachTableList.test.tsx`; screenshots |
| 3 | Bets and the bank are never shown to other viewers | `scene.test.ts` › "no money, no early face"; the map shows them to nobody, not even their owner |
| 4 | The view follows the room signal, and its fallback while the stream is down | `useRoomEvents.test.ts` › xidach; `CheckinPage` calls both refreshes on `xidach` and on ready, and passes `events.live` to `useRoomXidach` (read the diff; its polling test is in SIM-285) |
| 5 | Reduced motion and the VIS-05 bar hold with seven people at the table | No animation exists (grep: no `requestAnimationFrame`, `transition` or `animate` in the new files). `/dev/roommap-busy?xidach=1` compared with the same page without it, 1x and 2x, same machine: p95 at most 1 ms higher, numbers in impl-log |

## Ming verification after merge
The game cannot be switched on before SIM-288, so nothing shows in production yet.
1. **Fonts, before or with SIM-288.** On Windows and on a Mac (Chrome, plus Safari on the Mac): `pnpm dev`, open `/dev/xidach/map?state=reveal&players=6` at zoom 1, 2 and 4. Every rank is whole (look at 10, Q, K and A), no card cuts the rank beside it, and the seat digits sit inside their discs.
2. **With the SIM-288 release.** Two browsers in one room, one of them on a phone: open, join, draw, reveal.

## Files to create / modify
No High path.

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/scene.ts` + `.test.ts` | Create: `xidachScene`, `tableButton`, `announceRound`, `listOpen` | AC 1-3, pure | No |
| `src/lib/xidach/table-art.ts` + `.test.ts` | Create: places of stacks and hands, `paintTable`, `cardOccluders` | AC 2, layering | No |
| `src/lib/xidach/card-art.ts` (28, 57-65) + `.test.ts` (92-106) | `maxWidth: 25` on every `mini` rank; colours of discs and result marks | Font margin; this file already has the token exemption | No |
| `src/lib/sprites/xidach.ts` + `xidach.test.ts` | `xidachTableRect(fixtures, specs)`, like `arenaRect` (`arena.ts` 23-31); `XIDACH_HEADROOM = 16` | Near check, placement | No |
| `src/lib/sprites/xidach-board.ts` + `.test.ts` | Create: where the label and the button go | Neighbours, low zoom | No |
| `src/ui/roomlayout/useXidachScene.ts` + `.test.ts` | Create: the same scene object while nothing shown changes | AC 5 | No |
| `src/ui/roomlayout/XidachCards.tsx` | Create: the card canvas | AC 2 | No |
| `src/ui/roomlayout/XidachBoard.tsx` + `.test.tsx` | Create: label, hidden state line, announcer | AC 2 | No |
| `src/ui/roomlayout/XidachOverlay.tsx` + `.test.tsx` | Create: the button | AC 1 | No |
| `src/ui/roomlayout/paint.ts` (268) | Export `eraseMask` | Neighbours in front of the table | No |
| `src/ui/roomlayout/WalkLayer.tsx` (294-310) | `occluders` in the draw effect's dependencies | A standing character is cut again when the cards change | No |
| `src/ui/roomlayout/RoomMap.tsx` (190-200, 553-591, 768-788, 885-927, 976-1035, 1111-1122) + `.test.tsx` | `PresenceMapProps.xidach`; mount the parts; merge obstacles and occluders; `data-covered` on the top right slot | AC 1, 2 | No |
| `src/ui/checkin/XidachTableList.tsx` + `.test.tsx` | Create: the list beside the map | AC 2 | No |
| `src/ui/checkin/CheckinPage.tsx` (220-246, 283-296, 576-615, 703-705, 825, 848, 920-932, 1133) | Hooks, signal, `presenceView.xidach`, list, host in the same three places as `petBattleHost` | AC 1, 4 | No |
| `src/ui/checkin/useRoomEvents.ts` (20-44) + `.test.ts` | `onXidach` | AC 4 | No |
| `src/ui/copy/xidach.ts` | Add `xidachMapCopy` (new export; leave the others alone) | Words | No |
| `src/app/dev/xidach/map/{page.tsx,XidachMapDemo.tsx,page.test.tsx}` | Create: dev page on the real `RoomMap` | Screenshots | No |
| `src/app/dev/roommap-busy/{page.tsx,BusyRoomDemo.tsx,busy-fixture.ts}` | `?xidach=1`: a table with seven five-card hands | AC 5 | No |
| `work/tickets/SIM-287/screenshots/*.png` | Screenshots | PR body | No |

**Not touched:** `src/ui/xidach/**`, `src/lib/xidach/{view,rules,round,sheet}.ts`, `src/server/**`, `src/app/api/**`, `src/app/dev/xidach/XidachDemo.tsx`, `src/lib/sprites/placement.ts` (the table's box comes from the layout, so no draw list change), the pet arena files.

## Data model / migration
None.

## API contract
None. Reads `RoomXidachState` as SIM-284 defines it: `round` is the live round or the one in its 10 s reveal, `deadlineAt` is the end of the current phase or of the reveal, `cards` of every hand and `result` come only when finished.

### Contract with SIM-285 and SIM-286
| Needed | Used for |
|---|---|
| `useRoomXidach(api, roomId, { active, live })` → `{ state, snapshot: { state, clock } \| null, refresh }`, like `useRoomBattle` | Map view, signal |
| `useXidach(...)` takes the room state, `near`, `roomId`, `superAdmin`, `live` and `refreshRoom`; returns `refresh`, the caller's own live round, and one action that opens the right sheet for the state (open, bet or view) | Button |
| `<XidachHost>` renders the only dialog and chip | Mounted three times in `CheckinPage` |
| The dialog's `fallbackFocus` contains `[data-map-xidach]` | Focus returns to the map button |
| Names for hand kinds and results, and card labels in words, exported from `src/ui/copy/xidach.ts` | List, state line |

If a name differs, adapt in `CheckinPage.tsx` only. If something is missing, add it there or in `xidachMapCopy` and record it in impl-log. If `useXidach` already returns a button state that follows the table in step 1, use it and drop `tableButton`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `scene.test.ts` › phase × viewer | betting, players, banker, finished × banker, player, spectator, grant account: names, seats, counts, range only while betting, result only when finished. Null for no round, a cancelled round, and a finished one at its `deadlineAt` |
| › "no money, no early face" | Input holds bank, bets, amounts, `betCap` and the viewer's **own** cards: none is in the JSON of the scene before the end, and the money never is |
| › `key` | Same key for a new `serverNow`, a new `betCap` or `handEnded`; a new key for a joined player, a drawn card, a phase, a new round |
| › `tableButton` | Every row of the table in step 1 |
| › `announceRound` | Nothing about what was there on the first read; opened, dealt and result once each; silent for the banker and players; a cancelled round says nothing more; same round coming back is not repeated |
| › `listOpen` | Opens at the reveal only on desktop and for a spectator; closing it in the reveal holds; an opened list stays open into the reveal; reset by a new round |
| `table-art.test.ts` › places | 0 to 5 cards and 1 to 6 players: every place inside the 96 x 80 sprite box, no two places overlap, seat order |
| › `paintTable` (fake context as in `card-art.test.ts`) | Before the end only backs (`paintCard` with `null`); at the end each face once; digits and marks only from zoom 1; tick, cross and equals differ in path, not only in colour |
| › `cardOccluders` | A box per hand with the table's depth line; `masksFor` picks it for a character behind the table, not for one in front |
| `card-art.test.ts` (changed) | Every `mini` rank has `maxWidth` and stays in the visible strip; in `full` only "10" has one |
| `xidach-board.test.ts` | Above; below at the top edge; button and label never overlap; inside the map at zoom 0.1, 0.4, 1, 2, 4 and on a narrow map; **pet arena left and right of the table** at zoom 0.4, 1 and 2, open challenge and match: no overlap with its board, hearts or button when there is any free place; a long `avoid` list (ten machines) |
| `xidach.test.ts` (sprites) | Rect in tiles; null without a table |
| `useXidachScene.test.ts` | Same object for an unchanged read; null at the end of the reveal without a new read |
| `XidachBoard.test.tsx` | The label rows of step 4; long and Vietnamese names; largest range; state line in words with counts and results; the label is `aria-hidden` |
| `XidachOverlay.test.tsx` | Three texts, `aria-haspopup`, accessible name contains the visible text, nothing for `null` |
| `XidachTableList.test.tsx` | Rows per phase, `aria-expanded` and `aria-controls`, seven hands with labelled cards at the end, no card label before, "No round" |
| `RoomMap.test.tsx` › xì dách | Nothing without `presenceView.xidach`, without a table or with another room's snapshot; canvas after the room canvas and before `WalkLayer`; button only when given; arena and table together |
| `useRoomEvents.test.ts` | `xidach` calls only `onXidach`; nothing when absent |
| `dev/xidach/map/page.test.tsx` | Production and test mode call `notFound` |

## Approach
1. **Scene (pure).** `xidachScene(state, serverMs): XidachScene | null` copies only what the map shows: `key`, `roundId`, `phase` (`betting | players | banker | finished`), `you`, range (betting only), `deadlineAt`, `banker { name, cardCount, cards? }`, `players { seat, name, cardCount, cards?, result? }`. `cards` are copied **only** when finished, so the viewer's own cards stay face down on the shared table. It builds the object field by field, never by spreading the round. Hand names come from `evaluateHand`.

   `tableButton`:
   | Viewer and round | Button |
   |---|---|
   | Grant account, or a member not checked in here | none |
   | In this room's live round (also when not near) | View round |
   | In a live round elsewhere | none |
   | Not near, or `enabled` false | none |
   | Near, no round | Open a round |
   | Near, betting before the deadline, fewer than 6 players, `betCap` not 0 | Join |
   | Anything else, the reveal included | none |

   `betCap` missing still shows Join: the server may hold an older position. The bet sheet handles a refusal.
2. **Table art.** Footprint px, the table's own box:
   | | Banker | Players |
   |---|---|---|
   | Before the end | (35, -16) | x 5, 35, 65; y 6 (seats 1-3) and 28 (seats 4-6) |
   | Reveal, as SIM-281 | (25, -16) | x 1, 49; y 4, 24, 44, seats left to right, row by row |

   - A stack is 14 px backs with a 3 px step (at most 26 x 20) and a digit disc on the front card. Before the deal there is only the disc. The banker's disc has another colour and "B".
   - In the reveal the digit disc and an 8 px mark (tick, cross, equals) go into the free right strip of the last card, so they cover neither a rank nor a neighbour.
   - Below zoom 1 discs have no text and marks are left out: they would be noise. The label and the list carry the content at every zoom.
   - **Fonts:** `maxWidth: 25` lets `fillText` squeeze any wider glyph, and leaves 1 unit to the next card (visible strip 28.6 units, rank centred on 15). Digits get a `maxWidth` too. This holds for any font without measuring.
3. **Card canvas and layers.** `XidachCards` is placed after the room canvas and **before** `WalkLayer`, `aria-hidden`, `pointer-events-none`. It is only as large as the 96 x 80 sprite box, at zoom × `devicePixelRatio`.
   - Repaints in an effect on `[scene, zoom, bounds, dpr, mask, images version]`. The dpr comes from one `matchMedia("(resolution: …dppx)")` listener. No frame loop, no timer, no image smoothing change on the room canvas. The room canvas and the draw list do not depend on the scene.
   - **Neighbours and static characters in front:** after painting, `eraseMask` with `masksFor(list.occluders, tableBottom, spriteBox)` in the coordinates of the whole map (translate by the box, so rounding matches the room canvas). This covers tall furniture in the row below and, with reduced motion, seated characters and pets, which are on the room canvas.
   - **Walkers in front** are on the later canvas, so they cover the cards as they cover the table.
   - **Walkers behind:** `WalkLayer` *erases* walkers by the table's silhouette; it does not repaint the table, so cards on the table are safe (the risk in the frontend consult does not occur). The banker's row lies above the table art, so `RoomMap` passes `[...list.occluders, ...cardOccluders(scene)]` (type `placeholder`, erased as a box, `baseY` = table bottom). Memoised on `[list.occluders, scene]`, with a constant for the empty case, because it is now an effect dependency.
   - The time tint covers the cards like the rest of the room; label and list stay above it.
   - If the context is missing, nothing is painted; label and list still work.
4. **Label, state line, announcer** (`XidachBoard`, `z-20`, `pointer-events-none`, `aria-hidden`, at most 200 px wide, two lines, 36 px high):
   | Phase | Line 1 | Line 2 |
   |---|---|---|
   | betting | Lan is banker · bets 5-20 | 3 of 6 joined · 42 s |
   | players | Lan is banker | Players drawing · 32 s |
   | banker | Lan is banker | Banker drawing · 21 s |
   | finished | Lan · Ngũ linh | Won: Bình, Chi (+1) / Banker beats everyone / All tied / Nobody won |

   - The name is cut first, never the range or the seconds. The countdown is a small component with `useServerNow(clock, active, 1000)`, so only it re-renders; it stops at 0 s. No round, no label.
   - The state line (`sr-only`, not live) has names, card counts, range, phase, hand names and results in words, without the seconds.
   - The announcer (`role="status"`): "Lan opened a xì dách round, bets 5 to 20.", "Cards dealt.", "Results: Bình and Chi won."
5. **Placement** (`xidach-board.ts`): `xidachPlaces(table, bounds, zoom, { label, button, avoid })`. Candidates in order: above the art (button over label); label below the table with the button above; both above, lifted over what is in the way; each also shifted sideways away from `avoid`. The first that fits inside the map without overlap wins, else the one with the least overlap. `button` is true for everyone who can steer, so the label does not jump when a member walks near.
   - `avoid` is a plain list of screen boxes. `RoomMap` fills it with the arena's board, hearts and button (72 x 44) and the kiosk's Buy button (64 x 44, from `kioskBuyAnchor`). The arena and kiosk stay where they are; the table gives way.
   - **SIM-295** adds the boxes of its machines to the same list and needs no change here. Do not add machine code in this ticket.
   - Label and button boxes are added to `SeatOverlay` `obstacles`.
6. **Button** (`XidachOverlay`): 104 x 44 px, styles of `ArenaOverlay`, `data-map-xidach`, `aria-haspopup="dialog"`, `z-20`. Real `<button>`, so `clickAction` starts no walk. Names: "Open a round of xì dách", "Join the xì dách round", "View round of xì dách".
7. **List** (`XidachTableList`), in the `topRight` slot of `RoomMapSection`, first item. That slot is already a row above the map below `lg` and a corner over the map from `lg`, so one place serves both.
   - A disclosure button "Xì dách table", shown while the room's table is there and `enabled` is true or a round exists. It is there without a round too, so the phone map does not jump when a round starts. Its text never changes.
   - Rows: "Banker · Lan · 2 cards", "1 · Bình · 3 cards"; in the reveal the hand name (`<span lang="vi">`), Won, Lost or Tie, and `PlayingCard` at width 30 with a label per card. No bets, bank or amounts for anyone.
   - From `lg` (`useIsDesktop`): 260 px wide, at most 60vh, scrolls inside, opens by itself at the reveal for spectators only (players have their own sheet). Focus does not move. On a phone only a tap opens it.
   - It ends with the 10 s, because "Nothing lists rounds, wins or losses later".
   - While the lights-off terminal covers the map, the list is hidden (`data-covered` on the slot).
8. **Wiring in `CheckinPage`.** `table = xidachTableRect(...)` like `arena` (577-583); `useRoomXidach` with `active: table !== null, live: events.live`; `near` = `kioskNearFor` with that rect; `onXidach` and `onReady` call `roomXidach.refresh()` and `xidach.refresh()`. `presenceView.xidach = { button, onPress, snapshot }` only when the table exists. `RoomMap` ignores a snapshot of another room.
9. **Demo and screenshots.** `/dev/xidach/map` on the real `RoomMap` and `useRoomXidach`, with a fake API whose rounds go through `roundViewFor`. Query: `state` (empty, betting, players, banker, reveal), `players` (1-6), `you`, `zoom` (0.4 to 4), `near`, `edge=top`, `arena=left|right`, `people=1` (a character behind, in front and beside, and a seated one in the row below). Screenshots: each state with six players at 2x; reveal at 0.4, 1 and 4; people around the table, normal and `prefers-reduced-motion`; arena beside the table; list open at 1280 and 390 px; a night tint shot.
10. Run all Checks. Record the busy-room numbers and a keyboard walk-through in impl-log.

**Rules.** R1: scene, art and placement are pure in `lib`; `ui` imports no server code. R3: no config. R4: nothing in `src/ui/xidach/**`. R6/R7: no server change; the map shows only what the viewer's own read holds. D36: all words, "B" included, in copy.

## Specialist input used
- `consult-ux-architect.md` — **adopted:** stacks, digits, label text, list, button sizes, state line, announcer, no animation, the settled decision. **Changed:** the button also needs `betCap` not 0; the list button is always there; the list opens by itself only for spectators.
- `consult-frontend-developer.md` — **adopted:** wiring, small canvas before `WalkLayer`, repaint on change only, `obstacles`, separate button component, demo. **Corrected:** `WalkLayer` erases, it does not repaint occluders. **Its second risk** (heads under the cards) is solved with `eraseMask`. **Answers:** label above, or below without room; hands are in the list; the tint covers the cards; Join shows when `betCap` is missing and hides at 0.
- `SIM-281/impl-log.md` — **adopted:** `paintCard`, own canvas, reveal positions. `CARD_MAP_W` and `CARD_STEP` stay.
- `SIM-284/plan.md` — **adopted:** `deadlineAt` as the end of the reveal, `result`, `betCap`.

## Assumptions
- At most one table per room (OQ-358), always 3 x 2 and not rotated.
- In the reveal the banker's row covers up to 16 px of the row behind the table, as in the SIM-281 picture. Someone standing directly in front covers part of the lowest hands; the list shows them in full.
- Between play and reveal the players' places change (3 x 2 to 2 x 3). The digits keep the link.
- If nobody's browser reads the round within its 10 s, no reveal is shown (SIM-284).
- Below about zoom 0.6 the 200 px label is wider than the table, as the arena's is.
- From `lg` an open list can cover a table in the top right corner of the map; it can be closed.
- **Hotspots:** SIM-285 and SIM-286 also edit `src/ui/copy/xidach.ts`; build this after both are merged. SIM-295 edits `RoomMap.tsx`, `CheckinPage.tsx`, `useRoomEvents.ts` and `WalkLayer`'s neighbours: never build both at once. Whoever is second rebases and adds boxes to `avoid`. SIM-288 follows this ticket.
- Merging is safe before SIM-288: without an enabled game the read has no round and `enabled` is false, so the map shows nothing new.

## Blocking questions
None. Defaults Ming may change at approval:
1. The hands leave the map and the list after the 10 s (the spec says nothing lists results later). Alternative: keep an open list until it is closed or the next round starts.
2. The Join button hides when the bank cannot cover the lowest bet. Alternative: show it and explain in the sheet.

## Split proposal
Estimate: about 850 production lines, 250 demo lines and 750 test lines. That is over the 400-line guide but below SIM-283 (about 1,150 and 1,800, size M), so **one PR** is proposed and this plan covers all of it.

If a smaller diff is wanted, cut here:
- **SIM-287:** signal, hooks, host, button, label, state line, announcer, list, placement (steps 1, 4 to 8). The game is playable and every viewer sees all hands, in the list. About 550 production lines.
- **SIM-287.1:** the cards on the table: `table-art.ts`, `XidachCards.tsx`, masks, `WalkLayer`, font margin, busy-room check (steps 2 and 3). About 300 production lines. Must be merged before SIM-288, because the spec wants the card backs and the hands on the map.
