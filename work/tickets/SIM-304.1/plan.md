Status: READY

# Plan — SIM-304.1: Seated people, names and cards at the xì dách table; offer the table to Admins (GAM-13, GAM-16)

The plan follows the approved outline (`work/tickets/SIM-304/plan.md`, *Split proposal*). It is not identical to it: read *Differences from the approved outline* first. Four entries there change what users see, so the merge approval has to be confirmed. Nothing was run for this plan; numbers come from the code and `office.json`.

## Differences from the approved outline
| # | Outline | This plan | Users see it? | Scope? |
|---|---|---|---|---|
| D1 | "Pill, bubble, emote. Between the feet and the tag for chairs 5 and 6" | Only the status pill goes there. The chat bubble stays above the head and the emote beside or above the pill, as today. A bubble under the chair would push the name far away; GAM-16 lets both cover a card for a moment | **Yes** | No |
| D2 | Nothing about a set against a wall | Top wall: with no room above the head, the tag of an upper chair lies over the body, face free. Bottom wall: the tag of a lower chair lies over the legs | **Yes** | No |
| D3 | Pill always shown | The pill becomes icon-only, then hidden, where it would cover a card or another label or leave the map (mainly at a wall and at low zoom) | **Yes** | No |
| D4 | Tag has the width of the place names | Also their height (16 px, not 22) and no green dot: at zoom 0.5 a tag is only 30 px wide. Dark colours as on other tags | **Yes**, small | No |
| D5 | "One label per person" | Means at the table. A participant walking elsewhere keeps the normal tag on the character (PRE-09, :2341), while the name also stays at the place, as today | No change from today; a reading of AC3 | No |
| D6 | Tag side and width in `follow.ts` | They are computed in `name-places.ts` and drawn by `XidachNames`, which already has shortening, hover, focus and arrow keys. `follow.ts` only places pill, bubble and emote around them | No | No |
| D7 | File list | Added: `chairs.ts` (who is on which chair); conditional: `xidach-board.ts`. More tests | No | No |
| D8 | `palette.test.ts:277` changes with the flip | It does not: it tests `paletteEntries()`, which does not use the offered table | No | No |

The flip, both texts, "hidden below zoom 0.5", the side of each tag, the label above the upper tags, and "clear the card area only if the box test finds an overlap" are as in the outline.

## Scope summary
- GAM-16 *Cards and names* (`docs/spec-v1.md:4393-4398`): "While the participant is not on the chair, their name shows at the place. At rest, no character, pet, name tag, status pill, state label or button covers a card, with 7 people, long Vietnamese names and at every zoom; long names are shortened, in full on hover or focus. For the two lower chairs the name tag and status pill therefore sit below the character."
- GAM-16 *Pets* (:4399): "never on the table top".
- GAM-13 *Old 3 × 2 tables* (:4250-4254): the old table "leaves the palette when the new item appears and cannot be placed again; saving a room that already has one still works", and the section marks each room that has one.
- LAY-07 *Xì dách table* (:892-899): one per room, no custom art for the set. D269.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Seven people, long names, five cards: no character, pet, tag or button at rest covers a card, from zoom 0.5 | `chair-boxes.test.ts`, `name-places.test.ts`, `xidach-board.test.ts`; demo screenshots at 0.5, 1, 2. Limit for the round's label and button: see *Assumptions* |
| 2 | Lower chairs: tag below; side tags grow outwards | `name-places.test.ts` › sides; demo |
| 3 | A name shows once at the table; in full on hover or focus | `chairs.test.ts` › who is on which chair; `XidachNames.test.tsx`; demo with one person away |
| 4 | Palette offers the new table only; the section marks rooms with an old one | `palette.test.ts`, `xidach.test.ts`, `XidachSection.test.tsx` |
| 5 | Old tables stay and their rooms can be saved | `layout.db.test.ts` (`pnpm test:db`, local database or CI); old-table screenshot unchanged |

## Ming verification after merge
- A real phone, a screen reader, and two browsers in one round.
- An Admin places the new table in a test room, and saves a room that has an old one.
- Before the release: *Release notes* below.

## Choices for Ming
| # | Choice | Default | Alternative |
|---|---|---|---|
| 1 | A player who walks away: their name stays at the table and also above the walking character | Yes, both, as today | No name above the walking character while the round runs |
| 2 | Table against a wall: no room for the "busy" or "in a call" label beside a seated person's name | Hide that label there; the name stays | Keep it, although it can cover the person or a card |
| 3 | Chat bubble of the two lower players | Above the head, so it covers cards for a few seconds | Under the chair, with the name further down |

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/name-places.ts` | `chairTags()` and `chairTagSlots()`; `namePlaces` leaves out a seated participant | AC1 to AC3 | No |
| `src/lib/xidach/chairs.ts` | `chairPeople()`: who rests on which chair, and whether it is their place | AC3 | No |
| `src/lib/sprites/follow.ts` (:54-68, :156-212) | `FollowEls` takes a fixed tag and pill box for a chair sitter; bubble and emote follow them | AC1, AC2 | No |
| `src/ui/roomlayout/FollowTags.tsx` (:42-103) | No own tag for a chair sitter; compact or hidden pill | AC3 | No |
| `src/ui/roomlayout/XidachNames.tsx` | Draws place names and chair tags in one group | AC2, AC3 | No |
| `src/ui/roomlayout/RoomMap.tsx` (:1070-1118, :1437-1466) | Wiring; the round's label keeps off the tag slots | AC1 to AC3 | No |
| `src/lib/sprites/xidach.ts` (:12-13) | **Last step:** `OFFERED_XIDACH_TABLE = XIDACH_LARGE_KEY`, and its comment | AC4 | No |
| `src/ui/copy/xidach.ts` (:41) | Hint adds "It cannot be placed again once removed." | AC4 | No |
| `src/ui/copy/api.ts` (:38), `src/ui/copy/roomlayout.ts` (:123) | "A room can have only one xì dách table. Remove the one that is there first." | Outline 6 | No |
| `src/app/dev/xidach/map/XidachMapDemo.tsx` | `seated=1`: seven people on the chairs of the real map, long names, hats, 32 × 48 pets, statuses; `away=1`; `edge=bottom`, `edge=right` | Screenshots | No |
| `docs/spec-v1.md` | :4253 hint; :4393-4398 one label, D1 to D3, tags hidden below 0.5; :2341-2342 pointer; change log | Spec is the source of truth | No |
| `work/tickets/SIM-304.1/screenshots/*` (new) | See step 8 | UI PR rule | No |
| `src/lib/sprites/depth.ts` | **Only if** the box test finds an overlap | Outline 4 | No |
| `src/lib/sprites/xidach-board.ts` (:21) | **Only if** the sweep shows the label covering more card area than before: raise `CARD_COST` | AC1 | No |

**12 product, demo and doc files plus screenshots; 2 more only if a test asks for them.** No High path.

Not changed, checked: `palette.ts:55-62` and `save.ts:293-321` already take the offered key; `XidachSection.tsx:49` shows the hint by itself after the flip; `place-tool.test.ts:272-291` places the old table through the editor's pure function, which does not check the offer.

## Data model / migration
None.

## API contract
No new endpoint or code. After the flip, `PUT /api/rooms/[id]/layout` answers the existing 422 `layout_item_hidden` for a new old table and accepts a new large one.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/xidach/chair-boxes.test.ts` (new) › real `office.json`, `walkerOps` for seven sitters in every sitting pose, each bundled hat and each hair style: no frame box meets a card box, zoom 0.5 to 4 in steps of 0.1 | AC1 |
| same › uploaded top, headwear and face through `sheetFrames` with every cell present | AC1 |
| same › every pet except the Butterfly, `sit` and `sleep`, for seven owners through `offSeatRests` on the real walk grid; set in the middle, at each wall and in a 7 × 5 room; also with the side tiles taken | AC1, pets |
| same › the "zzz" of a sleeping pet, frames 0 to 2 | AC1 |
| `name-places.test.ts` › `chairTags`: side and growth for the seven chairs; none below 0.5 or on the old table; no tag or shown pill meets a card or another tag or leaves the map, in the middle and at each wall, all statuses | AC1, AC2 |
| `name-places.test.ts` › top wall: tag at the place spot; bottom wall: at the map's edge; pill full, icon-only, hidden | D2, D3 |
| `chairs.test.ts` › `chairPeople`: seated participant (tag only); walking there (place only); away (place); someone from an earlier round on another's chair (their tag and the owner's place name); no round (tags of those still seated); sofa sitter and old table (none) | AC3 |
| `follow.test.ts` › fixed box: tag element stays hidden; pill at its box; bubble above the head for 5 and 6, above the pill or tag for the others; without a fixed box the results are as before | AC1, AC2 |
| `FollowTags.test.tsx` › a chair sitter has no second name and no `data-follow-tag` here | AC3 |
| `XidachNames.test.tsx` › one tab stop over both kinds; full name on hover and focus; an own place name lets the click through, an own tag does not; the button stays mounted when a person sits down | AC3 |
| `RoomMap.test.tsx` › slots of all seven chairs reach `xidachPlaces`, the same with nobody seated; old table: its arguments unchanged | AC1 |
| `xidach-board.test.ts` › with the slots: no card covered from zoom 0.9 in the rooms SIM-302.1 swept, and below that not more than without them | AC1 |
| Flip: `xidach.test.ts:38-41`; `palette.test.ts:86` (default is the new table); `XidachSection.test.tsx:75-87` (hint by default, new text); `no-literals.test.ts:41, :51` | AC4 |
| Flip: `layout.db.test.ts` :921-940 pass the old key as `offered`; :942-945 labels; :972-977 becomes "by default the large set is placed, a new old table is refused, a stored one is saved and moved" | AC4, AC5 |

**13 test files, one of them new.** Tests that pin today's state are changed only in the flip commit.

## Approach
Distances are room px from the set's top left corner unless marked "screen".

1. **Who is on a chair.** `chairPeople(motions, round)` takes the own and remote motions. A person is on chair *n* when `walk === null`, `rest.kind === "sit"` and `rest.chair === n`. The participant of a chair is the member id in `tableRead.state.round` (`banker`, `players[].seat`); compare with `motion.memberId`. Do not add member ids to `XidachScene`. A place name goes only when that participant rests there; while they walk to it, it stays.
2. **The tag of each chair.** Width up to 60 × zoom, 16 screen px high, as wide as its letters.
   | Chair | Tag | Growth |
   |---|---|---|
   | Banker, 1, 2 (top) | bottom 2 screen px above the head | centred on x 112, 48, 176 |
   | 3 (left) | bottom 2 screen px above the head | right edge at x 32, grows left |
   | 4 (right) | same | left edge at x 192, grows right |
   | 5, 6 (bottom) | top 2 screen px below the feet (y 160), after the pill if shown | centred on x 80, 144 |

   Use a fixed head line per direction from the body frames (-8, 55, 121), not the person's hair, so tags line up. Side cards start at x 38 and end at 186, so side tags cannot reach them at any zoom.
3. **Against a wall.** Top: with less than 18 screen px above the head, use the place-name spot (`POINTS`, y 34, up), which ends above the cards. Bottom: tag bottom at the map's edge. Left and right: cut at the edge, as place names are today.
4. **Pill.** Above the tag for the top and side chairs, between feet and tag for 5 and 6. Place all tags first, then each pill: full, icon-only (28 px), hidden; the first that meets no card, tag or other pill and stays in the map.
5. **Drawing.** `XidachNames` renders both kinds in chair order as one group with one tab stop. A person's own chair keeps its React key when place name turns into tag, so focus is not lost. The chair tag carries `data-follow-tag={followKey}`, so finding a colleague still flashes it. `FollowTags` keeps a hidden, empty element for a chair sitter to register pill, bubble and emote. With no round, people still seated keep their tags. Tags work from the placed set, also before the room read arrives.
   - *Screen reader:* the button text is the full name in the existing group "Players at the Xì dách table"; tags in `FollowTags` stay `aria-hidden`, so nothing is read twice. No live region changes.
   - *Touch and mouse:* only the visible name takes the pointer. A tap shows the full name.
   - *Seat tags:* add the shown chair tags to `tableObstacles`, so the tag of a desk just below the set moves away.
6. **The round's label and button.** Always reserve the slots of all seven tags (`chairTagSlots`), so the label does not jump when somebody sits. The upper slots extend `setArt` upwards, plus pills that are shown; the side and lower slots join `avoid`. The 8-fold card cost stays unless the sweep asks for more.
7. **Hats, uploads, pets.** Expected from the frames: no overlap. The head layers are drawn at the head anchor, so a hat's box starts at y 125 or lower on chairs 5 and 6; bodies start at y 121; a 32 × 48 pet beside or on the chair starts at y 112; the lowest cards end at y 109.6. Beside the table everything ends at x 32 and cards start at x 38. The set has no "tall hat" that rises above the head frame, uploads included. If a test still finds an overlap, erase the card boxes from the painters of chair sitters and their pets in `depth.ts`; walkers and Butterflies stay as they are.
8. **Screenshots** (demo, `next dev`): seven seated with hats, tall pets, statuses and five cards at 0.5, 1, 2 and at 390 px; one player away; top and bottom wall; one full name on focus; old table before and after (must be the same).
9. **The flip, last commit.** Change the constant, the three texts and the pinned tests together. Check in the editor code and tests:
   - a room with an old table: placing the new one gives `xidach_table_limit` and the new text; removing the old one first works, and one save swaps them;
   - the old table can be moved and saved, and undone within the editor before a save; once removed and saved it cannot return;
   - an org that hid the old item still gets the new one, and an Admin can hide the new one;
   - custom art: an old table keeps its own art; the set refuses it (`map-items/edit.test.ts:130`, `image.test.ts:195`, no change).
10. **Below zoom 0.5** neither place names nor chair tags and their pills show. Bubbles and emotes stay.

Rules: R1 (`src/lib/**` stays pure, `ui` imports only `lib`), R4, R5, R6 and R7 untouched, copy in `src/ui/copy/`. A changed file under `src/server/` (a test) triggers `security-ai-generated-code-auditor`.

## Release notes
- **Query 2 of M-302** (`work/ming-todo.md:306`), read-only, by whoever deploys, on the production database after the version with SIM-302 is live and **before the version with this ticket**: it must return no row. A row is an org without the new table, and after the flip that org could place neither table. Then stop: a small backfill migration (High path) comes first. The item says "the release with SIM-304"; the orchestrator changes it to SIM-304.1.
- **Rollback.** Going back to a version that has SIM-302 is safe: placed sets stay and can be saved, but no new one can be placed. Going back to an image from before SIM-302 removes a placed set at the next save of that room's layout. Prefer a forward fix once Admins have placed one.

## Specialist input used
- `SIM-304/consult-ux-architect.md`: side growth, pill away from the table, one label, label above the upper tags, both kinds hidden below 0.5, both texts. Adopted.
- `SIM-304/consult-frontend-developer.md`: member id rather than any sitter; always below for 5 and 6; hover and focus; masking only if needed; flip tests. Adopted, except `palette.test.ts:277` (D8).
- `SIM-304/impl-log.md`, `SIM-302.1/review.md`: doubled names, label limits at low zoom.

## Assumptions
- **Limit of AC1:** below zoom 0.9 in a room hardly larger than the set, the round's label and button (200 × 36 and 104 × 44 screen px) do not fit beside the cards and may cover some (measured in SIM-302.1). This ticket does not make it worse. The map goes below 1.0 only when the room does not fit.
- A name tag of someone walking past may cover a place name for a moment (known, SIM-302.1).
- Hotspots: BUG-040, BUG-041 and BUG-049 are in PLANNING and may touch map code; no other ticket is in progress on the board. Expect a rebase in the spec change log.

## Blocking questions
None for the plan. Because D1 to D4 change what users see, the orchestrator confirms the merge approval with Ming before merging.

## Follow-ups (not in this ticket)
- At 390 px the zoom control covers part of the round's label. **Not a small label change:** the control is fixed to the frame, while the label scrolls with the map, so whether they meet depends on scroll and frame size. Keeping the label off one corner would fix only a map that fits the frame. It is also outside the outline. The table list beside the map shows the players.
- `MoveMarker` and `MoveCue` can share a React key (SIM-304 impl-log).

## Split proposal
None. Estimated 300 to 400 changed product lines, one implement and review cycle.
