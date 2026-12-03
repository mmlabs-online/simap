# SIM-093.4 consult: `GET /api/me/events` (API contract and connection budget)

Read-only. I read the ticket, D93, D118, D125 and D126, spec NTF-01, the SIM-093 plan, and the code under `src/server/realtime`, `src/server/notifications`, `src/lib/realtime` and `src/app/api/rooms/[id]/events/route.ts`.

## Findings

1. **The write side is done.**
   - `/home/user/simap/src/server/notifications/write.ts` sends one `pg_notify('simap_member_events', {org, member, kind:"notification"})` per distinct recipient, inside the writing transaction.
   - `/home/user/simap/src/lib/realtime/signal.ts` already has `MEMBER_EVENTS_CHANNEL`, `MEMBER_SIGNAL_KINDS = ["notification"]` and `buildMemberSignal`.
   - Nothing consumes the channel yet.
2. **The signal key is the member id (a uuid), but the token carries `sub`.**
   - The route must resolve `members.id` from `(org_id, sub)`.
   - `/home/user/simap/src/server/notifications/read.ts` has a private `myMemberId`. It returns null for the D86 super-admin grant and for a missing row, and the notification list then comes back empty.
   - The stream should reuse that helper by exporting it (or a thin shared copy) and keep the same semantics.
3. **The listener is hard-wired to the room channel** (`/home/user/simap/src/server/realtime/listener.ts`).
   - It runs `LISTEN ${ROOM_EVENTS_CHANNEL}` and delivers only when `m.channel === ROOM_EVENTS_CHANNEL`.
   - It needs a second `LISTEN` on the same connection, and routing by channel to `hub.deliver` (room) or a new `hub.deliverMember`.
   - `lost()` already calls `hub.closeAll()`, so a hub that holds both key spaces closes member streams on a drop with no extra work (A11).
   - `ListenerDeps.hub` is `Pick<Hub, "deliver" | "closeAll">` and must grow.
   - The second `LISTEN` must run before `up = true`, and a failure on it must fall into the same connect-failed path.
4. **The hub is typed to `RoomSignalKind`** (`/home/user/simap/src/server/realtime/hub.ts`).
   - `Subscriber.send(kind: RoomSignalKind)`, the `rooms` map, `parseRoomSignal` and the midnight `presence` broadcast are all room-specific.
   - The midnight D79 timer iterates `rooms`. Member entries must not receive `presence`, so keep a separate `members` map, or tag entries and skip them in the timer.
   - `count` and `cap` are shared today. `arm`/`disarm` key off `count`, so the midnight timer would stay armed for member-only streams unless it counts room entries only.
5. **`openRoomStream` is almost generic** (`/home/user/simap/src/server/realtime/stream.ts`).
   - It has `retry` + `ready`, `signal` frames, a 25 s ping, an end at `min(token exp, 60 min)`, and a single idempotent cleanup.
   - Only the `hub.subscribe(org, room, …)` call and the frame payload are room-specific.
   - Refactor it into a shared `openStream({subscribe, ...})`, or add `openMemberStream` that shares the body. Do not copy it.
6. **The client state machine is already reusable.**
   - `/home/user/simap/src/lib/realtime/client.ts` (`createRoomEventsClient`) holds the backoff, the silence watchdog, the hidden-tab close and `ApiAccessError` stop. It uses `RoomSignalKind` only in its types.
   - Make that type a generic or a union so the bell hook (SIM-093.2) can reuse it.
7. **Auth wrapper behaviour already fits R7.**
   - `withAuth` (`/home/user/simap/src/server/http/with-auth.ts`) runs `memberGate` before the handler. A deactivated member gets 403 `member_deactivated` before anything opens.
   - A member deactivated while a stream is open keeps it until expiry. D93 (3) accepts this: signals carry no data, and every refetch is re-checked.
   - Here that is safe too. The stream says "something new", and `GET /api/me/notifications` re-runs the gate.
8. **Budget facts.**
   - A tab already holds one room stream on the check-in page. It closes when the tab is hidden (D93 (4)).
   - A member stream for a global bell would be open on every page, so a tab on the check-in page holds two.
   - D93 sets the process cap at 500. It is one shared `count` today, so member streams would eat room-stream capacity.
   - Browsers allow about 6 connections per origin over HTTP/1.1, shared across all tabs of that origin. If TLS terminates on HTTP/2 the limit is far higher. I could not verify the proxy's protocol from the repo (open question 3).

## Recommendations

### API contract for `GET /api/me/events`

- **Auth:** `withAuth(handler, { tier: "user" })`. There is no path parameter. All of 401, 403 and `member_deactivated` come from the wrapper before any side effect (R7).
- **Handler order**, matching the room route:
  1. `getPool()` is null: 503 `unavailable`.
  2. Resolve the member id from `(scope, ctx.sub)`. Super-admin access or no row: 404 `not_found` (see open question 1). Use an indexed `orgQuery`, scoped by the token's org (R6).
  3. `getRealtime()` is null, or `listener.ensureUp(3000)` is false: 503.
  4. Open the stream. If the hub is at its cap: 503 `unavailable`.
- **Domain refusals** use no 409/422, because there are none here.
- **Response:** 200 with the same headers as the room route (`text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`).
- **Events:**
  - `retry: 5000` at open.
  - `event: ready`, data `{}`.
  - `event: signal`, data `{"kind":"notification"}`. This is the only kind. The payload has no member id, no org, no notification id and no count, so the client always refetches `/api/me/notifications` (ids and kind only, D93 (1)).
  - `: ping` comment every 25 s.
  - The stream has no event ids (the client refetches on every `ready`, which covers signals missed while down).
  - The stream ends at the token's `exp`, or 60 min after open if sooner. A clean close with at least 10 s live makes the client reconnect at once.
- **Error body:** the existing `apiError(status, code)` shape. Codes used: `unauthenticated`, `org_required`, `forbidden` (unreachable at tier user), `member_deactivated`, `not_found`, `unavailable`, `internal`.
- **Compatibility:** purely additive. Room contracts do not change. Unknown `kind` values must be ignored by clients, so document that.

### Server changes

- **Parser:** add `src/lib/validate/member-signal.ts` with `parseMemberSignal`. Mirror `parseRoomSignal`:
  - exactly the keys `org`, `member` and `kind`;
  - both ids canonical uuids;
  - kind in `MEMBER_SIGNAL_KINDS`;
  - 512-char cap;
  - null otherwise.
- **Listener:**
  - `LISTEN` both channels on the one connection, with no new env.
  - Route by `m.channel`.
  - Keep the `c === current` guard.
- **Hub:**
  - A second map keyed `${org}:${member}` (R6: the org is part of the key, so another org's equal member id can never match).
  - `subscribeMember` and `deliverMember`, with the same 250 ms merge window, and `closeAll` clearing both maps.
  - `size()` should keep returning the total.
  - Test that a signal for member X reaches only X's subscriber, and not the same member id in another org, nor a room subscriber.

### Connection budget

**Recommendation: a second, separate member stream. Do not multiplex it with the room stream.**

Reasons:
1. **Lifetimes differ.**
   - The room stream is per room and exists only on the check-in page. Its URL carries the room, and its 404 means "not visible to you in this org".
   - The bell lives in the shell on every page.
   - Multiplexing would force a global stream whose room subscription changes at runtime. That means a new subscribe/unsubscribe protocol, a new auth check per room, and a rewrite of the D93 contract.
2. **D93 pins the contract.** A multiplexed stream would amend D93, which needs Ming's decision. A separate stream stays inside it.
3. **Cost is small.** It is one extra connection per visible tab, the SSE comment pings are tiny, and ids and kind are the only payload.

Mitigations, to write in the plan and cover with tests where they are code:
- **(a) The member stream closes while the tab is hidden and reopens on visible**, the same rule as D93 (4). The reused client already does this. A hidden tab holds 0 streams, a visible check-in tab holds 2, and any other visible tab holds 1.
- **(b) A separate process cap for member streams, default 500**, so room-stream capacity (D93 A8) is unchanged. That is two counters in the hub, with a test that filling one does not block the other. If you would rather keep a single cap, raise it, because it is a shared-pool halving of capacity otherwise. The first option needs no D93 change, so I prefer it.
- **(c) Bell fallback, mandatory:** while the stream is down, the bell polls (NTF-01 "falls back to polling"). While it is live, a slow safety-net poll (3 min, as D93 (4)) covers missed signals.
- **(d) Optional, SIM-093.2 territory:** one member stream shared across same-origin tabs through a `BroadcastChannel` or Web Locks leader. This removes the HTTP/1.1 six-connection risk. It is not needed if the origin is on HTTP/2. I would defer it unless the proxy turns out to be HTTP/1.1.

## Risks

- **HTTP/1.1 origin limit.** Three visible check-in tabs would hold 6 streams and starve ordinary fetches. This is likely only if the proxy does not speak HTTP/2. Verify before SIM-093.2 ships, and use (d) if it does not.
- **Midnight timer.** Because the room-only midnight broadcast and `count` are shared, a naive second key space in the same map would send `presence` to member subscribers. Their `send` is typed to one kind, and a type widening could let it through silently. Add a test.
- **Missed signals.** A signal sent while no stream is open is lost (NOTIFY is not queued). The `ready` refetch and the bell's initial fetch cover it. This is correct only if the bell fetches on every `ready`. Put that in the SIM-093.2 acceptance.
- **Listener restart race.** A drop calls `closeAll`, so clients reconnect with backoff and refetch on `ready`. A notification committed during the gap shows only through that refetch. This is acceptable and matches D93.
- **Second `LISTEN` failure.** If it fails on connect, the whole listener must report down. Otherwise room streams run while member streams would hang open and get no signals. Cover it in `listener.test.ts`.
- **Deactivated members with an open stream** keep it up to 60 min. This is accepted under D93 (3), and the stream gives no data.
- **R1/layers.** `parseMemberSignal` belongs in `src/lib/validate/`. The server files keep `import "server-only"`. The route stays under `src/app/api` and is the only entry to `src/server`.

## Open questions

1. **Super-admin grant or no member row:** return 404 `not_found` (my recommendation), or open an idle stream that never signals? 404 makes the client stop retrying and fall back to polling. The idle stream wastes a connection. `GET /api/me/notifications` already returns empty for these callers, so 404 on the stream is consistent. Confirm the bell client treats a 404 on the stream as "poll only, no backoff".
2. **Cap policy:** a separate member-stream cap of 500 (recommended), or one shared 500 cap? A shared cap changes D93's effective capacity and needs Ming's OK.
3. **HTTP version at the proxy/ingress:** HTTP/2 or HTTP/1.1? That decides whether mitigation (d) is needed.
4. **Hook placement:** should the stream open for any signed-in tab (global shell, recommended, since the bell is global), or only once the bell is opened? Opening on demand would save connections but loses "reaches an open tab at once".
5. **Should the hub or stream refactor reuse `openRoomStream` by generalising** (my recommendation), or add `openMemberStream` beside it? The first avoids drift in ping, expiry and cleanup. It touches a tested D93 file, so `stream.test.ts` must stay green unchanged.

Files:
- /home/user/simap/src/server/realtime/listener.ts
- /home/user/simap/src/server/realtime/hub.ts
- /home/user/simap/src/server/realtime/stream.ts
- /home/user/simap/src/server/realtime/index.ts
- /home/user/simap/src/app/api/rooms/[id]/events/route.ts
- /home/user/simap/src/lib/realtime/signal.ts
- /home/user/simap/src/lib/realtime/client.ts
- /home/user/simap/src/server/notifications/read.ts
- /home/user/simap/src/server/notifications/write.ts
- /home/user/simap/src/server/http/with-auth.ts
- /home/user/simap/src/lib/validate/room-signal.ts
