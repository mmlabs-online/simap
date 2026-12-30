**SIM-308 UX consult (read-only; nothing run or changed)**

## Findings

**Code that would behave wrongly with two scenes**
1. Changing scene would be blocked. `sceneAsk` returns `none` for a member already on any scene place unless a free place was clicked (`/home/user/simap/src/lib/sprites/scene-spots.ts:78-83`). With several scenes, another scene's backdrop or keyboard button would do nothing (AC4). "Already in it" must mean in *that* scene.
2. The place list, area and texts are for one scene only:
   - `scenePlaces` returns every place in the room (`scene-spots.ts:33-37`), and `sceneOf` returns the first scene (`:17-27`).
   - A spot carries only `scene: true` (`/home/user/simap/src/lib/sprites/sit-spots.ts:56`).
   - `full` and `checkIn` come from a single `w.text` (`/home/user/simap/src/ui/roomlayout/sceneMove.ts:77,114`).
   - The server passes all places to the takeover (`/home/user/simap/src/server/positions/positions.ts:290-292`).
3. There is one overlay and one message (`/home/user/simap/src/ui/roomlayout/RoomMap.tsx:544`, `:1477-1485`). The bubble is positioned from that overlay's rect (`/home/user/simap/src/ui/roomlayout/SceneOverlay.tsx:24-25,40`).
4. The picture takes the first scene fixture and everyone on any scene place (`/home/user/simap/src/ui/roomlayout/useSceneCast.ts:84-88`).
5. The picture area is not a unique id. Its `y` is clamped to 0 (`scene-spots.ts:23`), so scenes in the same column at tile rows 0 and 2 get the same `x,y`. `ownPlaceKey` uses those values (`/home/user/simap/src/lib/scene-picture/cast.ts:51`).

**Existing rules that still hold**
- PRE-17: one labelled keyboard control, names fixed on rename, the full text, and the 10-minute takeover (`/home/user/simap/docs/spec-v1.md:2702-2720`).
- Characters behind a scene are hidden by it (`spec-v1.md:2724-2725`).
- "At most one scene per room" must go from LAY-07 (`spec-v1.md:931-933` and `:936`) and OQ-392 (`:6339`).

## Recommendations

**Identity and order (AC2, AC5, AC7)**
- R1. Give each placed scene its own id (fixture id or footprint origin, not the picture area). Put it on its spots and use it in the place key, picture, server takeover and React keys. Stable keys keep keyboard focus in place when the layout refreshes.
- R2. Keep one sorted list, by footprint row then column (top to bottom, left to right). Use it for numbering and DOM focus order, not `fixtures` array order. Keep the scene buttons together where the single button is now, before `SeatOverlay`. Draw-front order (lower on screen wins) is a separate rule used only for clicks.

**Labels (AC5)**
- R3. Number only when a kind appears twice or more: "Step into the Tết corner 1" and "Step into the Tết corner 2", or "Sit on the Tết bamboo bench 1" and "… 2". A single scene of its kind keeps today's label, also when another kind is in the room. Put the rule in `/home/user/simap/src/ui/copy/scene.ts` (D36). The numbers follow position, so an Admin moving a scene may renumber them. Record that in PRE-17.

**Clicks (AC2)**
- R4. Apply in this order:
  1. A real control (button or link) keeps its click.
  2. A tile that is a scene place goes to that scene.
  3. Otherwise, the front-most scene whose picture area contains the tile.
  4. Otherwise, the normal tile action.
- R5. A taken clicked place falls back to the next free place of the same scene only.
- R6. A viewer who is not checked in gets the `checkIn` text of the scene chosen by R4.

**Full and takeover (AC3)**
- R7. Show the existing text of the scene asked for, with no hint about another scene and no redirect. Show the bubble over that scene. A member already on a place elsewhere stays there.
- R8. For two of the same kind, keep the text unnumbered. The bubble position and the focused button's numbered label tell them apart.
- R9. After a refusal or `spot_taken`, take the scene and its text from the refused tile, including the retry (`sceneMove.ts:97,110-114`). The server picks the places from the scene of the tile sent, which also covers old open pages.

**Moving between scenes (AC4, AC6)**
- R10. From a place in A, or while walking to one, clicking B (backdrop, place or button) asks for a place in B. A is freed only when B accepts. Clicking A's own backdrop or button still does nothing.
- R11. The picture holds only the own scene's fixture, people, pets and name. Any change of scene, including between two of the same kind, changes the place key and cancels the countdown. An already open preview stays as it is.

**Editor and hidden scenes**
- R12. Allow a scene behind another (AC1: only existing rules). Add no warning or limit. State in PRE-17 that a scene's picture covers the 2 rows above its footprint, so stacked scenes need **at least 2 empty rows** between footprints for the rear one's places to stay clear. A tall character may still overlap visually, so check this in a screenshot.
- R13. Remove the `scene_limit` copy at `/home/user/simap/src/ui/copy/roomlayout.ts:126` and `/home/user/simap/src/ui/copy/api.ts:41`, as the ticket already lists.

**Tests to add to the plan**
- Two of the same kind side by side and stacked, including rows 0 and 2.
- A click on a rear place inside the front picture area.
- A to B by keyboard, while standing and while walking.
- B full while the member is on A: the member stays on A and the bubble is over B.
- Label and focus order after scenes are placed in reverse order.

## Risks
- **Rear scene hidden:** stacked with no gap, the rear scene and its people can be largely invisible. Its places remain invisible click targets inside the front picture, and its focus outline sits over the front art. The Admin only sees the overlap. I did not check how opaque the art is, or the editor's draw order and selection.
- **Pending request:** with a walk to B still pending, clicking A's backdrop returns `none` and may not cancel it. Only a click on the own place sends "stay" (`sceneMove.ts:82-85`). Test "latest click wins"; I did not trace the position queue.
- **Swapped scenes:** if an Admin swaps two scenes, positions may stay valid by tile and members appear in the other scene. The countdown should still cancel with R1.
- **Messages:** with one status region per overlay, send each message only to the matching one, so screen readers do not hear it twice.

## Open questions
1. Label format: "… 1 / … 2" (suggested default), or position words? I advise against position words, which get ambiguous with three or more.
2. Confirm for plan approval that the "full" text never hints at another scene. This is my reading of AC3 and needs no new copy.
3. Confirm no maximum (already listed as an assumption in the ticket). Keyboard users tab through every scene, which is fine for a handful.

**Follow-ups (not in scope)**
- A hint such as "try the other one" when a scene is full.
- An editor warning or preview when one scene hides another.
- Occupancy in the button label.
- Admin-set scene names or numbers shown on the map.
