# Security review — SIM-298

## Attempt 1

**SIM-298 security review, attempt 1: no 🔴 and no 🟡. Two 💭 notes, no change required.**

I read the code only. I had no shell, so there was no `git diff` and I ran no tests. I did not open `withAuth`, `usePositions.ts`, `RoomMap.tsx` or `CheckinPage.tsx`. The server decides everything below without trusting the client.

### Findings

💭 **A holder can restart their own 10-minute clock.** `/home/user/simap/src/server/positions/positions.ts:234-252`
- `heldSince` restarts when the tile changes. A member can post a free floor tile (or `{reset:true}`) and then the same place again, and becomes "under 10 minutes" once more.
- A script doing this every 9 minutes keeps a place indefinitely. The only risk to the holder is someone taking the place between the two requests.
- This matches the spec text (PRE-17 *Holding a spot*) and affects only fairness. It gives no access to anything.
- Fix, only if Ming wants it closed: remember a member's last scene hold for a short grace period and carry `heldSince` over when they return to the scene. I would leave it as is.

💭 **A 409 or 200 on `anySpot` shows whether some place is past 10 minutes.** `/home/user/simap/src/server/positions/positions.ts:224-226`
- This is inherent in the feature. It gives no exact time, a success displaces the holder, and room members already see positions live.
- No fix needed.

### What I checked

| Question | Result |
|---|---|
| Displace someone in another room or org | No. The caller needs an active check-in in this room (`positions.ts:141-157`). Every store read and clear uses `scope.orgId` and that `roomId`. The org comes from the auth scope, not the body. |
| Displace someone on a sofa or public chair | No. The takeover branch needs `isScenePlace` on the server's grid (`positions.ts:222`). Candidates are limited to `scenePlaces`. `scene` is set only for scene library keys (`sit-spots.ts:45`). On any other sit spot `anySpot` falls back to `decideSit`, which gives 409. |
| Displace under 10 minutes | No. The check is strictly `> 600_000` ms on server time (`scene-hold.ts:35`), and only when no place is free. `now` is taken before the DB awaits, so a slow request errs in the holder's favour. A holder who is no longer checked in with the same check-in is cleared earlier, as intended. |
| Crafted body | `anySpot` must be exactly `true` with `sit: true`. Unknown keys and combining it with `reset` are refused (`position.ts:16-31`). |
| Loop to harass others | Bounded. A caller already in the scene never takes over, because their own place counts as free. If they leave first, their place is free and is given instead. Each displacement therefore needs a full scene and another hold over 10 minutes. A new holder is protected for 10 minutes. |
| Two takers at once | Safe in one process. There is no `await` from `positions.ts:183` to the store write, so the second taker sees the first one's new hold. `positions.db.test.ts:574` covers this. The design relies on the documented single instance. |
| Hold times in responses or logs | Not returned. The write returns `{x, y, sit}` (`positions.ts:257`) and the list maps explicit fields (`:333`). No logging in `src/server/positions`. |
| R6 scoping | The presence, member and room queries in `positions.ts` go through `orgQuery` and filter on `org_id = $1`. |
| R7 | The service returns only 404, 409 and 422. The route adds 400, 429 and 503. Neither returns 401/403 itself; I did not open the wrapper. |
| Rate limit | Still after parsing and before the pool or any DB work (`route.ts:22-29`). `anySpot` adds at most one org-scoped query per accepted request. |
| Dev page in production | It calls `notFound()` unless `NODE_ENV === "development"`, and the demo import is inside that branch (`src/app/dev/tet-scene/page.tsx:5-9`). `StandDemo` is imported only by `TetSceneDemo`. I did not inspect a production build. |
| `SceneOverlay.tsx` | Renders text through React. No raw HTML and no server import. |

### Follow-ups (out of scope)
None.
