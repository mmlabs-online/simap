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

## Attempt 2

**SIM-298 security review, attempt 2: no 🔴 and no 🟡. Two 💭 notes, no change required.**

I read the code only: no shell, so no `git diff` and no tests run. I relied on your statement that server production code is unchanged, and re-read only the check-in and store part of `positions.ts`. Besides the five files, I read `position-queue.ts`, `positions-api.ts`, `scene-spots.ts` (`sceneAsk`), `arena-approach.ts`, `lib/api/fetch.ts` and the org-switch parts of `AuthGate.tsx` and `tokenStore.ts`. I read `CheckinPage.tsx` lines 130-789, not the rest.

### Findings

💭 **A 429 hold is forgotten when the room changes.** `/home/user/simap/src/ui/checkin/usePositions.ts:224-243`
- `open()` starts the new room with `EMPTY_QUEUE`, so `holdUntil` is lost. The first write in the new room can go out before `Retry-After` ends.
- It takes a room change plus a new action by the member, and a further 429 sets the hold again. The server limit still applies, so this is not a loop.
- Optional fix: keep `holdUntil` in the `createPositionsSync` closure and start the new room with `{ ...EMPTY_QUEUE, holdUntil }`.

💭 **After a check-out or seat change, a failed reset can still move the character on this tab's own map.** `/home/user/simap/src/ui/checkin/usePositions.ts:189`, `:146-151`, `:256-261`
- `interrupt()` clears `given`, but an ask already in flight can succeed afterwards and set it again, because the reset is queued behind it.
- If that reset then fails twice (for example `unavailable`), `follow()` calls `onAccepted` with the place from before the change.
- This is display only and sends no write by itself. `enter()` does nothing when the character is gone or walking out (`ownMove.ts:286`). It is visible mainly after a seat change in the same room.
- Optional fix: have `interrupt()` set a flag on the room that stops `answered` from setting `given` until the next member action.

### What I checked

| Question | Result |
|---|---|
| `Retry-After` ignored | No, within a room. `parseRetryAfter` clamps to 1-60 s and defaults to 5 s. `due()` sends nothing before `holdUntil`. New writes, `repeat`, `stay` and `interrupt` all go through the same queue and keep the hold. One write is in flight at a time, with one timer. |
| Automatic repeat of a failed write | At most once (`retried`, `:127-132`), and never for `spot_taken`, `not_checked_in` or `not_checked_in_here`. Only a new `write()` resets the flag. On a 401/403, `apiFetch` also re-sends once, so the worst case is four requests, then it stops. |
| Refuse-and-ask-again loop | Ends. A refused "spot" ask leads to one ask with `any: true` (`sceneMove.ts:103`, `scene-spots.ts:90-95`). A refused "any" ask only shows text. A refused sit walk writes one fallback destination and one "any" ask. |
| Re-read loop | None. Reads are coalesced, and a refusal or a settled 429 triggers one read. A failed read is not retried by itself. |
| Write after check-out, or after a seat change | Handled. `homeKey` changes, and `interrupt()` drops the fallbacks and replaces any waiting write with a reset, also during a 429 hold. |
| Write sent before the client notices the check-out | The server decides. It needs an active check-in in that room and otherwise returns 409 or 422 (`positions.ts:141-157`), which are not repeated. |
| Write for a room the member has left | Not sent from the queue. `open()` clears the timer and replaces the room object. Late answers and timers are dropped by `c === room`. A request already in flight still completes under the server check above. |
| Org or account switch | Safe. `switchTo` unmounts the old screens with `flushSync` before the new token exists (`AuthGate.tsx:496-501`). The ready view then remounts under a new `generation` key. `dispose()` clears the timer and the poll. A request waiting for a token gets null when the token epoch changes. |
| Late 401/403 re-send after a switch | At worst it carries the new org's token with the old room id. The room lookup is org-scoped, so it returns 404. |
| State surviving between orgs or accounts | None found. Queue, `ack`, `given`, `unsent`, the hold state and the own-move store are all per component instance. No module-level state or browser storage in the reviewed client files. The own-move store also resets when `roomId` changes. |
| Secrets, raw HTML, server imports | None in the five client files (`CheckinPage.tsx` for the lines read). |

### Follow-ups (out of scope)
None.
