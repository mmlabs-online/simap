Status: READY

# Plan — GAME-032: Other members' characters: drawing and sync

This plan covers **slice 1 (core)**: the own tab writes its destinations, every viewer reads positions and draws other
members' characters walking and sitting there, with re-reads on `positions`, `ready`, 429 and while the stream is down.
Multi-tab own adoption and the "walk-out starts from the current position" ordering for *remote* members go to a
follow-up (Q1, `## Split proposal`). The plan is READY on the defaults of the numbered questions below.

## Scope summary
- Spec PRE-09 *Shared positions* (`docs/spec-v1.md:1571-1575`): "When the member starts a walk, the client sends the
  destination (tile and, when sitting, the sit spot) to the server; it never sends a time or a path. Others' clients
  walk that character along the same grid path at the same speed, so every viewer of the room sees free positions
  within about a second: the write sends a `positions` room signal with no member data (D93, D152) and each viewer
  re-reads the room's positions. A viewer who opens the room reads the current positions once (one read for the room)."
- `:1581-1582`: "above that 429 `too_many_moves` and nothing changes. The client keeps its local walk and re-syncs from
  the next read."
- `:1586-1590`: "A position is cleared (the character draws at its seat spot again, without a walk for others) when
  ... they reload the page or open the room in a new page load ... Several tabs of one member: last write wins (OQ-126)."
- PRE-09 *Drawing* `:1566-1567`: "Walks use the PRE-07 speed and VIS-02 frames ... With `prefers-reduced-motion` the
  character jumps to the destination (own and others'), with no walk frames."
- PRE-09 *Who can move* `:1531-1533`: "Everyone else (not checked in, browse mode, another room, the D86 super-admin)
  sees the characters but cannot move one."
- Ticket scope: client sends move intents (one write per walk start, reset on room open); read on open, re-read on
  each `positions` signal and walk each changed character at PRE-07 speed (jump with reduced motion); full re-sync on
  stream `ready`, on 429 and on reconnect; several tabs: last write wins (the "other tabs draw the server position"
  half is deferred, Q1).
- Decision D152 (OQ-118..OQ-126 answered with defaults).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Member A's walk appears on member B's map within about a second and ends on the same tile and pose. | `ownMove.test.ts` › "a walk start calls onDestination once with {x,y,sit}" (A writes); `position-queue.test.ts` (A's write is sent, latest wins); `useRoomEvents.test.ts` › "positions signal calls onPositions only" (B re-reads); `usePositions.test.ts` › "refresh coalesces"; `remote.test.ts` › "stand target walks along findPath at STEP_MS per tile, rest stand at the tile", "sit target ends in the spot's sit pose", "re-route mid-walk starts from the entered tile" (B walks, same tile/pose). End to end: Ming verification (two browsers). |
| 2 | A cleared position (check-out, new day, layout save) puts the character back at its seat on every viewer. | `remote.test.ts` › "a cleared position removes the motion (seat, no walk)", "a member no longer present is dropped", "grid change: a now-invalid rest goes back to the seat"; `remoteMove.test.ts` › "presence without the seat drops its motion in the same sync"; `remote.test.ts` › `remoteHiddenSeats` cases (a seat with no motion is drawn by the static layer again). |
| 3 | After a reconnect every viewer shows the server positions. | `useRoomEvents.test.ts` (dispatch); code read of `CheckinPage.tsx` `onReady` → `positions.refresh()`; `usePositions.test.ts` › "refresh after ready replaces the snapshot", "stream down: re-reads every 30 s while visible, none while live", "a stale answer of a previous room is dropped". |
| 4 | Viewers who are not checked in see the characters but get no move controls. | `usePositions.test.ts` › "not steering: GET only, never POST (no reset, no write)"; `ownMove.test.ts` › "without ownSeatId intent is refused and onDestination is never called"; `RoomMap.test.tsx` › "without `move`, remote positions still mount the walk layer and the stage has no click handler". |
| 5 | With reduced motion, others' characters jump. | `remote.test.ts` › "reduced: rest at the target, walk null"; `remoteMove.test.ts` › "reduced turning on skips running remote walks". |
| 6 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI `pnpm test:db` (unchanged). |

## Ming verification after merge
- Two browsers (two members, same org), both checked in to one room: A clicks a free tile, a sofa sit spot and "Back to
  my seat"; B sees A walk to the same tile and sit/stand in the same pose within about a second, and jump back to the
  seat for "Back to my seat" (Q3). A third browser not checked in sees the same and has no move controls.
- With OS "reduce motion" on in B: A's moves jump.
- B: DevTools → Network offline for ~10 s while A moves, then online: after the stream's `ready` B shows A's current
  position. A checks out while standing away: B sees A jump to the seat and walk out from it (current-position
  walk-out is the follow-up, Q1).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/remote.ts` | **New, pure.** `RemoteTarget = {x,y,sit}`; `positionsBySeat(positions, members, ownSeatId)` → `Record<seatId, RemoteTarget>` (join `memberId` → `seatId` via `RoomPresenceMember`, `src/lib/presence/types.ts:18-25`; drop the own seat and members not in presence); `reconcile(prev: ReadonlyMap<seatId, Motion>, input: {targets, present: ReadonlySet<seatId>, who: (seatId) => Who \| null}, c: Ctx & {busy: number})` → `Map<seatId, Motion>`; `settleRemote`, `skipRemote`, `revalidateRemote`, `remoteHiddenSeats`, `remoteWalking`. Uses `atSeat`, `moveTo`, `settle`, `skip`, `revalidate` from `move.ts` and `walkTarget` from `walk-path.ts`. | Ticket Test plan "Unit: reconciliation"; pure logic first (R1) | No |
| `src/lib/sprites/remote.test.ts` | New. | R5 | No |
| `src/lib/realtime/position-queue.ts` | **New, pure.** Latest-wins write queue state: `PositionWrite = {kind:"move",x,y,sit} \| {kind:"reset"}`; `queueWrite(s, w)`, `writeDone(s, result, now)`, `due(s, now)` → `{state, send: PositionWrite \| null, wakeAt: number \| null, refused: string \| null}`. One in flight, one queued (replaced by newer), 429 → hold until `now + retryAfterS*1000` then send the latest. | Rate-limit safe writes (`:1581-1582`), testable | No |
| `src/lib/realtime/position-queue.test.ts` | New. | R5 | No |
| `src/ui/checkin/positions-api.ts` | **New.** `createPositionsApi(apiFetch)`: `read(roomId)` → GET `/api/rooms/:id/positions` → `RoomPositionsResponse` (GAME-030 DTO in `src/lib/realtime/positions.ts`); `write(roomId, w)` → POST `/api/rooms/:id/position` with `{x,y,sit}` or `{reset:true}`; failures `{ok:false, code, retryAfterS?}` (pattern of `chat-api.ts:25-42, 70-91`, `parseRetryAfter` from `src/lib/chat/composer.ts:54`). Never throws, never retries itself. | `apiFetch` client calls (ticket Technical notes) | No |
| `src/ui/checkin/positions-api.test.ts` | New. | R5 | No |
| `src/ui/checkin/usePositions.ts` | **New hook.** Holds the snapshot for the shown room; `refresh()` (one GET in flight, one queued; drops answers for another room); on room open: if steering, POST `{reset:true}` first and GET after it settles, else GET only; `write(w)` drives `position-queue` with one timer; on 429 re-sends the latest after `Retry-After` and then refreshes; on 409/422/other failure drops the write and refreshes; 30 s re-read interval while `live` is false and the tab is visible. Returns `{snapshot, refresh, write}`; takes `onRefused?(code, w)` for GAME-033. | Ticket scope (read on open, re-read, re-sync, write) | No |
| `src/ui/checkin/usePositions.test.ts` | New (renderHook, fake api, fake timers). | R5 | No |
| `src/ui/checkin/useRoomEvents.ts` | `kindOf` (`:16-23`) accepts every kind in `ROOM_SIGNAL_KINDS`; `Handlers` (`:9-14`) gains `onPositions`; `onSignal` (`:52-55`) calls a new exported pure `dispatchSignal(kind, handlers)` that maps `presence`/`chat`/`positions` each to its own handler (no else-to-chat). Export `kindOf` for tests. | Without it the `positions` signal is dropped (consult FE, architect finding 3) | No |
| `src/ui/checkin/useRoomEvents.test.ts` | New (pure `kindOf`/`dispatchSignal` only). | R5 | No |
| `src/ui/checkin/CheckinPage.tsx` | `refetch` ref (`:147`, `:185-190`) gains `positions`; `useRoomEvents` handlers (`:148-155`) add `onPositions` and call positions on `onReady`; `usePositions(apiFetch, roomId, {steer, live: events.live})`; refresh positions when `memberKey` (`:210`) changes; `remote = positionsBySeat(snapshot.positions, members, my?.seatId)` memoised by a value key; `presenceView` (`:239-264`) gains `positions: remote`; `move` gains `onDestination: positions.write`. `takenSitSpots: EMPTY_SET` stays (GAME-033). | Wiring | No |
| `src/ui/roomlayout/ownMove.ts` | `createOwnMove` options (`:57`) gain `onDestination?: (w: PositionWrite) => void`; a private `wrote(next)` compares the destination key of `next.rest` (`seat` → reset, `stand` → `{x,y,sit:false}`, `sit` → `{x,y,sit:true}`) with the last one sent and calls it once on change; called only from `intent()` (`:147-161`) when the outcome is ok and from `settle()` (`:194-201`, a held-key chained step); `sync` resets the last key on room change. `presence()`, `adopt()`, `skip()`, `release()` never write. `useOwnMove` reads the callback through a ref like `onAway` (`:211-219`). Export `whoOf` (`:47-50`). | One write per walk start (ticket scope); seam in the store (FE Q3) | No |
| `src/ui/roomlayout/ownMove.test.ts` | Add cases. | R5 | No |
| `src/ui/roomlayout/remoteMove.ts` | **New hook/store.** `createRemoteMoves({now})` with `subscribe/get/sync({targets, presence, views, grid, reduced, transition, busy})/settle()/skip()`, holding `Map<seatId, Motion>` and calling `reconcile`; `useRemoteMoves()` + `useRemoteSync(store, input)` (layout effect, like `useOwnSync`, `ownMove.ts:222-239`). Never calls the API. | "new hook" in `src/ui/roomlayout/` (ticket Technical notes) | No |
| `src/ui/roomlayout/remoteMove.test.ts` | New. | R5 | No |
| `src/ui/roomlayout/RoomMap.tsx` | `PresenceMapProps` (`:84-99`) gains `positions?: Readonly<Record<string, RemoteTarget>>`; `MoveInputProps` (`:73-81`) gains `onDestination?`; pass it to `useOwnMove`; `useRemoteMoves` + `useRemoteSync` after `useOwnSync` (`:192-202`) with `busy = walks.length`; `hidden` (`:212-216`) also unions `remoteHiddenSeats`; `WalkLayer` (`:401-416`) mounts when `remote.length > 0` too and gets `remote` + `onRemoteSettle`; `useWalks` gets the remote skip. Diff limited to prop wiring. | Drawing | No |
| `src/ui/roomlayout/RoomMap.test.tsx` | Add the AC4 case. | R5 | No |
| `src/ui/roomlayout/WalkLayer.tsx` | (As rewritten by GAME-029.) New props `remote: readonly Motion[]`, `onRemoteSettle: (skip?: boolean) => void`; `draw()` passes `remote` to `layerPainters`; after painting, if any remote walk frame is done call `onRemoteSettle()`, else keep the loop; paint failure → `onRemoteSettle(true)`; `walking` and the rAF effect deps (`:152-164` today) include a `remoteWalkKey` (walk ids + t0); the idle-tick guard (`:181-185`) also checks no remote walk runs. | Remote walks must repaint per frame (consult FE) | No |
| `src/ui/roomlayout/useWalks.ts` | `Input` (`:20-32`) gains `remote: { skip(): void }` and `remoteWalking: boolean`; Esc (`:80-92`) also calls `remote.skip()` and the listener is active while a remote walk runs. | Esc skips every running walk (PRE-07 `:1396`) | No |
| `src/lib/sprites/depth.ts` (created by GAME-029) | `layerPainters` input gains `remote?: readonly Motion[]`: each motion with a frame (`motionFrame`, `move.ts:274-285`) becomes a `characterPainter(manifest, \`remote:${seatId}\`, who, frame, occluders)`, sorted with the rest. | Others' characters depth-sorted like the own one (PRE-09 *Drawing*) | No |
| `src/lib/sprites/depth.test.ts` (GAME-029) | Add cases. | R5 | No |

No new UI copy (nothing visible is labelled; the live region speaks only for the own character). Not edited:
`src/lib/sprites/move.ts` (all needed functions exist; `Result.started`, `:150-155`, stays unused, the write is derived
from the resulting rest instead), `walk.ts` (`MAX_WALKERS` unchanged), server code, `signal.ts` (GAME-031).
**High path prediction: none.** No `src/server/**`, no `*auth*`/`config.*` names, no migration.

## Data model / migration
None.

## API contract
None changed. Consumes GAME-030: `POST /api/rooms/[id]/position` (`{x,y,sit?}` \| `{reset:true}` → 200
`{position, layoutVersion}`; 409/422/429 + `Retry-After`) and `GET /api/rooms/[id]/positions` (200
`{roomId, workDate, layoutVersion, positions:[{memberId,x,y,sit}]}`), and GAME-031's SSE body `{"kind":"positions"}`.
Clients ignore unknown keys.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `remote.test.ts › positionsBySeat › joins memberId to the member's seat; drops members not in presence; drops the own seat; empty input → {}` | mapping, own excluded |
| `remote.test.ts › reconcile › a new stand target walks from the seat spot along findPath (duration = steps × STEP_MS), rest stand at the tile, hideSeat null` | AC1 |
| `remote.test.ts › reconcile › sit: true ends in the sit spot's pose and rest sit with its dir` | AC1 pose |
| `remote.test.ts › reconcile › an unchanged target returns the same Motion object` | no restart on refetch |
| `remote.test.ts › reconcile › a new target mid-walk re-routes from the tile being entered` | AC1, PRE-09 re-route |
| `remote.test.ts › reconcile › a cleared target removes the motion (no walk back)` | AC2, spec `:1586` |
| `remote.test.ts › reconcile › seat not present / who null / seat's avatar seed changed → dropped` | AC2, move seat, D82 |
| `remote.test.ts › reconcile › reduced: rest at the target, walk null` | AC5 |
| `remote.test.ts › reconcile › a target unreachable on the client grid snaps to the tile (no walk); an invalid one (blocked, another seat, out of bounds) goes back to the seat` | grid drift |
| `remote.test.ts › reconcile › cap: busy 6 and 3 new walks → 2 walk, the third snaps; running remote walks count; a re-route of a running walker does not use a new slot` | Q2, VIS-05 |
| `remote.test.ts › settleRemote / skipRemote / revalidateRemote / remoteHiddenSeats / remoteWalking` (done walk → rest kept, walk null; skip ends all; invalid rest after layout change → removed; hidden = seats of every motion) | AC2, Esc |
| `position-queue.test.ts › first write sends; a write while in flight is queued; a newer one replaces it; done ok sends the queued one` | latest wins |
| `position-queue.test.ts › 429: nothing sent before retryAt; at retryAt the latest (a newer queued one, else the refused one) is sent` | 429 re-sync |
| `position-queue.test.ts › 409/422 and "unavailable": dropped, not retried, `refused` reported; the queued write still goes` | no blind retry |
| `position-queue.test.ts › reset state drops in-flight bookkeeping and the queue` | room change |
| `positions-api.test.ts › read parses the DTO, rejects a malformed body as internal; write sends {x,y,sit} / {reset:true} as JSON POST; 429 carries retryAfterS; error code passthrough; ApiAccessError → its code; network error → unavailable` | client |
| `usePositions.test.ts › steering at open: POST reset, GET only after it settles (also after a failed reset)` | spec `:1589`, architect R-d |
| `usePositions.test.ts › not steering: GET only, never POST` | AC4 |
| `usePositions.test.ts › three refresh() calls during one GET → exactly one more GET` | refetch load |
| `usePositions.test.ts › an answer for the previous room is dropped; room change clears the snapshot and queued writes` | stale guard |
| `usePositions.test.ts › write 429 → resend after Retry-After, then one GET` | ticket "re-sync on 429" |
| `usePositions.test.ts › stream down and visible: GET every 30 s; live: none` | AC3, architect R-f |
| `useRoomEvents.test.ts › kindOf accepts presence, chat, positions; unknown kind, bad JSON, null → null` | signal |
| `useRoomEvents.test.ts › dispatchSignal: positions → onPositions only; chat → onChat only; presence → onPresence only` | consult FE (no else-to-chat) |
| `ownMove.test.ts › a walk start to a free tile calls onDestination once {kind:"move",x,y,sit:false}; to a sit spot sit:true; seat intent → {kind:"reset"}` | AC1 write |
| `ownMove.test.ts › a refused intent, and the same destination twice, do not write again` | one write per walk start |
| `ownMove.test.ts › a held-key step chained in settle writes its new tile` | arrow keys |
| `ownMove.test.ts › presence(), sync(), adopt(), skip(), release() never call onDestination` | presence walks never write |
| `ownMove.test.ts › without ownSeatId intent is refused and nothing is written; reduced motion still writes once` | AC4, AC5 |
| `remoteMove.test.ts › sync emits the reconciled map; a sync with the same targets does not emit; settle settles done walks; skip ends all` | store |
| `remoteMove.test.ts › presence without the seat drops its motion in the same sync; reduced turning on skips running walks; grid change revalidates` | AC2, AC5 |
| `depth.test.ts › layerPainters › remote motions are sorted by depth with the walkers; a standing rest is drawn; a seat rest without a walk is not` | drawing |
| `RoomMap.test.tsx › without move, positions still mount the walk layer and the stage has no click handler` | AC4 |

## Approach
1. **Signals.** `useRoomEvents`: `kindOf` uses `ROOM_SIGNAL_KINDS`; `dispatchSignal` routes each kind to its own handler;
   `Handlers.onPositions`.
2. **Pure lib.** `position-queue.ts` (state machine; the hook owns the single timer) and `remote.ts` (`positionsBySeat`,
   `reconcile` and helpers). `reconcile` per present seat with a `who`: target unchanged → keep the object; changed →
   `moveTo(m, sit ? {kind:"sit", spot} : {kind:"goto", tile}, {grid, now, reduced: reduced || noSlot, transition})`
   (no `takenSitSpots`: the server already arbitrated); refused `unreachable` → snap the rest to the tile; refused
   `invalid` → drop (seat). No target → drop (jump to seat). Result keeps only motions that are away or walking.
   `noSlot` is true when `busy + running remote walks (other seats) >= MAX_WALKERS`.
3. **Client and hook.** `positions-api.ts`, then `usePositions` (open: reset-then-read when steering; coalesced
   `refresh`; write queue with one timer; 429 → resend latest + refresh; 30 s interval while not live; request
   counter + room id guard).
4. **Own writes.** `createOwnMove({…, onDestination})` writes from `intent()` and `settle()` only, deduped by the rest
   key. Back to the seat sends `{reset:true}`.
5. **Remote store and drawing.** `remoteMove.ts`; `RoomMap` wiring (hidden seats, WalkLayer props, Esc via `useWalks`);
   `WalkLayer` settles remote walks per frame; GAME-029 `layerPainters` takes `remote`.
6. **Page wiring.** `CheckinPage`: positions on signal, on `ready`, on presence-answer change and while the stream is
   down; `presenceView.positions` (own seat excluded); `move.onDestination`.
7. **Rules.** R1: pure logic in `src/lib/**`; UI imports only `@/lib/*` and `../` UI; no server import (`pnpm
   check:layers`). R7: the client does not retry a write on its own; the one `apiFetch` re-send on 401/403 is safe
   because GAME-030 returns auth codes only from `withAuth` (comment in `positions-api.ts` as in `chat-api.ts:64-69`).
   R3: no env. R5: tests above. R4: nothing outside the list without an impl-log line. UI copy: none new (D36).

## Specialist input used
- frontend-developer
  - Rec 1 (pure reconciler in lib): **adopted** as `src/lib/sprites/remote.ts`, keyed by seat (architect finding 1) not member, because `Motion` is seat-keyed and `who` comes from the seat view.
  - Rec 2 (hook with coalescing, 429, stale guard): **adopted**, placed in `src/ui/checkin/usePositions.ts` (it owns `apiFetch`, like the presence hooks); the drawing store is the new roomlayout hook `remoteMove.ts`.
  - Rec 3 (own-tab rules): reset on open **adopted**; skip own member **adopted** (own seat excluded in `positionsBySeat`); `adoptRemote` + queue at `settle` **deferred** to the follow-up (Q1).
  - Rec 4 (write path): **adopted** (one POST per destination, `{reset:true}` for the seat, no blind retry, one in flight, latest wins).
  - Rec 5, 6, 8: **adopted**. Rec 7 (cap with snap): **adopted** (Q2).
  - Open Q1: **resolved**: presence exposes `memberId` + `seatId` (`src/lib/presence/types.ts:18-25`); no DTO change. Q2: default yes (Q2 below). Q3: **resolved**: a callback injected into `createOwnMove`. Q4: Q4 below. Q5: **resolved**: every viewer reads (GAME-030 GET permission includes the D86 super-admin).
- software-architect
  - R-a: **adopted** (`reconcile` → `moveTo` / seat jump, `ctx.reduced`). R-g: **adopted** (`usePositions().snapshot` is exposed for GAME-033). R-h: **adopted** (tests only).
  - R-b: **adopted with change**: `positions` travel on `presenceView` (not on `move`), because viewers who cannot steer also draw them; generalising `splitOwn` for away remote members is **deferred** (Q1).
  - R-c: **adopted** (write derived from the resulting rest; one in flight; on 429 resend the latest after `Retry-After`).
  - R-d: **adopted** (reset only when steering; first GET after the reset settles).
  - R-e (own entry / other tab won): **deferred** (Q1). In this slice the own entry is ignored; this tab is authoritative for its own character.
  - R-f: **adopted** (`ready`, 429, presence-answer change, and a 30 s re-read while the stream is down instead of hooking the presence poller).
  - Risk "two reads race" (check-out): **deferred** (Q1). In this slice a presence answer without the member drops the remote motion in the same layout pass, so the walk-out starts from the seat and nothing is drawn twice.
  - Open Q1 (split): **split** (Q1). Q2 (Back to my seat): Q3 below. Q3 (click-spam throttle): Q5 below.

## Assumptions
- **Builds on three plans of batch 2026-12-07-3 that are not implemented yet**, all expected merged before this ticket:
  - `work/tickets/GAME-029/plan.md`: `src/lib/sprites/depth.ts` with `characterPainter(manifest, id, who, frame, occluders)` and `layerPainters({idle, ambient, walkers, own, occluders, manifest, now})`, and the rewritten `WalkLayer.draw()`. It proposes **GAME-034** (away-from-seat look). Until GAME-034 ships, a remote member's seat draws as `away` (monitor off) while their character is away, and the tag stays at the seat (Q4).
  - `work/tickets/GAME-030/plan.md`: routes `POST /api/rooms/[id]/position`, `GET /api/rooms/[id]/positions`, DTO types in `src/lib/realtime/positions.ts` (`RoomPositionsResponse`, `RoomPositionDto`, `OwnPositionResponse`), codes `position_invalid`, `too_many_moves`, `Retry-After` on 429.
  - `work/tickets/GAME-031/plan.md`: `positions` in `ROOM_SIGNAL_KINDS`; one coalesced (250 ms) signal per accepted write, also to the writer's own streams; no signal for server-side expiry (its Q1), which the 30 s down-poll and presence-change refresh partly cover.
  If any lands with different names, the implementer adapts and records it in `impl-log.md`; behaviour is unchanged.
- **Hand-off to GAME-033**: `usePositions` returns `snapshot` (the last `RoomPositionsResponse` of the shown room) and accepts `onRefused(code, write)`. GAME-033 derives `takenSitSpots` = sit tiles of `snapshot.positions` whose member is not the viewer and passes it where `EMPTY_SET` is today (`CheckinPage.tsx:258`), and handles `spot_taken` in `onRefused`.
- **Hotspots (sequential batch, rebase expected)**: `WalkLayer.tsx`, `RoomMap.tsx`, `depth.ts`, `depth.test.ts` (GAME-029 before); `CheckinPage.tsx`, `usePositions.ts`, `ownMove.ts` (GAME-033 after). The proposed GAME-034 will also edit `RoomMap.tsx`/`WalkLayer.tsx` and the remote store's hidden seats.
- **Reset on room open** means each time this page shows the room of the member's active check-in (room switch included), because the own store also restarts at the seat then (`ownMove.ts:115-121`). The decision is taken when the room's first read starts; a check-in made later in the same view needs no reset (the server clears on check-in) (Q6).
- **Own entry ignored**: in this slice a second tab of the same member does not follow the first tab's moves (follow-up). Last write still wins on the server, so other members see the latest tab.
- **`layoutVersion`** is not compared on the client: a target that is invalid or unreachable on the client grid is handled by `reconcile` (seat or snap). GAME-030 revalidates on the server.
- **Remote walk id**: `build()` in `move.ts` names walks `${seed}#own`; remote painters use the id `remote:<seatId>` in `characterPainter`, so no `move.ts` change.
- A position for a member the presence read does not list yet is ignored until presence lists them (the presence-change refresh re-reads positions then).
- Size: about 550 production lines and 650 test lines, above the ~400 guide even after the split. Writes, reads and drawing must land together for AC1 to be observable, so this slice is not cut further.

## Questions for Ming (non-blocking; the plan proceeds on the defaults)
1. **Split the ticket?** *Default: yes.* GAME-032 = this plan. New ticket **GAME-035 "Positions re-sync hardening:
   multi-tab own position and walk-out from the current position"** (outline under `## Split proposal`).
   Alternative: one ticket (about +200 production lines; over one cycle).
2. **Walker cap.** *Default: remote animated walks share the `MAX_WALKERS = 8` budget with presence walk-ins/outs;
   beyond it a remote character jumps to its destination (never hidden).* The own character stays outside the cap (GAME-029).
3. **"Back to my seat" for other viewers** (architect finding 6). *Default: accept a jump: the server stores "at seat"
   as cleared, and the spec says a cleared position draws at the seat without a walk for others.* Alternative: GAME-030
   keeps an "at seat" entry so viewers see the walk back (server change, new ticket).
4. **A remote member's seat while their character is away, before GAME-034.** *Default: the seat draws as `away`
   (monitor off) and their name tag stays at the seat, as for the own character today.*
5. **Click-spam throttle.** *Default: no extra client throttle; one write in flight with the queued one replaced by the
   newest keeps a click storm to about one write per round trip, and arrow-key holding is about 2.8 writes/s, under
   5/s.*
6. **Reset scope.** *Default: reset on every room open of the check-in room in this page (room switch included), not
   only on a full page load.* Alternative: only the first open per page load (a member could switch rooms and come back
   to their old spot, but their own map would show them at the seat).
7. **Re-read while the stream is down.** *Default: every 30 s while the tab is visible (the D76 lower bound), plus on
   every presence answer that changes the room's members.*

## Blocking questions
None.

## Split proposal
- **GAME-032 (this plan):** own writes with reset on open, reads with coalescing and re-sync (`positions`, `ready`,
  429, stream down), remote drawing with reduced motion and the walker cap (AC1–AC5).
- **GAME-035 (proposed, Q1): "Positions re-sync hardening: multi-tab own position and walk-out from the current
  position".** Depends on GAME-032 (and GAME-033 if it lands first). Outline:
  - OQ-126 other tabs: when a read's own entry differs from the last acknowledged write of this tab and no write is in
    flight, move the own character there (`ownMove.adoptRemote(rest)` via `moveTo`); while a local walk runs, hold it
    and apply it at `settle` (architect R-e, FE rec 3). Echoes of this tab's own write do nothing.
  - PRE-07 `:1399` / spec `:1587` for others: route presence intents of a remote member who is away out of
    `startWalks` into the remote store (generalise `splitOwn`), so check-out walks out from the current tile; add the
    check-out ordering race fix (a cleared position of a still-present member waits for the next presence answer, or
    triggers a presence refresh, before jumping).
  - Optional: compare `layoutVersion` with the client layout and reload the layout when the server is newer.
  - Tests: own-entry adoption (echo ignored, other tab adopted, queued during a walk), remote walk-out from a standing
    tile, the race order.
