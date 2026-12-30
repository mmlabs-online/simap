## Attempt 1

# Security review: SIM-308, attempt 1

**Result: no 🔴 blockers and no 🟡 should-fix. Three 💭 notes, none needed for this PR.**

This was a static read of the current files. I had no shell, so I did not see `git diff`, did not run any tests, and take the check results from `impl-log.md` as reported. I did not re-audit `withAuth` or the layout save service. No `.env` files were read.

## Findings

### 💭 1. Map button placement grows with the square of the number of scenes
- **Where:** `src/ui/roomlayout/RoomMap.tsx:1053`, which feeds `src/lib/sprites/tug-board.ts:168-187`
- **Risk:** Every scene now goes into `playSoft`. When the tug-of-war Play button's usual place is not free, `tugButtonAt` builds a rows × columns list of candidates from all those boxes, in the render path.
  - Overlap and the 64 x 64 grid cap a room at about 680 scenes (4,096 tiles / 6). That is up to roughly 900,000 candidates per render, in the browser of any member who is offered the button.
  - Only an Admin of the same org can create this, and it does not reach the server. A handful of scenes costs almost nothing.
- **Fix, if wanted:** Pass only the scenes near the machine into `playSoft`, or set a maximum number of scenes. Ming approved "no maximum" (G1), so this is a follow-up.

### 💭 2. Each scene adds its own live region
- **Where:** `src/ui/roomlayout/RoomMap.tsx:1485-1494`, `src/ui/roomlayout/SceneOverlay.tsx:47`
- **Risk:** Each scene mounts a button and a `role="status"` element. Same Admin-only condition as note 1; it is a cost issue, not a security hole.
- **Fix, if wanted:** Use one shared status element for all scenes.

### 💭 3. Hold time follows the tile, not the scene
- **Where:** `src/server/positions/positions.ts:87-95` and `:277-278`
- **Risk:** If an Admin replaces or shifts a scene so that a different scene's place lands on an occupied tile, the holder stays and keeps `heldSince`. A member asking for the new scene could then take that place under the 10-minute rule at once, if the scene is full. The holder really has held that tile for that long, and only an Admin save can cause it. The per-tile rule is existing behaviour.
- **Fix:** None needed. To count per scene, store the scene id on the entry and reset `heldSince` when it changes.

## Checked and sound

**Org scoping and authorization (R6)**
- The member comes from the token's `sub` plus the scope's org (`positions.ts:172-178`). The body cannot name a member, scene or org (`src/lib/validate/position.ts:21-31` refuses unknown keys).
- Each query in `positions.ts` filters on `org_id = $1`. Every store and grid-cache call takes `scope.orgId`. The active check-in must be in the requested room (`:195-196`).
- The scene id is derived on the server from the saved layout (`:285`).

**Taking over or clearing someone's place**
- **Another scene:** not possible through `anySpot`. `decideSceneSpot` gets only the places of the scene of the tile sent (`:293-294`), and it ignores entries outside those places (`src/lib/realtime/scene-hold.ts:25-27`). Both the place given and the `clear` list therefore stay in that scene.
- **Scene ids are unique:** they are footprint origins. Both scene items have `blocks: true` (`src/lib/sprites/keys.json:4083`, `:4092`), so overlapping scenes are still refused with `layout_overlap` (`src/lib/validate/layout.ts:297-307`).
- **Before 10 minutes:** refused. The test is strictly `> 600_000` ms (`scene-hold.ts:35`), using server time. Without `anySpot`, an active holder is never displaced from a scene place (`positions.ts:298`).
- **Stale holders:** those cleared by the takeover decision are only ones no longer checked in with the same check-in. The re-check at `:275-280` clears only entries from an older grid that are no longer valid.
- **Races:** there is no `await` between the decision and the store write, so two simultaneous requests cannot share a place.
- **Tests:** `positions.db.test.ts:628-665` covers a full scene beside one with free places, exactly 10 minutes and 1 ms past it, an older holder in the other scene, and moving then removing one scene. `:747-756` covers another org.

**Refusal codes (R7)**
- `setOwnPosition` returns only 404, 409 and 422. A full scene gives 409 `spot_taken` before the caller's position is written. No 401 or 403 was added outside the wrapper.
- `scene_limit` is gone from the source. Outside `work/`, it remains only in comments of two applied migrations, correctly left alone under R2, and in the spec change log.

**Server load**
- No new queries. An `anySpot` request makes at most the one existing `activeInRoom` query, whatever the number of scenes.
- The decision now looks at 3 places instead of every scene place in the room. `scenePlaces` is one in-memory pass over the room's sit spots.
- The per-member rate limit still runs before any database work (`src/app/api/rooms/[id]/position/route.ts:23`). The 2,000-fixture, 64 x 64 grid and 262,144-byte limits are unchanged.

**Client**
- `sceneMove.ts` only sends requests; the server decides. The "stay" write names the member's own place without `anySpot`, so it cannot displace anyone.
- The picture is filtered to one scene (`useSceneCast.ts:97-99`). With several scenes and no own place, it returns null.
- Scene labels and messages are rendered as React text, with no HTML injection path.

**Dev page**
- `SeveralScenesDemo` is imported only by `TetSceneDemo`, which `src/app/dev/tet-scene/page.tsx:5-9` loads only when `NODE_ENV === "development"`; otherwise it calls `notFound()`. `page.test.tsx:20-30` covers production and test mode.
- The demo uses fixture data and an API stub that always answers 404. It holds no secrets. I did not inspect a production bundle.

## Follow-ups (out of scope)
- Notes 1 and 2, if rooms with dozens of scenes become realistic.
