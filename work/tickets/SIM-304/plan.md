Status: READY

# Plan — SIM-304: Walk to your chair and sit at the xì dách table (GAM-16, PRE-09)

This plan covers the first of two slices (see *Split proposal*): walking, sitting, coming back. The second slice, SIM-304.1, covers names against cards and makes the set placeable. After this slice the set still cannot be placed.

## Scope summary
`docs/spec-v1.md`, GAM-16 *Sitting at the table* (:4358-4399):
- *Walking to the chair* (:4359-4363): the character walks to its chair after the member's own accepted open or bet.
- *The walk never decides anything* (:4364-4367): the round does not wait for it.
- *One owner per chair* (:4368-4371) and *Not playing* (:4372-4373): text for someone who clicks a chair that is not theirs.
- *Walking away and back* (:4374-4377): by click, arrow or **Back to my chair**; nobody is pulled back.
- *When the round ends* (:4378-4379); *Reduced motion* (:4392); *Keyboard, screen reader, phone* (:4393-4395).
- PRE-09 (:2309-2310): "A chair of a xì dách table is a destination only for the participant it belongs to". D269: sitting is for participants; they may walk away.

## Acceptance criteria → verification
| # | Criterion (ticket) | How the reviewer verifies it |
|---|---|---|
| 1 | After an accepted open or bet the character walks the shortest path and sits; a refused one does not move | `round-flow.test.ts`, `ownMove.test.ts`; GIF from the dev demo |
| 2 | Only the tab that sent it, once per round, never on reload or in another tab; the round never waits | `round-flow.test.ts` › accepted answers; no call from followed state |
| 3 | Return by click, arrow or **Back to my chair**; nobody is pulled back | `ownMove.test.ts`, `chairs.test.ts`; demo |
| 4 | Clicking a chair that is not one's own moves nobody and shows the text | `ownMove.test.ts`, demo screenshot |
| 5 | Seven people, long names, five cards: nothing covers a card; lower tags below | **SIM-304.1** |
| 6 | Reduced motion places without a walk; "You are at the xì dách table" is said once | `ownMove.test.ts`; both live regions read in the code and in the demo |
| 7 | At 390 px the whole set can be panned into view and both Back buttons fit | Demo screenshots at 390 px |

## Ming verification after merge
None for this slice (the set is not placeable). After SIM-304.1: a real phone, a screen reader, two browsers in one round.

## Choices for Ming
| # | Choice | Default | Alternative |
|---|---|---|---|
| 1 | Someone from an earlier round has to give up the chair | They read once: "A player in the new round has this chair, so you stood up." | No message, as for the bamboo bench (D268) |
| 2 | A player in the round clicks another player's chair | "That chair is another player's." The spec text "Open or join a round" would be wrong for them | The spec text for everyone |
| 3 | The sheet after a bet | Stays open, although it hides the walk on a phone | Close it after the bet |
| 4 | Two PRs instead of one | Yes | One large PR |

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/chairs.ts` (new) | Own chair from a round view, chair tiles of the set | AC1, AC3, AC4 | No |
| `src/lib/sprites/move.ts` (`Rest`, :363, :399) | `Rest` keeps the chair index; chair label; `revalidate` compares the index | AC6; moved table | No |
| `src/lib/sprites/move-input.ts` (:22) | `MoveHandle.toChair(tile)` | AC1, AC3 | No |
| `src/ui/roomlayout/ownMove.ts` | Walk to the own chair, re-send, refusal, displacement | AC1 to AC4, AC6 | No |
| `src/ui/roomlayout/sceneMove.ts` (:89) | Text for a chair that is not one's own | AC4 | No |
| `src/ui/roomlayout/RoomMap.tsx` (:153-179, :534-556, :1036-1061) | Pass chair props, handle, click order, report "away from chair" | AC1, AC3, AC4 | No |
| `src/ui/roomlayout/XidachNames.tsx` | The own place name lets the click through to the chair | AC3 | No |
| `src/ui/xidach/round-flow.ts` (:146-150, :205-296, :352-361) | `onAccepted(round)` | AC1, AC2 | No |
| `src/ui/xidach/useXidach.ts` | Pass `onAccepted` on; expose the own round and its clock | AC1, AC3 | No |
| `src/ui/xidach/XidachHost.tsx` (:262-267) | Arrival line in the dialog's live region | AC6 | No |
| `src/ui/checkin/CheckinPage.tsx` (:525, :662, :796-821, :980-1049) | Wire it; the button; the notice | AC1, AC3, AC4 | No |
| `src/ui/checkin/usePositions.ts` (:43) | `not_your_chair` in `NO_REPEAT`; re-read when the layout version changes | Refusals; reach gap found in SIM-303 | No |
| `src/ui/checkin/position-answers.ts` | Hand `not_your_chair` to the map | Refusals | No |
| `src/ui/copy/movement.ts` | Button, label, arrival, no path, other player's chair, displaced | AC3, AC4, AC6 | No |
| `src/app/dev/xidach/map/page.tsx`, `src/app/dev/xidach/map/XidachMapDemo.tsx` | Real `RoomMap` with movement at the large set | Screenshots and GIF | No |
| `docs/spec-v1.md` | :4371 choice 1; :4372-4373 choice 2; change log | Spec is the source of truth | No |
| `work/tickets/SIM-304/screenshots/*` (new) | Desktop, 390 px, GIF | UI PR rule | No |

Tests: `src/lib/xidach/chairs.test.ts` (new), `src/lib/sprites/move.test.ts`, `src/ui/xidach/round-flow.test.ts`, `src/ui/roomlayout/ownMove.test.ts`, `src/ui/roomlayout/sceneMove.test.ts`, `src/ui/checkin/usePositions.test.ts`, `src/ui/checkin/position-flow.test.ts`. If one of the existing files has another name, use the test file next to the module and record it.

**17 product, demo and doc files, 7 test files.** No file matches a High path.

## Data model / migration
None.

## API contract
None new. Uses 409 `not_your_chair` of `POST /api/rooms/[id]/position` (SIM-303).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `chairs.test.ts` › banker 0, player own seat, spectator none; old table none; cancelled none; until `deadlineAt` by the server clock, then none | AC1, AC3 |
| `round-flow.test.ts` › fires once for: open ok, bet ok, recovered open, recovered bet, recovery after a retry or a closed sheet | AC1, AC2 |
| `round-flow.test.ts` › the sixth bet returns a round already dealt or finished: still fires within the reveal | AC1 |
| `round-flow.test.ts` › does not fire for: refusal, open cancelled meanwhile, empty round being withdrawn, followed state, reload, another tab's bet, after dispose | AC1, AC2 |
| `ownMove.test.ts` › `toChair`: shortest path; re-routes a running walk; no path: stays with "Can't reach your chair"; already on the chair: re-sends the write; reduced motion: placed at once | AC1, AC6 |
| `ownMove.test.ts` › the own chair is a target although an earlier sitter is drawn there; other chairs are blocked for click, arrow and fallback | AC3, AC4 |
| `ownMove.test.ts` › reload adopts a stored chair with no walk and no announcement, also after the round | AC2, AC6 |
| `ownMove.test.ts` › `not_your_chair`: stands beside the chair, or at home, with the text; a lost write: stays, and the button is offered | AC3 |
| `ownMove.test.ts` › displaced: notice once; none when another tab of the same person walked away | Choice 1 |
| `move.test.ts` › moved table: a chair with another index is not kept | SIM-303 step 6 on the client |
| `usePositions.test.ts` › `not_your_chair` is not repeated; one re-read when the layout version changes | Refusals, reach |

## Approach
1. **Trigger.** `onAccepted` is separate from `onShow`, which is skipped when the sheet is closed. The flow remembers this tab's lost request; a recovered round counts only if it matches (bet: same round and you are a player; open: you are the banker, same room). One call per round id. Never derived from followed state, `/me` or the room read alone.
2. **Page.** Calls `toChair` only if this tab steers the character, the shown room is the round's room and the table is the large one. Otherwise nothing is kept for later; the button is there.
3. **Taken spots.** Remove the own chair from `takenSitSpots` and add every other chair, except the one the viewer sits on. `applyRemote` must not use this extended list, or a reload would refuse a former player's stored chair.
4. **Click on a chair not one's own:** checked before `clickAction`. Text in the existing `role="status"` line under the map. No round, or not in it: "Chairs are for players. Open or join a round to sit here." In the round: choice 2.
5. **Back to my chair** (`aria-label` "Walk back to my chair"), beside **Back to my seat** in the wrapping row. Shown when an own chair exists, the member is checked in to this room, and the character is not on or walking to the chair, or the write was lost. Own condition: `isAway` is false in lobbies, where this button must also work. If it disappears while focused, focus goes to the map.
6. **Refused or lost write.** `not_your_chair` moves the character beside the chair or home, like `spotTaken`. On a lost write it stays; a click or the button re-sends, and SIM-303 accepts a repeat.
7. **Displaced.** Notice only if this tab's last confirmed position was a chair, the adopted own entry is elsewhere, and the same snapshot shows another member on that chair. SIM-303 sends one signal after all changes, so one snapshot holds both.
8. **Announcement.** "You are at the xì dách table" once per arrival. The map's live region is inert while the modal sheet is open, so the line also goes to the dialog's live region; not repeated when the sheet closes.
9. Rules: R1 (`chairs.ts` is pure, `ui` imports only `lib`), copy in `src/ui/copy/`, R4, R5.

## Specialist input used
- `consult-ux-architect.md`, `consult-frontend-developer.md`: trigger on the accepted answer, separate callback, re-sends, chair button with its own condition, second live region, chairs added to the taken list, real map instead of the sitters demo. Their notes on names, tags and hats go to SIM-304.1.

## Assumptions
- **Builds on the SIM-303 plan:** `SitSpot.chair`, 409 `not_your_chair`, accepted repeats, one signal after a displacement. Start only after SIM-303 is merged.
- The reach gap after a layout save (SIM-303 plan) is only reduced here by the re-read; the server fix is a follow-up bug.
- Hotspots: SIM-299 (PR open) changes map code and SIM-296 is in progress; its files were not checked. Expect a rebase in `RoomMap.tsx`, copy and the spec change log. Merge SIM-299 first.

## Blocking questions
None. The choices above have defaults.

## Split proposal
The ticket is larger than M: this slice alone is estimated at 400 to 500 changed product lines. The orchestrator creates **SIM-304.1** (M, `ui`, `ux`), depending on SIM-304. `main` is releasable after each: only the last commit of SIM-304.1 makes the set placeable.

**SIM-304.1: names and cards, then offer the set** (AC5, and AC7 again with names)
1. *One label per person.* The place name disappears only when that participant (member id from the round read, not just anyone) rests on the chair; then the tag shows the name.
2. *Tags of people on chairs.* Width of the place names (60 px × zoom), cut with the full name on hover and focus, hidden below zoom 0.5 like the place names. Above the head for the upper and side chairs, side tags growing outwards; below the feet for chairs 5 and 6.
3. *Pill, bubble, emote.* Between the feet and the tag for chairs 5 and 6. The state label and **Open** button go above the highest upper tag.
4. *Hats and pets.* A box test on the real frames of `office.json` against `cardBoxes` (`table-art.ts:43-51`), zoom 0.5 to 4, table at the bottom wall. From the code: cards of the lower seats end at y 109.6 and a seated body starts at y 121, so a plain character is clear. **Not verified:** tall hats, uploaded items, and the 32 × 48 pets. If one overlaps, clear the card area for characters on chairs only.
5. *The flip, last.* `OFFERED_XIDACH_TABLE = XIDACH_LARGE_KEY`.
6. *Texts.* Old-table hint adds "It cannot be placed again once removed." (choice for Ming, default yes). Limit text: "A room can have only one xì dách table. Remove the one that is there first."

| File (SIM-304.1) | Change |
|---|---|
| `src/lib/sprites/follow.ts` | Tag side and width for people on chairs |
| `src/lib/xidach/name-places.ts` | Leave out a seated participant |
| `src/ui/roomlayout/FollowTags.tsx`, `src/ui/roomlayout/XidachNames.tsx`, `src/ui/roomlayout/RoomMap.tsx` | Draw it |
| `src/lib/sprites/depth.ts` | Only if the box test finds an overlap |
| `src/lib/sprites/xidach.ts` (:13) | The flip |
| `src/ui/copy/xidach.ts` (:40), `src/ui/copy/api.ts` (:38), `src/ui/copy/roomlayout.ts` (:123) | Texts |
| `src/app/dev/xidach/map/XidachMapDemo.tsx` | Seven people, long Vietnamese names, five cards |
| `docs/spec-v1.md` | :4250 hint, :4226-4227 limit text if quoted there, :4388-4390 tags hidden below 0.5, change log |

Tests: `follow.test.ts`, `name-places.test.ts`, `FollowTags.test.tsx`, a new box test `src/lib/xidach/chair-boxes.test.ts`, `no-literals.test.ts` (:40, :50). For the flip: `xidach.test.ts:38`, `palette.test.ts:86` and `:277`, `XidachSection.test.tsx:79`, `layout.db.test.ts` (:913-938 places old tables by default, :943, :972); check `place-tool.test.ts`.

Before the release of SIM-304.1:
- Whoever deploys runs the query from SIM-302's security review: `select c.org_id from map_item_catalogs c where not exists (select 1 from map_items m where m.org_id = c.org_id and m.builtin_key = 'table.xidach.large');`. Rows mean a separate backfill migration (High path) first.
- After Admins place large tables, rolling back to an image from before SIM-302 removes them at the next layout save.
