Status: READY

# Plan — GAME-030: Ephemeral room position API

## Scope summary
Spec `docs/spec-v1.md` PRE-09 *Shared positions* (lines 1570-1592):
- l.1576-1580: "The server accepts a position only from the member themself, only while they have an active check-in in that
  room, and only for a destination that is valid on the room's saved layout: else 409 `not_checked_in` (no active
  check-in), 422 `not_checked_in_here` (another room), 422 `position_invalid` (blocked, out of bounds, or another
  member's seat). Domain refusals only, never 401/403 after the auth wrapper (R7). Every read and write is scoped by
  the token's `org` (R6); another org's room is 404 (SYS-01)."
- l.1581-1582: "Rate limit per member: at most 5 position writes per second and 60 per 10 s (OQ-125); above that 429
  `too_many_moves` and nothing changes."
- l.1583-1585: "Positions live in server memory only (single instance, §8): no DB table, no migration, no audit row (amends SYS-03
  ...), never in exports, search, DSH or logs (no member id plus position pair in logs). A server restart puts every character back at its seat."
- l.1586-1590: "A position is cleared ... when the member checks out ..., checks in or moves seat (PRE-03), when their check-in ends
  (PRE-05 day end, D82 seat loss or deactivation; a position whose work date is before today counts as cleared when
  read), when they reload the page or open the room in a new page load, and after the member has had no open signal
  stream for that room for 60 s (OQ-120). Several tabs of one member: last write wins (OQ-126)."
- l.1591-1592: "Saving a room's layout (LAY-01) clears every position in that room that the new layout makes invalid (tile now
  blocked or gone, sit spot removed); those characters return to their seats."
- l.1534-1537 (destinations): "any free tile (inside the room, not blocked, not a seat's desk, chair or standing spot), the member's own checked-in
  seat spot, and a free sit spot of a sittable item ... Other members' seat spots and the member's other own seats are never destinations".
- l.1531-1533: "... Everyone else (not checked in, browse mode, another room, the D86 super-admin) sees the characters but cannot move one."
- l.156 (data model): "Room position (PRE-09; not stored) | org, room, member, tile (x, y), sit spot (optional), work date, updated at | Server memory only ...; at most one per member".
- OQ-120 (l.2228), OQ-125 (l.2246), OQ-126 (l.2251), all answered with defaults by D152 (`work/decisions.md`).

**Ticket vs spec conflict (spec wins, flagged).** The ticket's Scope/AC4 say "layout version change" / "a layout save" clears
positions; spec l.1591 says a layout save clears **only** the positions the new layout makes invalid. This plan follows the
spec: on the first read/write after a version change each entry is re-validated against the new grid and dropped only when
now invalid (AC4 below is rewritten accordingly). See question 1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only the member's own position can be written (no member id in the body; member resolved from token `sub` in the token `org`), only while checked in to that room; no active check-in → 409 `not_checked_in`, active in another room → 422 `not_checked_in_here`; D86 super-admin access → 409 `not_checked_in`; never 401/403 after the wrapper. | `position/route.test.ts` › "maps service refusals to 409/422, never 401/403"; "body with memberId is 400"; `positions.db.test.ts` › "not checked in → 409 not_checked_in", "checked in elsewhere → 422 not_checked_in_here", "super_admin access → 409 not_checked_in", "writes only the caller's entry" |
| 2 | Another org's room (and a disabled room for a User) returns 404 on POST and GET; GET never returns another org's members, a member not active in this room, or a deactivated member. | `positions.db.test.ts` › "other org room → 404 (GET and POST)", "GET lists only this org's active members of this room", "deactivated member dropped"; store test › "same room id in two orgs is separate" |
| 3 | An invalid destination (blocked, out of bounds, another member's seat spot, the member's other own seat) is refused with 422 `position_invalid` and the store is unchanged; a free tile and a free sit spot are accepted; the own checked-in seat spot is accepted and stored as "at seat" (entry cleared). | `positions.test.ts` (service-level with fake db) › "walkTarget reasons out_of_bounds / blocked / seat → 422 position_invalid, store unchanged", "sit spot → sit: true", "own seat spot clears"; `positions.db.test.ts` › "another member's seat spot → 422" |
| 4 | Positions disappear after check-out, a new check-in (reopen), move seat, D82 seat loss, a new work date, a layout save that makes them invalid (valid ones stay, spec l.1591), a `{reset: true}` write, or 60 s after the member's last room stream closes (or 60 s after the write when no stream was ever open). | store tests with fake clock › "60 s after last stream closed → gone", "open stream keeps it past 60 s", "no stream: gone 60 s after write", "work date before today → gone"; `positions.db.test.ts` › "check-out clears", "reopen check-in clears", "move seat clears", "layout save: blocked tile dropped, valid tile kept", "reset clears" |
| 5 | Above 5 accepted-attempts/s or 60/10 s per member the write gets 429 `too_many_moves` with `Retry-After`, nothing changes and no DB query runs. | `position-rate.test.ts` › decider cases; `position/route.test.ts` › "6th write within 1 s → 429 + Retry-After, service not called"; store/limiter test › "429 leaves entry unchanged" |
| 6 | No audit row, no migration, no log line with member + position. | `git diff --stat` shows no `db/migrations/**` and no `writeAudit` call in new code; `positions.test.ts` › "never calls console.*" (spies on `console.log/info/warn/error`); grep new files for `console.` → none |
| 7 | Hub change is additive: existing hub tests pass unchanged; `callerStreams` reports open/closedAt per `org:room:sub`; `closeAll` records closedAt = now (no instant mass clear). | `hub.test.ts` existing cases + new "callerStreams: open while any stream open, closedAt set when the last one closes", "closeAll records closedAt", "subscribe clears closedAt", "closedAt map pruned" |
| 8 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI `pnpm test:db` |

## Ming verification after merge
None for this ticket alone (no UI). End-to-end behaviour (two browsers seeing each other move) is verified after GAME-031/032.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/api/error.ts` | Add `position_invalid`, `too_many_moves` to `API_ERROR_CODES` (l.1-110; `not_checked_in`, `not_checked_in_here` already exist l.76, l.82) | Spec error codes | No |
| `src/ui/copy/api.ts` | Add English messages for the two new codes next to `too_many_messages` (l.94) | `apiErrorMessage` must cover every code (`src/ui/copy/auth.test.ts` l.77) | No |
| `src/lib/validate/position.ts` (new) + `position.test.ts` | `parsePositionWrite(body)` → `{kind:"move", x, y, sit?}` \| `{kind:"reset"}` \| invalid | Boundary validation (Domain focus) | No |
| `src/lib/realtime/position-rate.ts` (new) + `position-rate.test.ts` | `POSITION_LIMITS = {perSecond: 5, per10s: 60, graceMs: 60_000}` and pure `decideMoveRate(recent: readonly number[], now: number)` → `{ok:true} \| {ok:false, retryAfterS}` (mirrors `decideChatRate`, `src/lib/chat/rate.ts`) | OQ-125 rate, pure logic first | No |
| `src/lib/realtime/positions.ts` (new) | Response DTO types `RoomPositionsResponse`, `RoomPositionDto`, `OwnPositionResponse` (shared with GAME-032 client) | One shape for server and client | No |
| `src/server/realtime/positions.ts` (new) + `positions.test.ts` (store-level) | In-memory store, per-member move limiter state, grid cache, `getPositions()` `globalThis.__simapPositions` singleton | Ticket scope (store behind an interface) | No |
| `src/server/realtime/hub.ts` | Additive: `closed` map, `callerStreams(org, room, caller)`, record closedAt in `remove()` (l.106-119) and `closeAll()` (l.173-195), clear on `subscribe()` (l.123-135) | 60 s stream rule (OQ-120) | No (outside `src/server/http/**`) |
| `src/server/realtime/hub.test.ts` | New cases for `callerStreams` | R5 | No |
| `src/server/positions/positions.ts` (new) | Service: `setOwnPosition(db, scope, sub, access, tier, roomId, input, now)`, `listRoomPositions(db, scope, tier, roomId, now)`: DB checks, grid load/cache, lazy filter, synchronous validate+set | Ticket scope | No |
| `src/server/positions/positions.unit.test.ts` (new; name ends `.test.ts`, not `.db.test.ts`) | Service logic with a fake `query` and fake clock, console spy | R5, Test plan "Unit" | No |
| `src/server/positions/positions.db.test.ts` (new) | Real-DB tests of check-in checks, org scoping, clearing via fingerprint, layout-save revalidation | Test plan "DB" | No |
| `src/app/api/rooms/[id]/position/route.ts` (new) + `route.test.ts` | `POST` own position | Ticket scope | No |
| `src/app/api/rooms/[id]/positions/route.ts` (new) + `route.test.ts` | `GET` room positions | Ticket scope | No |

**High path prediction: none touched.** No `src/server/http/**` (only imported: `withAuth`, `apiError`, `orgQuery`), no `.env.example`,
no new env name, no file named `*auth*` or `config.*`, no `db/migrations/**` or `*.sql`. Do not name any new file with
`auth` or `config` in it. The security review trigger fires (`src/server/` changed, area `security`) — expected.
Plan approval gate still applies because the ticket is P1 (`high-paths+P1`).

Not edited (deliberately): `src/server/presence/presence.ts`, `src/server/presence/end.ts`, `src/server/presence/provider*`,
`src/server/layout/save.ts`, `src/lib/realtime/signal.ts` (the `positions` kind is GAME-031).

## Data model / migration
None. `rooms.layout_version` already exists (migration `20261122120000`; read at `src/server/layout/layout.ts` l.78, l.254).

In-memory entry (server only, never serialised as a whole):
```ts
type PositionEntry = {
  memberId: string; sub: string;            // sub only for the hub liveness lookup; never returned
  x: number; y: number; sit: boolean;       // sit = destination is a sit spot (walkTarget kind "sit")
  workDate: string;                          // UTC+7 work date at write (workDateUtc7)
  layoutVersion: number;
  presence: { id: string; seatId: string; checkedInAt: string }; // fingerprint of the active row at write
  updatedAt: number;                         // epoch ms, server clock
};
```

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/[id]/position` | JSON ≤ 1 KB: `{"x": int, "y": int, "sit"?: boolean}` or `{"reset": true}`; unknown keys → 400 | 200 `{"position": {"x","y","sit"} \| null, "layoutVersion": n}` (`null` = at seat), `Cache-Control: no-store` | 400 `invalid_request`; 404 `not_found` (bad uuid, other org, disabled for User); 409 `not_checked_in`; 422 `not_checked_in_here`; 422 `position_invalid`; 429 `too_many_moves` + `Retry-After`; 503 `unavailable` (no pool); 401/403 only from `withAuth` | `withAuth` `{tier: "user"}`; caller writes only their own entry |
| GET | `/api/rooms/[id]/positions` | — | 200 `{"roomId","workDate","layoutVersion","positions":[{"memberId","x","y","sit"}]}`, sorted by `memberId`, `Cache-Control: no-store` | 404 `not_found`; 503 `unavailable` | `withAuth` `{tier: "user"}`; any org member, checked in or not (PRE-06 viewers, D86 super-admin included) |

Semantics:
- `sit` in the request is optional; when present it must match the derived kind (`true` ⇔ `walkTarget` kind `sit`), else 422
  `position_invalid` (catches client/server grid drift). The sit spot is identified by its tile (sit spots are keyed `"x,y"`
  in `WalkGrid.sitSpots`, `src/lib/sprites/walk-path.ts` l.26), so no separate `sitSpot` field.
- `x`, `y` must be safe integers (else 400); range is checked by `walkTarget` (out of range → 422 `position_invalid`).
- `{reset: true}` and a move to the own checked-in seat spot (`walkTarget` kind `own_seat`) both clear the entry and return
  `position: null`. Reset needs the same checks as a move (own active check-in in this room), but a reset that finds nothing is still 200.
- Extensibility: clients must ignore unknown keys. GAME-031 adds no response field; GAME-033 adds `409 spot_taken` and may add
  fields; `positions[].sit` already lets a client derive occupancy.
- `updatedAt` and `sub` are never returned (privacy; not needed to render).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/position.test.ts` › move ok; reset ok; `reset:false` → invalid; non-integer / string / NaN / 1e20 x,y → invalid; negative int → ok (bounds are walkTarget's); `sit` non-boolean → invalid; unknown key (`memberId`) → invalid; both `reset` and `x` → invalid; non-object / array / null → invalid | Boundary validation, AC1 |
| `src/lib/realtime/position-rate.test.ts` › 5 in 1 s ok, 6th → `retryAfterS ≥ 1`; 5 per s for 12 s → blocked at the 61st within 10 s; old entries outside 10 s ignored; unsorted input; empty history ok; retryAfterS rounds up | AC5 |
| `src/server/realtime/positions.test.ts` › set/get/list/clear; same room id in two orgs separate; at most one entry per member per org (set in room B removes room A entry); list drops entries with workDate < today; liveness: open stream keeps entry after 60 s, closed stream → gone 60 s after closedAt (59.999 s kept, 60 s gone), never-opened stream → gone 60 s after updatedAt; `sweepAll` drops dead entries and idle limiter keys and empties room maps; limiter: accepted attempts recorded, a refused (429) attempt not recorded and store unchanged; grid cache keyed `org:room`, replaced on new version, bounded (oldest evicted past 256) | AC4, AC5, R6, memory bound |
| `src/server/realtime/hub.test.ts` › callerStreams open/closedAt; two tabs: closedAt only after the last closes; subscribe clears closedAt; closeAll records closedAt = now for every open caller; closed map pruned past keep window; existing tests unchanged | AC7 |
| `src/server/positions/positions.unit.test.ts` (fake `query`, fake clock, real `walkGrid` on a small layout via `registrySpecs`) › walkTarget `out_of_bounds`/`blocked`/`seat` → 422 `position_invalid` and store unchanged; other own seat → 422; free tile stored `sit:false`; sit spot stored `sit:true`; `sit` mismatch → 422; own seat spot → entry cleared, `position:null`; reset clears; super_admin → 409 `not_checked_in`; GET drops entry whose fingerprint differs from the active row; GET with newer layout version keeps a still-valid entry (version bumped) and drops an invalid one; no `await` between validate and set (assert via a store spy that `set` is called in the same tick as `walkTarget`, or by code review); `console.*` spies never called | AC1, AC3, AC4, AC6 |
| `src/server/positions/positions.db.test.ts` › not checked in → 409; checked in other room → 422 `not_checked_in_here`; other org's room → 404 for GET and POST; disabled room as User → 404; another member's seat spot → 422; valid write then GET lists it with only `memberId,x,y,sit`; GET from a second member of the org sees it, member of org B on its own room with the same layout sees nothing; check-out → GET empty; check-out + check-in (reopen, D81) → GET empty; move seat → GET empty; D82 seat loss (occupant changed) → empty; deactivated member → empty; work date rollover (now + 1 day) → empty; layout save blocking the tile → that entry dropped, a second member's still-valid entry kept | AC1-AC4 |
| `src/app/api/rooms/[id]/position/route.test.ts` (mocked pool + service, `__simapAuth` fake like `presence/route.test.ts`) › bad uuid 404; malformed JSON / body 400; no pool 503; 6th POST within 1 s → 429 `too_many_moves` with `Retry-After`, service not called; refusals mapped with their status; success 200 no-store; never 401/403 from handler | AC1, AC5, R7 |
| `src/app/api/rooms/[id]/positions/route.test.ts` › bad uuid 404; no pool 503; 404 passthrough; 200 no-store body shape | AC2 |

## Approach
1. **Codes and copy.** Add `position_invalid`, `too_many_moves` to `src/lib/api/error.ts` and messages in `src/ui/copy/api.ts`.
2. **Pure lib.** `src/lib/validate/position.ts` (strict parser) and `src/lib/realtime/position-rate.ts`
   (`POSITION_LIMITS`, `decideMoveRate`, sliding window over timestamps; retryAfterS = whole seconds ≥ 1). DTO types in
   `src/lib/realtime/positions.ts`.
3. **Hub liveness (additive).** In `src/server/realtime/hub.ts`: `const closed = new Map<string, number>()` keyed by the
   existing `callerKey` (`org:room:caller`, l.124). `remove()` sets `closed.set(callerKey, now())` when the count drops to 0;
   `subscribe()` deletes it; `closeAll()` records `now()` for every key in `callers` before clearing (so a lost listener does not
   mass-clear instantly; the 60 s grace still applies). Prune entries older than `closedKeepMs` (default 5 min, new optional
   `HubDeps` field) when `closed.size > 256`. New method
   `callerStreams(org, room, caller): { open: boolean; closedAt: number | null }`. No change to signals, caps or `stream.ts`.
4. **Store** (`src/server/realtime/positions.ts`, `import "server-only"`). `createPositionStore({ now, streams, graceMs? })`
   where `streams(org, room, sub)` returns the hub's `callerStreams` result. Synchronous methods (see "Specialist input"):
   `get(org, room, memberId)`, `set(org, room, entry)` (also removes the member's entry in any other room of the org via an
   `org:member → room` index), `clear(org, room, memberId)`, `list(org, room)` (returns live entries; sweeps that room's dead
   ones: liveness fails or `workDate < today`), `clearRoom(org, room)`, `sweepAll()`.
   Liveness: `open || now - max(closedAt ?? -Infinity, updatedAt) < graceMs` (60 s).
   Same module: `createMoveLimiter({ now })` (`Map<org:sub, number[]>`; `check(org, sub)` → decision; records `now` only when
   ok; `prune()` drops keys idle > 10 s) and `createGridCache(max = 256)` (`Map<org:room, {version, grid}>`).
   `getPositions()` builds `{ store, limiter, grids }` once on `globalThis.__simapPositions` (same pattern as
   `getRealtime()`, `src/server/realtime/index.ts` l.8-51), with `streams` reading `globalThis.__simapRealtime?.hub` lazily
   (`{open:false, closedAt:null}` when absent — never calls `getRealtime()`, so no listener is created), plus one
   `setInterval(sweepAll + limiter.prune, 60_000).unref()`. Tests use the factories directly with fake `now`.
5. **Service** (`src/server/positions/positions.ts`, `import "server-only"`).
   - `loadContext(db, scope, tier, roomId, sub, today)`: one or two `orgQuery` calls: the visible room with
     `layout_version` (reuse `visibleRoomSql`, `src/server/rooms/visibility.ts` l.11) → null = 404; the caller's member id
     (`members where org_id=$1 and sub=$2 and status='active'`) and active row using `PRESENCE_FROM` + `activeWhere`
     (`src/server/presence/sql.ts` l.5-11) returning `p.id, p.seat_id, s.room_id, checked_in_at`.
   - `gridFor(db, scope, sub, tier, roomId, version)`: cache hit on `org:room` at `version`, else
     `getRoomLayout(pool, scope, sub, roomId, tier)` (`src/server/layout/layout.ts` l.270, repeatable-read snapshot) →
     `walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes)` (same build as the client,
     `src/ui/roomlayout/RoomMap.tsx` l.162-164, and `custom-items.db.test.ts` l.319); cache under `v.version`. Heavy read
     only once per layout version per process.
   - `setOwnPosition`: `access === "super_admin"` or no member/active row → 409 `not_checked_in`; active row in another room →
     422 `not_checked_in_here`; await the grid; then **in one synchronous block, no `await`**: `walkTarget(grid, {x,y},
     {ownSeatId: active.seat_id})` (no `takenSitSpots` — that is GAME-033's 409 `spot_taken`); reasons `out_of_bounds | blocked | seat`
     → 422 `position_invalid`; `sit` mismatch → 422; `own_seat` or reset → `store.clear`; else `store.set(entry)` with the
     fingerprint, `workDate = workDateUtc7(now)`, `layoutVersion = grid version`.
   - `listRoomPositions`: room (404) + version; the room's active members (query shaped like `listRoomPresence`,
     `src/server/presence/read.ts` l.26-36, plus `p.id`, `m.status='active'`); `store.list(org, room)`; drop (and
     `store.clear`) entries whose member has no active row or whose fingerprint `{id, seatId, checkedInAt}` differs (covers
     check-out, reopen check-in — `writeCheckIn` resets `checked_in_at`, `presence.ts` l.152 —, move seat, D82, deactivation,
     day change); if any entry has `layoutVersion !== current`, load the grid once and re-check each with `walkTarget` (own seat
     from the active row): ok and not `own_seat` → keep with version bumped; else clear (spec l.1591). Return the DTO sorted by
     `memberId`.
   - The write path applies the same fingerprint/version filter to the caller's own previous entry implicitly (it is
     overwritten). No `writeAudit`, no `notifyRoom`, no `console.*`.
6. **Routes.** Pattern of `src/app/api/rooms/[id]/chat/route.ts` and `presence/route.ts`: `withAuth<{id}>(…, {tier:"user"})`,
   `export const dynamic = "force-dynamic"`, `isCanonicalUuid` → 404, `readJson(req, 1024)` → 400, `parsePositionWrite` → 400,
   **then the limiter** (`getPositions().limiter.check(ctx.scope.orgId, ctx.sub)`; 429 with `Retry-After`, before `getPool()`
   and before any DB work), then `getPool()` → 503, then the service. Map refusals with `apiError(status, code)`.
   GET: uuid → pool → `listRoomPositions` → `Response.json(…, {headers: NO_STORE})`.
7. **Rules.** R1: routes import `@/server/*` and `@/lib/*` only; service/store under `src/server/**` start with
   `import "server-only"`; lib files pure. R6: every key starts with `ctx.scope.orgId`; every SQL via `orgQuery` with
   `org_id = $1` on each join; member resolved from `sub` within the org; no member id accepted from the body. R7: handlers
   return only 400/404/409/422/429/503; the 429 is decided before any side effect. R2: no schema change. R3: no env; limits
   are constants. R5: tests above.

## Specialist input used
- api-platform-engineer
  - Adopted: `walkTarget`/`walkGrid` from GAME-025; `taken` not passed now (GAME-033); route split `POST …/position` and
    `GET …/positions`; body `{x,y,sit?}` / `{reset:true}` with the sit spot derived from the tile; GET shape
    `{roomId, workDate, layoutVersion, positions}` + no-store; check order with rate limit before DB; per-room grid cache;
    `own_seat` = reset (clear); `globalThis` singleton not via `getRealtime()`; no console logs + console-spy test;
    `unref()`'d timer; filter `m.status='active'`.
  - Rejected: clearing hooks in `presence.ts` (`checkIn`/`checkOut`/`moveSeat`/`applyProviderCheckIn`) — the architect's
    fingerprint filter covers all of them (and D82/end/provider paths) without touching presence code; hooks would only free memory
    sooner, which the sweep already bounds. Per-entry 60 s timers — replaced by the lazy liveness rule (no timers to cancel or leak).
  - Rejected: `updatedAt` in GET (architect Q3: not needed to render, leaks less).
- software-architect
  - Adopted: `globalThis` singleton with injected `now`; fingerprint `{presenceId, seatId, checkedInAt}` + lazy filter; no
    migration; validate+set in one synchronous block; lazy per-entry revalidation on layout version change (matches spec);
    org-keyed bounded grid cache; pure sliding-window decider in `src/lib` with in-memory state keyed `org:sub`, run before DB;
    hub `lastClosedAt`/`isOpen` (as one `callerStreams` method), `closeAll` = "closed at now"; lazy sweep on read/write plus one
    unref'd interval; the four codes (two are new); single-instance limit documented.
  - Rejected: Promise-returning store methods. A synchronous store makes GAME-033's compare-and-set trivially atomic in one
    tick; an async interface would push the atomic check into the store anyway, and a shared backend is outside §8 (single
    instance). If one is ever needed it is a new decision and a new ticket.
  - Adopted with change: `takenSitSpots`/`onChange` hooks are left to GAME-033/GAME-031 (they are additive methods on this
    store; adding unused hooks now would be dead code). `list(org, room)` already returns `sit` so GAME-033 can derive occupancy.
  - Open question 1 (what the 429 counts): every attempt that reaches the limiter and passes (i.e. every non-429 attempt with a
    valid body, including ones later refused 409/422) is recorded; 429 attempts are not recorded. Protects the DB; question 2.
  - Open question 2 (reset): part of POST (`{reset:true}`), the client sends it on room open in **GAME-032** (its scope:
    "reset on room open").
  - Open question 4 (`positions` signal kind): left to GAME-031.

## Assumptions
- **GAME-031 overlap.** GAME-031's scope item "Expose the per-member open-stream count the store needs for the 60 s clear" and AC
  "When a member's last room stream closes, the store is told and clears the position after 60 s" are delivered here
  (`hub.callerStreams` + lazy liveness), because this ticket's AC4 requires the 60 s rule. The GAME-031 planner should treat
  them as done and only add the `positions` kind and `deliverLocal`. GAME-031 also edits `hub.ts` (rebase expected; batch is
  sequential, so no conflict in practice).
- **Hotspots.** `src/lib/api/error.ts` and `src/ui/copy/api.ts` will also be edited by GAME-033 (`spot_taken`);
  `src/server/realtime/positions.ts` and the POST route by GAME-033; `hub.ts` by GAME-031. GAME-029 (drawing, UI) shares no file.
- **Single process (§8).** Positions, limiter and grid cache are per process. With two instances or during a rolling deploy
  overlap, reads may disagree and stream liveness on one instance cannot see the other; positions reset on restart (spec
  accepts: "A server restart puts every character back at its seat"). The hub's room signals are cross-instance (LISTEN/NOTIFY),
  positions are not. The orchestrator should record this as a decision entry (`work/decisions.md` is not edited by this ticket); question 3.
- A same-room check-in while already active is a no-op (`checkIn`, `presence.ts` l.170) and writes no row, so it does not
  clear the position; a real re-check-in (reopen) changes `checked_in_at` (l.152) and does. If two reopens fall in the same
  millisecond the fingerprint would match — accepted (the seat id/presence id would also need to match; negligible).
- Provider check-ins: the routes do not call `syncProviderCheckIns` (the presence GET does). A not-yet-synced provider
  check-in means POST returns 409 until the next presence read syncs it; acceptable because the client only offers movement
  once presence shows the member checked in.
- A room with no saved layout uses the computed default (`getRoomLayout` returns it); positions validate against that grid.
- The 60 s clock starts at the later of the last stream close and the last write, so a POST that arrives before the SSE opens
  is not dropped.
- `updatedAt` uses the server clock; the client never sends a time (spec l.1571).
- Diacritics / dates: no names stored; `workDate` via `workDateUtc7` (UTC+7) as everywhere else.
- Size: roughly 450 production lines + 600 test lines. Kept as one ticket (the ACs are only meaningful together); if it runs
  long, the interval sweep (step 4) can become a follow-up since lazy per-room sweeps already bound active rooms.

## Questions for Ming (non-blocking; the plan proceeds on the defaults)
1. **Layout save clearing (ticket vs spec).** The ticket says a layout save clears positions; the spec (l.1591) says only the positions the new layout makes invalid. *Default: follow the spec (re-validate each position; keep the valid ones).*
2. **What the rate limit counts.** *Default: every write attempt with a valid body that is not itself refused with 429, including attempts later refused with 409/422, so retries cannot hammer the database. A 429 does not extend the lockout.*
3. **Single-instance limit.** Positions are kept per server process: with two instances or during a deploy overlap, viewers may see different positions, and a deploy puts everyone back at their seats. *Default: accept this and record it as a decision; revisit only if simap ever runs more than one instance.*
4. **Walking to your own seat.** *Default: walking to your own checked-in seat spot is the same as "back to my seat" (the stored position is cleared and the character draws as PRE-06 present).*

## Blocking questions
None.

## Split proposal
None (see the size note under Assumptions).
