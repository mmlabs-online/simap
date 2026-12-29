# Impl log — SIM-304.1

## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/name-places.ts` | `chairTags`, `chairTagSlots`, `meets`; `namePlaces` leaves out a seated participant (AC1 to AC3) |
| `src/lib/xidach/chairs.ts` | `chairPeople` (AC3) |
| `src/lib/sprites/follow.ts` | `ChairSlot`: fixed tag and pill box; bubble, emote, confetti around them |
| `src/ui/roomlayout/FollowTags.tsx` | No own tag for a chair sitter; compact or no pill |
| `src/ui/roomlayout/XidachNames.tsx` | Place names and chair tags in one group |
| `src/ui/roomlayout/RoomMap.tsx` | Wiring; label keeps off the seven slots and the shown pills; seat tags keep off chair tags |
| `src/lib/sprites/xidach-board.ts` | Conditional in the plan: `CARD_COST` 8 -> 1000 (see decisions) |
| `src/lib/sprites/remote.ts` | **Not in the plan** (see deviations) |
| `src/lib/sprites/xidach.ts`, `src/ui/copy/{xidach,api,roomlayout}.ts` | The flip and its texts, done after the box tests passed |
| `src/app/dev/xidach/map/XidachMapDemo.tsx` | `seated=1`, `away=1`, `edge=bottom`, `edge=right` |
| `src/app/dev/gaming/GamingDemo.tsx` | **Not in the plan:** `tables=small`, so the old-table hint can be shown |
| `docs/spec-v1.md` | Hint text, *Cards and names*, PRE-09 pointer, change log |
| `work/tickets/SIM-304.1/screenshots/` | UI PR rule |

`src/lib/sprites/depth.ts` was not needed: the box tests found no overlap of a character or pet with a card.

### Tests added / changed
- `lib/xidach/chair-boxes.test.ts` (new): real `office.json`; seven sitters in every sitting pose with each hat and hair style,
  uploaded top, headwear and face with every cell, every non-flying pet sitting and asleep with its "zzz" (middle, four walls,
  7 x 5 room, side tiles taken); zoom 0.5 to 4.
- `name-places.test.ts` (tags and pills: middle, walls, corners, own-size room, every status), `chairs.test.ts`, `follow.test.ts`,
  `FollowTags.test.tsx`, `XidachNames.test.tsx`, `RoomMap.test.tsx`, `xidach-board.test.ts` (label and button sweep), `remote.test.ts`.
- Flip: `xidach.test.ts`, `palette.test.ts`, `XidachSection.test.tsx`, `no-literals.test.ts`, `layout.db.test.ts`.
- The box tests (`chair-boxes`, `name-places`, `xidach-board`) take a few seconds together.

### Decisions and deviations from the plan
1. **`remote.ts`, 3 lines.** When no walk reaches a chair (a set against a wall), `reconcile` put the sitter on it without the
   chair number, so it got a normal follow tag lying across the set. Found in the wall screenshots. The number is now kept, as
   `revalidate` does. Outside the file list.
2. **`CARD_COST` 1000.** With the slots, 8 (and 16 to 512) let the label cover card area it did not cover before, below zoom 0.9
   in 9 x 7 and 11 x 9 rooms. 1000 makes a card the last thing covered. It only matters on the large set, where nothing is free.
   Changed by attempt 2 below (review Issue 1).
3. **Top wall below zoom 0.86:** a side tag at its planned height would overlap the fallback upper tags. It is moved down just
   under them (it then reaches the side sitter's head; no card).
4. **Emote of the two lower chairs** goes above the head, not above the pill: the pill is under the chair there, so "above the pill"
   would be the middle of the character.
5. A participant's place name is dropped where someone else's tag lies on the same spot (upper chair, top wall, a guest on it,
   participant away). The list beside the map still has the name.
6. The pill is not tested against the cards in code: by geometry no pill position can reach one (above the tags, outwards at the
   sides, below the set). The first version had the check; no test could fail without it, so it was removed. The sweep in
   `name-places.test.ts` asserts that no tag or pill meets a card.
7. The label keeps off the place names of all participants, seated or not, so it does not move when one sits.
8. `ChairSlot` needs no `below` flag: bubble and emote go above the pill or tag only when that box starts above the head.

### Checks (actual output summary)
- format:check: all matched files use the correct format (3214 files)
- check:layers: 3045 files, no violations
- typecheck: exit 0
- test: 1199 files passed, 1 skipped; 13365 tests passed, 7 skipped (`tug/runner.test.ts` included)
- build: exit 0
- test:db `layout.db.test.ts`, `src/server/xidach`: 8 files, 263 tests passed (with `src/server/map-items`: 11 files, 331 passed).
  The local Postgres cluster was down; it was started for this and stopped afterwards.

### Each rule broken on purpose, then restored
Each break made the named test file fail. The files were restored by the script, and `git diff` was the same before and after.

| Rule | Break | Failing test file |
|---|---|---|
| Nobody is on a chair while walking | `m.walk !== null \|\|` -> `(removed)` (`chairs.ts`) | `chairs.test.ts` |
| Only a chair rest counts (no sofa) | `\|\| m.rest.chair === undefined) continue;` -> `) continue;` (`chairs.ts`) | `chairs.test.ts` |
| Participant by member id of the round | `const participant = owner(chair) === m.memberId;` -> `const participant = round !== null;` (`chairs.ts`) | `chairs.test.ts` |
| Participant before anyone else on a chair | `if (byChair.has(chair) && !participant) continue;` -> `if (byChair.has(chair)) continue;` (`chairs.ts`) | `chairs.test.ts` |
| Seated participant leaves the place | `(p) => !seated?.has(p.seat ?? 0),` -> `() => true,` (`name-places.ts`) | `name-places.test.ts` |
| Upper tags sit on a fixed head line | `[112, -8, "up"],` -> `[112, 0, "up"],` (`name-places.ts`) | `name-places.test.ts` |
| Side tags grow outwards | `[32, 55, "left"],` -> `[32, 55, "right"],` (`name-places.ts`) | `name-places.test.ts` |
| Lower tags below the feet | `[80, 160, "down"],` -> `[80, 100, "down"],` (`name-places.ts`) | `name-places.test.ts` |
| Top wall: upper tag at the place spot | `y = topWall ? spot - h : sy(line) - FOLLOW_GAP - h;` -> `y = sy(line) - FOLLOW_GAP - h;` (`name-places.ts`) | `name-places.test.ts` |
| Top wall: side tag kept under the upper tags | `if (topWall) y = Math.max(y, spot);` -> `(removed)` (`name-places.ts`) | `name-places.test.ts` |
| Bottom wall: tag at the map edge | `y = Math.max(0, Math.min(free, canvas.h - h));` -> `y = free;` (`name-places.ts`) | `name-places.test.ts` |
| Side tags cut at the map edge | `const w = Math.round(Math.min(canvas.w, left + width)) - x; /** No` -> `const w = width; /** No` (`name-places.ts`) | `name-places.test.ts` |
| No tags below zoom 0.5 or on the old table | `table.w === XIDACH_LARGE_W && zoom >= XIDACH_NAMES_MIN_ZOOM;` -> `true;` (`name-places.ts`) | `name-places.test.ts` |
| Lower slots include room for the pill | `if (grow !== "down") return box;` -> `return box;` (`name-places.ts`) | `name-places.test.ts` |
| Pill falls back to the icon | `[t.pillW, PILL_COMPACT_W]` -> `[t.pillW]` (`name-places.ts`) | `name-places.test.ts` |
| No pill where the wall moved the tag | `!t.pillW \|\| t.wall` -> `!t.pillW` (`name-places.ts`) | `name-places.test.ts` |
| Side pill grows outwards, clear of the cards | `t.grow === "left" ? t.box.x + t.box.w - w :` -> `t.grow === "left" ? t.box.x :` (`name-places.ts`) | `name-places.test.ts` |
| Pill meets no other tag | `, ...placed.filter((o) => o !== t).map((o) => o.box)]` -> `]` (`name-places.ts`) | `name-places.test.ts` |
| Pill meets no other pill | `...others, ...pills,` -> `...others,` (`name-places.ts`) | `name-places.test.ts` |
| Pill meets no given box | `[...others, ...pills,` -> `[...pills,` (`name-places.ts`) | `name-places.test.ts` |
| Pill stays in the map | `x >= 0 && x + w <= t.canvas.w && y >= 0 && box.y + box.h <= t.canvas.h` -> `true` (`name-places.ts`) | `name-places.test.ts` |
| Lower tag moves below its pill | `below ? { ...t.box, y: y + PILL_H + FOLLOW_GAP } : t.box` -> `t.box` (`name-places.ts`) | `name-places.test.ts` |
| A chair sitter never shows its follow tag | `followChair(e, e.chair, p, area); continue;` -> `followChair(e, e.chair, p, area);` (`follow.ts`) | `follow.test.ts` |
| Pill at its fixed box | `put(e.pill, pill.x + pill.w / 2, pill.y + PILL_H);` -> `put(e.pill, p.x, p.y);` (`follow.ts`) | `follow.test.ts` |
| No box: pill hidden | `else e.pill.style.visibility = "hidden";` -> `else put(e.pill, p.x, p.y);` (`follow.ts`) | `follow.test.ts` |
| Bubble above pill/tag only when they are above the head | `top !== null && top.y < p.y ? top : null` -> `top` (`follow.ts`) | `follow.test.ts` |
| Emote goes around the upper tag | `tag: over ? tag : null,` -> `tag: null,` (`follow.ts`) | `follow.test.ts` |
| No second name for a chair sitter | `<span key="chair" hidden ref={register} />` -> `<span key="chair" hidden ref={register} data-follow-tag={s.id} />` (`FollowTags.tsx`) | `FollowTags.test.tsx` |
| Compact pill as the slot says | `const compact = s.chair?.pill?.w === PILL_COMPACT_W;` -> `const compact = false;` (`FollowTags.tsx`) | `FollowTags.test.tsx` |
| No pill element without a box | `(!s.chair \|\| s.chair.pill)` -> `true` (`FollowTags.tsx`) | `FollowTags.test.tsx` |
| Own tag does not let the click through | `p.chair === own && !p.followKey` -> `p.chair === own` (`XidachNames.tsx`) | `XidachNames.test.tsx` |
| Tag carries data-follow-tag | `data-follow-tag={p.followKey}` -> `(removed)` (`XidachNames.tsx`) | `XidachNames.test.tsx` |
| Guest has its own key | `p.guest ? `guest-${p.chair}` : p.chair` -> `p.chair` (`XidachNames.tsx`) | `XidachNames.test.tsx` |
| Own chair keeps its key from place to tag | `p.guest ? `guest-${p.chair}` : p.chair` -> `p.followKey ? `t${p.chair}` : p.chair` (`XidachNames.tsx`) | `XidachNames.test.tsx` |
| Tags in the dark tag colours | `max-w-full truncate ${p.chair === own && !p.followKey ? "" : "pointer-...` -> `max-w-full truncate ${p.chair === own && !p.followKey ? "" : "pointer-...` (`XidachNames.tsx`) | `XidachNames.test.tsx` |
| Only characters drawn off their seat get a tag | `).filter((p) => followerById.has(p.key))` -> `)` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: seated participant has no place name | `places.filter((n) => !sat.has(n.seat ?? 0))` -> `places` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: place name gives way to a tag on its spot | `.filter((n) => !tags.some((t) => meets(t.box, n.box)))` -> `(removed)` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: guest is marked | `chairNames[i] = { ...n, guest: true };` -> `chairNames[i] = n;` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: chair slots reach FollowTags | `chair: chairSlots.get(f.id)` -> `chair: undefined` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: seat tags keep off chair tags | `...tags.map((t) => t.box),` -> `(removed)` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: seat tags keep off pills | `...tags.map((t) => t.box), ...pills,` -> `...tags.map((t) => t.box),` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: tags work without a round or read | `const chairSet = tablePx && cardTable(tablePx).large ? tablePx : null;` -> `const chairSet = table && cardTable(table).large ? table : null;` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: upper slots raise the set | `...slots.slice(0, 3).map((b) => b.y),` -> `(removed)` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: shown pills raise the set | `...pills.map((b) => b.y),` -> `...[],` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: side and lower slots kept off | `...slots.slice(3),` -> `(removed)` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: label keeps off shown pills | `...slots.slice(3), ...pills,` -> `...slots.slice(3),` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: label keeps off places also when seated | `...places.filter((n) => n.grow !== "up")` -> `...emptyPlaces.filter((n) => n.grow !== "up")` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| Label: a card goes last | `const CARD_COST = 1000;` -> `const CARD_COST = 8;` (`xidach-board.ts`) | `xidach-board.test.ts` |
| Box test: a card under a sitter is caught | `[89, 38],` -> `[89, 10],` (`table-art.ts`) | `chair-boxes.test.ts` |
| Box test: a card under a pet is caught | `[38, 68],` -> `[20, 68],` (`table-art.ts`) | `chair-boxes.test.ts` |
| A chair no walk reaches keeps its number | `...(chair !== undefined ? { chair } : {}),` removed from the fallback (`remote.ts`) | `remote.test.ts` |
| Flip: the large set is offered | `OFFERED_XIDACH_TABLE = XIDACH_TABLE_KEY` (`xidach.ts`) | `xidach.test.ts`, `palette.test.ts`, `XidachSection.test.tsx`, `layout.db.test.ts` (one failure each) |
| Flip: hint says it cannot be placed again | sentence removed (`copy/xidach.ts`) | `XidachSection.test.tsx` |
| Flip: table limit text | second sentence removed (`copy/api.ts`; also `copy/roomlayout.ts`) | `no-literals.test.ts` |
| Label and button off each other on the set (attempt 2) | `(o.cards ? CARD_COST : 4)` -> `4` (`xidach-board.ts`) | `xidach-board.test.ts` |
| No room kept for a button over dealt cards (attempt 2) | `&& !(cards?.large && dealt)` removed (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| Only dealt cards are avoided (attempt 2) | `(dealt ? cardPlaces : [])` -> `cardPlaces` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: the viewer on a chair gets a tag (attempt 2) | `ownMotion ? [ownMotion, ...remoteList] : remoteList` -> `remoteList` in the `chairPeople` call (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| RoomMap: a pill keeps off place names (attempt 2) | `emptyPlaces.map((n) => n.box)` -> `[]` (`RoomMap.tsx`) | `RoomMap.test.tsx` |
| Away name clear of the side tag (attempt 3) | `if (meets(box, tag))` -> never (`name-places.ts`) | `name-places.test.ts` |
| Raised name not on a guest (attempt 3) | `!(n.raised && sitterAt.has(n.seat!)) &&` removed (`RoomMap.tsx`) | `RoomMap.test.tsx` |

### Screenshots (`screenshots/`, deviceScaleFactor 2, real `RoomMap` through the dev demo)
`seven-2x`, `seven-1x`, `seven-05x`, `seven-390`, `away-2x`, `wall-top-1x`, `wall-top-2x`, `wall-bottom-1x`, `wall-left-1x`,
`wall-right-1x`, `full-name-focus-2x`, `hint-old-table`, `old-table-2x` and `old-table-2x-before` (base commit `ce73d625`; no
pixel differs between one base run and this branch).

### Could not verify
- A real phone, a screen reader, two browsers in one round, a room with a database.
- The palette and the "one table" refusal in the layout editor in a browser (no dev page); unit and DB tests only.
- Focus staying on the button when a place name turns into a tag, and the flash from finding a colleague, in a browser.

### Out-of-plan files
`src/lib/sprites/remote.ts` and its test, `src/app/dev/gaming/GamingDemo.tsx` (decision 1, and the hint screenshot).

### Follow-ups (noticed, not done)
- At zoom 0.5 the label covers part of the lower tags and pill, and the zoom control covers the label (small map, no room).
- A set against a wall leaves some chairs that no walk reaches (the editor already warns about the banker's, OQ-397).
- The plan's known items: the zoom control over the label at 390 px; `MoveMarker` and `MoveCue` key clash.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat`; about 475 added product and demo lines, the rest tests, spec and screenshots.

## Attempt 2 — 2026-12-29 (review should-fixes)

**Issue 1.** **Join** shows only in `betting` and **Open a round** only with no round (`tableButton`); no card is dealt in
either (only the seat discs are drawn). So on the set:
- betting: label and button lying on each other costs `CARD_COST`; no card places are passed;
- dealt (players, banker, reveal): the dealt card places are passed and no room is kept for a button that cannot come.
The old table is unchanged (no `cards` option, factor 4).

Numbers (sweep, set at every place, seven tags and pills, zoom 0.5 to 3, rooms 7 x 5 to 14 x 12):
- label on button: 0 (before: up to 82% of the button);
- label over dealt cards: 0 in rooms from 8 x 6; 7 x 5 up to 460 px² at zoom 0.5 and 275 at 0.6;
- price in betting: the label may lie over empty card places, tags or pills where nothing is free (seen in `join-11x9-06`);
- price at the deal: the label can move, as it loses the button it was placed with.
The new overlap test skips maps lower than label + gap + button (zoom 0.2 and below in the swept rooms).

**Issue 2.** Two `RoomMap.test.tsx` cases (own motion on a chair; a pill next to the place name of a participant away), and one
for what `xidachPlaces` is asked for per phase.

Files: `xidach-board.ts`, `RoomMap.tsx`, their tests, `XidachMapDemo.tsx` (`rows=9`, for the 11 x 9 screenshot), screenshots
`top-wall-06` and `join-11x9-06` (both opened; at 0.6 the zoom control covers part of the label, the known follow-up).


Checks: format:check pass (3215 files); check:layers 3046 files, no violations; typecheck exit 0; build exit 0;
test: Test Files  1200 passed | 1 skipped (1201); Tests  13374 passed | 7 skipped (13381). `test:db` not re-run (no server or SQL change).

## Attempt 3 — 2026-12-29 (review, after the fixes)

Below zoom 0.86 the side tag of chair 3 (4) lay on the name of seat 1 (2), in the middle and at the side and bottom walls.
A sweep of every chair's tag against every away name (zoom 0.5 to 1) found no other pair: none at the top wall, none for
chairs 5 and 6 at the bottom wall, other than a person on that same chair.

- **Fix:** the name of seat 1 or 2 goes up to the top of that side tag (at most 8 px, 0 from zoom 0.86; nothing changes
  from zoom 1). The tag was not moved out: against the left or right wall it is 16 px wide at zoom 0.5 and would get 9.
- A raised name is left out while someone from an earlier round sits on that very chair, so it never lies further over
  their face than before. That is the drop that remains; GAM-16 says so.
- Sweep: each participant away in turn, the other six seated, the set in the middle, at each wall, two corners and its own
  room: the away name meets no tag, pill or card. No impossible combination.
- Not measured: a person standing in the row behind the set can be up to 8 px further under the raised name.
- Seen, not changed: the own tag of an away person standing elsewhere can lie over a place name (their follow tag does not
  keep off the names). Follow-up.

Screenshot `away-player1-06` (opened): player 1's name shows beside the side tag. Demo: `away=p1`.

