## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/scene.ts` + test | What the map shows, the announcer and list rules (AC 2, 3) |
| `src/lib/xidach/table-art.ts` + test | Places, painting, occluders of the cards |
| `src/lib/xidach/card-art.ts` + test | `maxWidth` on every mini rank; badge colours (token exemption lives here) |
| `src/lib/sprites/xidach.ts` + `xidach.test.ts` | `xidachTableRect`, headroom |
| `src/lib/sprites/xidach-board.ts` + test | Label and button placement |
| `src/ui/roomlayout/{useXidachScene.ts,XidachCards.tsx,XidachBoard.tsx,XidachOverlay.tsx}` + tests | Cards, label, state line, announcer, button |
| `src/ui/roomlayout/RoomMap.tsx` + test | `presenceView.xidach`, mounts, occluders, obstacles, `data-covered` |
| `src/ui/roomlayout/{paint.ts,WalkLayer.tsx}` | Export `eraseMask`; redraw when occluders change |
| `src/ui/checkin/XidachTableList.tsx` + test | The list beside the map |
| `src/ui/checkin/CheckinPage.tsx` | Hooks, signal, map prop, list, host in the three returns |
| `src/ui/checkin/useRoomEvents.ts` + test | `onXidach` |
| `src/ui/copy/xidach.ts` | `xidachMapCopy`, results and state line texts |
| `src/app/dev/xidach/map/**` | Dev page on the real `RoomMap` |
| `src/app/dev/roommap-busy/**` | `?xidach=1` for the frame measurement |
| `work/tickets/SIM-287/screenshots/*.png` | PR body |

### Tests added / changed
- New: `scene`, `table-art`, `xidach` (sprites), `xidach-board`, `useXidachScene`, `XidachBoard`, `XidachOverlay`, `XidachTableList`, `dev/xidach/map/page`.
- Changed: `card-art.test.ts`, `RoomMap.test.tsx` (xì dách block), `useRoomEvents.test.ts` (xidach).

### Deviations from the plan
- Placement: a sideways move of up to the table's width now comes before leaving the top. With plan order (centred tries first) an arena 8 px into the label's box sent the label under the table, over the person in front.
- Label and button avoid the arena art too, not only its board, hearts and button.
- `XidachAnnouncer` is keyed `xidach:<room>`: with the room id alone it clashed with `ArenaAnnouncer`'s key (React warning seen in the browser).
- Stacks of backs are centred in their slot instead of left-aligned.
- Result badges sit beside hands of up to four cards (radius 4); only five-card hands use the free strip of the last card (radius 2.9).
- Before the deal, neither the state line nor the list says "0 cards".
- The list button text is built from `xidachSettingsCopy.title`, so `no-literals.test.ts` needed no change.
- `scene.test.ts` builds its own rounds: `lib` may not import the UI fixtures.
- `useXidach` returns more than the plan knew (chip, missed, showLast); `XidachHost` renders them, so the map passes only `button` and `press`. The kiosk's lifted Buy button is avoided at its resting place only.

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: exit 0, 2918 files, no violations
- format:check: exit 0 (3077 files)
- test: exit 0; 1140 files passed, 1 skipped; 12445 tests passed, 7 skipped
- build: exit 0 (after typecheck)
- test:db: not run (no server or schema change)

### Frame measurement (`next dev`, headless Chromium, 1280x800, 10 s window, final code)
| | plain | `?xidach=1` (seven five-card hands) |
|---|---|---|
| 1x p95 / over 20 ms | 16.8 ms / 0.0% | 16.8 ms / 1.2% |
| 2x p95 / over 20 ms | 50.1 ms / 100% | 50.1 ms / 100% |

p95 differs by 0.0 ms (limit 1 ms). An earlier run gave 16.8 / 16.7 and 50.0 / 50.1. At 2x this software-rendered browser is slow with and without the table, so 2x says only that the table adds nothing measurable.

### Looked at (Playwright, `/dev/xidach/map`)
Betting, players, banker and reveal; 1 and 6 players, all five-card hands; zoom 0.4, 1, 1.5, 2; table at the top edge; 390 px with the list open; 1280 px (list opens at the reveal); arena left and right; people behind, in front, beside and in the row below; reduced motion. Tab reaches the button (4th stop), Enter and Space press it.

Limits seen:
- A name tag of someone standing directly in front covers part of the lowest left hand. The list shows it in full.
- The label or button can cover someone standing behind the table (label above), or in front when it has to go below.
- At 2x the seven five-card hands cover the whole table; ranks and suits read well, the seat digits in the five-card strip are small. At zoom 1 and below those digits are hard or impossible to read; the label and list carry it.
- At zoom 0.4 the 200 px label is much wider than the table.

### Not checked
- Windows and macOS fonts (Ming, after merge).
- A real server, two browsers, a real phone, a screen reader, Firefox, Safari.
- Night tint; a walking (moving) character behind the table (only a standing one); tall furniture next to the table (the `eraseMask` call has no own test); zoom 4 after the last changes.
- `CheckinPage` wiring has no test of its own (read the diff).

### Out-of-plan files
None. (`no-literals.test.ts` was in the plan and did not need a change.)

### Follow-ups (noticed, not done)
- Follow tags do not give way to the cards.
- The Capture PNG does not include the cards (left out on purpose by the plan's scope).
- SIM-295 should add its machine boxes to the `avoid` list in `RoomMap`.

### Scope self-check
- Could the diff be smaller? No: it follows the plan's parts.
- Diff size: modified files +463 / -20; new files about 1,070 production and demo lines and 750 test lines.

## Rework 1 (review attempt 1)

### Files touched
| File | Required because |
|---|---|
| `src/ui/gaming/LotteryDialog.tsx` | finding 1: `focusTarget`; `fallbackFocus` also takes an ordered list (a string behaves as before) |
| `src/ui/xidach/XidachHost.tsx` | finding 1: button, then chip, then map frame |
| `src/ui/roomlayout/RoomMap.tsx` | findings 1-3 and nits: `data-map-frame`; follow-tag boxes; the table's art as a tag obstacle during a round; jukebox and lifted Buy button in `avoid` |
| `src/lib/sprites/follow.ts`, `src/ui/roomlayout/FollowTags.tsx` | finding 2: a follow tag that meets the label or button is lifted above it |
| `src/lib/sprites/tag-layout.ts` | finding 3: with the art as an obstacle, a seat tag could still be forced onto it; when obstacles alone fill every row above, it goes below |
| `src/lib/xidach/scene.ts`, `src/ui/checkin/XidachTableList.tsx` | finding 4: a choice made with no round binds to the next round only |
| `src/ui/roomlayout/KioskOverlay.tsx` | nit: `kioskBuyLift` shared with `avoid` |
| `screenshots/reveal-arena-people.png` | retaken (the only one that changed visibly) |

### Tests added
`LotteryDialog.test.ts` (focus order), `follow.test.ts` (lift, pill, cards, one height along a walk),
`tag-layout.test.ts` (goes below), `scene.test.ts` (two rounds), `RoomMap.test.tsx` (frame attribute, obstacles with a seat
below, jukebox and lifted Buy button), `XidachCards.test.tsx` (`eraseMask` wiring).
The CheckinPage wiring has no test: there is no harness for that page.

### Checks
typecheck exit 0; check:layers 2920 files, no violations; format:check 3079 files correct;
test 1142 files passed, 1 skipped, 12458 tests passed, 7 skipped; build exit 0. `test:db` not run (no DB change).

### Browser (temporary dev page, removed)
- Focus: open form Escape -> button; table removed -> map frame; "Round closed" -> map frame; play sheet -> chip;
  result closed in the reveal -> map frame (arrow keys walk); waiting sheet -> chip.
- Walking tags: they rise onto and drop off the boxes once each way, no jump per step.
- List: a closed choice made while idle held for round 1 only; rounds 2 and 3 opened at the reveal.
- `/dev/roommap-busy`, 1x: p95 16.7-16.8 ms with and without the table.

### Out-of-plan files
`src/ui/gaming/LotteryDialog.tsx` (finding 1), `src/lib/sprites/tag-layout.ts` (finding 3; affects any map where obstacles
fill all rows above a head), `src/ui/roomlayout/KioskOverlay.tsx` (nit).

### Follow-ups
- At x0.6 with the table against the top wall and a seat two rows below, that seat tag still overlaps the table edge
  (about 17 px, betting): the label and button leave no free place.
- A walker in front of the table who meets neither box keeps their tag over the bottom card row.
- Second tab / device (review follow-up): left for SIM-288.

### Scope self-check
Only the four findings and the listed nits; no commit, no push.

## Rework 2 (review attempt 2)

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/tag-layout.ts` | new optional `table` list; without it the result is the old code's. A tag goes below only when a place above would be free without that list, the best one above is more than a tenth covered and a place below is free (unreserved first) |
| `src/ui/roomlayout/RoomMap.tsx` | label, button and art go in that list only while a round is on the table; otherwise label and button stay ordinary obstacles |
| `src/ui/roomlayout/SeatOverlay.tsx` | passes the list to `layoutTags`; emotes still avoid its boxes |

### Tests
`tag-layout.test.ts`: below under the table; above kept with an arena board or a "Move here" button 1 px short, and with the
table 1 px short; a later seat's slot stays free. `RoomMap.test.tsx` reads the new list.

### Same as origin/main without the list (throwaway script, removed)
500 random 16 x 14 rooms from the real `buildDrawList`, all 40 check-in zooms, each with none / arena board and hearts /
"Move here" buttons / both, a third of the tags with a pill: 80 000 layouts, 616 552 tags, 0 differences (with the list
omitted and with an empty list). Sensitivity check: passing those obstacles as `table` instead gave 4 018 differences.

### Browser
- `/dev/xidach/map`, 96 cases (390 and 900 px, four states, arena none/left/right, four zooms) against the Rework 1 code:
  only "Phúc" differs, back above the board (the reviewer's case: y 121 -> 1).
- Finding 3 at 390 px, zoom 0.6 (temporary page, removed): the seat tag under the table is off the cards, below the label.
  A quarter-covered limit left it 17 px over the cards, hence a tenth.

### Checks
typecheck exit 0; check:layers 2920 files, no violations; format:check 3079 files correct; test 1142 files passed,
1 skipped, 12460 tests passed, 7 skipped; build exit 0. `test:db` not run.

### Out-of-plan files
`src/ui/roomlayout/SeatOverlay.tsx` is in this rework for the new list; `tag-layout.ts` as in Rework 1.

### Follow-ups
As in Rework 1 and the review; the nits are left.

### Scope self-check
Only the one finding; no commit, no push.
