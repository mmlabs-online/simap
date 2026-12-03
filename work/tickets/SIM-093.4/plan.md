Status: READY

# Plan — SIM-093.4: Notifications: member SSE stream (`GET /api/me/events`)

Gate: none (no High path touched; see Files). Slice 2 of the SIM-093 Split proposal.

## Scope summary
- Spec NTF-01, `docs/spec-v1.md:944-945`: "New notifications reach an open tab over the D93 signal mechanism (Postgres
  LISTEN/NOTIFY + SSE); while the stream is down the app falls back to polling."
- Spec NTF-01 *Rules*, `docs/spec-v1.md:960`: "Every row is org-scoped (R6); a member reads and marks only their own
  notifications".
- D118 (`work/decisions.md:125`): "delivered over the existing SSE signal (D93) with polling fallback."
- D93 (`work/decisions.md:100`): "(2) One dedicated LISTEN connection per server process from `DATABASE_URL` (outside
  the pool, no new env), reconnecting with backoff; when it is lost every stream closes. (3) … 503 when the DB/listener
  is unavailable or above 500 streams per process; `text/event-stream`, `Cache-Control: no-cache, no-transform`;
  `ready` on open, `signal` with `{kind}`, ping every 25 s; no event ids (clients refetch on every ready); closes at
  token exp, at most 60 min. A deactivated or demoted member keeps an open stream until then (signals carry no data;
  every refetch is re-checked). (4) Client: … the stream is closed while the browser tab is hidden."
- SIM-093 plan, Split proposal slice 2 (`work/tickets/SIM-093/plan.md:305-310`): "`MEMBER_EVENTS_CHANNEL` second
  `LISTEN` in `src/server/realtime/listener.ts` (same connection, no new env); `parseMemberSignal` in
  `src/lib/validate/`; a second key space `org:member:<id>` in `src/server/realtime/hub.ts`; `GET /api/me/events` (user
  tier, 503/cap/token-exp/60-min as D93 (3), member resolved from `sub`); decide the two-streams-per-tab budget (A8 cap
  500, browser ~6 per origin) before SIM-093.2."
- Write side already merged (SIM-093): `src/server/notifications/write.ts` sends
  `pg_notify('simap_member_events', {org, member, kind:"notification"})` per distinct recipient;
  `src/lib/realtime/signal.ts:15-27` has `MEMBER_EVENTS_CHANNEL`, `MEMBER_SIGNAL_KINDS`, `buildMemberSignal`.

### Connection-budget decision (ticket Scope bullet 5, AC4)
**A separate member stream, not multiplexed with the room stream**, with these rules:
1. **Own process cap of 500 member streams** in the hub, counted apart from the D93 A8 room cap of 500, so member
   streams never take room-stream capacity and D93 (3) stays unchanged for `/api/rooms/[id]/events`. (Code: hub test.)
2. **Closed while the tab is hidden**, reopened on visible, as D93 (4). The existing client state machine
   (`src/lib/realtime/client.ts`) already does this; this ticket makes its kind type generic so SIM-093.2 reuses it
   unchanged for the member stream. (Code: client test with a member-kind client.) Budget per tab: hidden 0, visible
   check-in tab 2, any other visible tab 1.
3. **Polling fallback while down** and a slow safety-net poll while live are the bell's job (SIM-093.2 acceptance;
   NTF-01 "falls back to polling"). Not code here.
4. Cross-tab sharing (BroadcastChannel / Web Locks leader) is **not** built; it is only needed if the public origin is
   HTTP/1.1 (6 connections per origin). Ming checks the protocol after merge (below); if HTTP/1.1, a follow-up goes
   to SIM-093.2.

Why not multiplex: the room stream is per room and its URL/404 semantics are pinned by D93 (3); a multiplexed stream
would need a runtime subscribe protocol and a D93 amendment (Ming decision). A separate stream stays inside D93.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A notification written for member X reaches X's open `/api/me/events` stream and no other member's stream. | `hub.test.ts` › "member signal reaches only that member's subscribers"; `listener.test.ts` › "routes the member channel to deliverMember and the room channel to deliver"; `stream.test.ts` › "openMemberStream sends a signal frame for its member only"; `src/app/api/me/events/route.test.ts` › "subscribes with the token's org and the member resolved from sub". `pnpm test` green. |
| 2 | The stream carries ids and the kind only; it follows the D93 limits (503 when the listener is down, cap, token expiry, 60 minutes). | `member-signal.test.ts` (exact keys, ids only); `stream.test.ts` › member frame is exactly `event: signal\ndata: {"kind":"notification"}\n\n`, closes at exp / 60 min; `route.test.ts` › 503 without pool / realtime / listener / at cap, token expiry closes after ready, exact headers. |
| 3 | A member of another org or with another `sub` never receives X's signal. | `hub.test.ts` › "same member id in another org gets nothing"; `route.test.ts` › "member lookup uses the token's org and sub, not client input" and "super-admin grant or no member row: 404, nothing subscribed"; `read` export test (`myMemberId`) › "super_admin → null without a query; query scoped to the token org". |
| 4 | The connection-budget choice is written in the plan and covered by a test where it is code. | This plan, "Connection-budget decision". `hub.test.ts` › "room and member caps are separate"; `client.test.ts` › "a member-kind client closes while hidden and reopens on visible". |

Also: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` green.

## Ming verification after merge
- Manual (ticket Test plan): two browsers in one org, member A requests a seat, Manager B approves; with A's tab open on
  any page, `curl -N -H "Authorization: Bearer <A token>" https://<host>/api/me/events` (or DevTools on the stream once
  SIM-093.2 wires it) shows `event: signal` / `{"kind":"notification"}` within about a second; B's own stream shows
  nothing.
- Protocol of the public origin (HTTP/2 or HTTP/1.1) at the proxy/ingress: DevTools Network "Protocol" column on any
  `/api/*` request. If `http/1.1`, open a follow-up for cross-tab stream sharing before SIM-093.2 ships (budget rule 4).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/validate/member-signal.ts` | create `parseMemberSignal(text): MemberSignal \| null`, mirror of `src/lib/validate/room-signal.ts:1-31` (exact keys `org`,`member`,`kind`; both canonical uuids; kind in `MEMBER_SIGNAL_KINDS`; 512-char cap) | ticket Scope 2; boundary validation | No |
| `src/lib/validate/member-signal.test.ts` | create | parser tests | No |
| `src/server/realtime/hub.ts` | add `members` map keyed `${org}:${member}`, `memberCount`, `memberCap` dep (default 500), `subscribeMember`, `deliverMember`; `closeAll` clears both maps; midnight `arm`/`disarm` (lines 50-66, 75) key off the room count only; `size()` returns the total; add `MemberSubscriber` type | ticket Scope 3; budget rule 1 | No |
| `src/server/realtime/hub.test.ts` | add member tests | AC1, AC3, AC4 | No |
| `src/server/realtime/listener.ts` | `ListenerDeps.hub` (line 16) adds `"deliverMember"`; notification handler (100-102) routes `ROOM_EVENTS_CHANNEL` → `deliver`, `MEMBER_EVENTS_CHANNEL` → `deliverMember`; after line 106 `await c.query(\`LISTEN ${MEMBER_EVENTS_CHANNEL}\`)` before `up = true` (a failure falls into the existing catch → `lost`) | ticket Scope 1 | No |
| `src/server/realtime/listener.test.ts` | update the fake hub (line 71) and line 84 expectation to both LISTENs; add routing + second-LISTEN-failure tests | AC1, D93 (2) | No |
| `src/server/realtime/stream.ts` | extract the body of `openRoomStream` (30-88) into an internal `openSignalStream<K>({ subscribe, expiresAt, now, setTimer, clearTimer, signal })`; `openRoomStream(d: StreamDeps)` keeps its signature and calls it; add `openMemberStream({ hub: Pick<Hub,"subscribeMember">, scope, memberId, … })` | one shared ping / expiry / cleanup body (no copy) | No |
| `src/server/realtime/stream.test.ts` | existing tests unchanged; add an `openMemberStream` describe | AC1, AC2 | No |
| `src/server/notifications/read.ts` | export `myMemberId` (line 24, add `export`); no behaviour change | member resolved from `sub` with the same super-admin semantics as the notification list | No |
| `src/server/notifications/read.test.ts` | create: unit test of `myMemberId` with a fake db | AC3 | No |
| `src/app/api/me/events/route.ts` | create `GET`, `withAuth(…, { tier: "user" })`, `dynamic = "force-dynamic"`, `runtime = "nodejs"`; order as API contract | ticket Scope 4 | No |
| `src/app/api/me/events/route.test.ts` | create, modelled on `src/app/api/rooms/[id]/events/route.test.ts` | AC1-AC3 | No |
| `src/lib/realtime/client.ts` | make `EventsSink`, `RoomEventsDeps`, `createRoomEventsClient` generic `<K extends string = RoomSignalKind>` (lines 5-25, 42, 157); type-only, behaviour unchanged, room callers compile unchanged | budget rule 2 reusable by SIM-093.2 | No |
| `src/lib/realtime/client.test.ts` | add one test with a `MemberSignalKind` client: hidden closes (aborts), visible reopens | AC4 | No |

No `src/server/http/**`, auth, config, env or migration file changes; `getRealtime()` (`src/server/realtime/index.ts`)
needs no change (`createHub` defaults apply).

## Data model / migration
None. Member lookup uses the existing `members_org_sub_key unique (org_id, sub)` index
(`db/migrations/20261120150000_init.sql:52`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/me/events` | bearer token; no params, no body; any query string or `x-org` header is ignored | 200 `text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`. Body: `retry: 5000` + `event: ready` / `data: {}` at open; `event: signal` / `data: {"kind":"notification"}` per (merged, 250 ms) signal; `: ping` every 25 s; ends at `min(token exp, open + 60 min)`; no event ids | 401 `unauthenticated`, 400/403 `org_required`, 403 `member_deactivated` (wrapper only, before any side effect, R7); 404 `not_found` (super-admin grant or no member row in the token org); 503 `unavailable` (no pool, no realtime, listener not up within 3 s, member cap reached) | every tier (`tier: "user"`) |

Clients must ignore unknown `kind` values (documented in the route's doc comment). The room contract is unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/member-signal.test.ts` › accepts exactly `{org, member, kind:"notification"}` built by `buildMemberSignal` | parser happy path |
| same › null for: extra key, missing key, a room payload `{org, room, kind}`, non-uuid / non-canonical ids, unknown kind (`presence`), > 512 chars, invalid JSON, array, `null`, non-string | AC2 ids+kind only, boundary validation |
| `src/server/realtime/hub.test.ts` › member signal reaches only that member's subscribers (two members, same org) | AC1 |
| same › same member id in another org gets nothing; malformed member payload dropped | AC3, R6 |
| same › a room payload to `deliverMember` and a member payload to `deliver` reach nobody; a room subscriber whose room id equals a member id gets no member signal | key spaces separate |
| same › a burst of member signals within 250 ms sends one per subscriber | merge window |
| same › room and member caps are separate: at 500 room subscribers `subscribeMember` still works and vice versa; the 501st member subscribe returns null; custom `memberCap` honoured | AC4 budget rule 1 |
| same › midnight: member-only subscribers arm no timer; with both, `presence` goes to room subscribers only | D79 timer not leaking |
| same › `closeAll` closes member and room subscribers and `size()` is 0; member unsubscribe idempotent | D93 (2) lost → every stream closes |
| `src/server/realtime/listener.test.ts` › one client LISTENs both channels once (`["LISTEN simap_room_events", "LISTEN simap_member_events"]`) | Scope 1 |
| same › routes `simap_member_events` to `deliverMember`, `simap_room_events` to `deliver`, other channels to neither | AC1 |
| same › a failing second LISTEN leaves the listener down (`ensureUp` false within timeout), calls `closeAll`, reconnects and LISTENs both again | consult risk "second LISTEN failure" |
| `src/server/realtime/stream.test.ts` › openMemberStream: retry + ready, signal frame exactly `{"kind":"notification"}` for its member only, closes at exp and at 60 min, returns null at the member cap, hub `closeAll` closes it | AC1, AC2 |
| `src/server/notifications/read.test.ts` › `myMemberId`: super_admin → null with no query; member → query `where org_id = $1 and sub = $2` with the scope org and sub; no row → null | AC3 |
| `src/app/api/me/events/route.test.ts` › 503 without a pool, before any lookup | AC2 |
| same › super-admin grant or no member row: 404 `not_found`, nothing subscribed, realtime not touched | AC3 |
| same › member lookup uses the token's org and sub, not client input (`x-org` header, `?member=` query ignored); subscribes with `("o1", <resolved id>)` | AC1, AC3, R6 |
| same › 503 when realtime is null, the listener is down (`ensureUp(3000)` false) or `subscribeMember` returns null | AC2 |
| same › 200 with the exact headers and the ready frame first | AC2 |
| same › a token that expires closes the stream right after ready | AC2 |
| same › auth failure (401) and a deactivated member (403 `member_deactivated`) come from the wrapper before any lookup; the handler itself never returns 401/403 | R7 |
| `src/lib/realtime/client.test.ts` › a member-kind client closes while hidden and reopens on visible, forwarding `notification` | AC4 budget rule 2 |

## Approach
1. `src/lib/validate/member-signal.ts` (+ test): copy the shape of `parseRoomSignal`, keys `org`/`member`/`kind`,
   `MEMBER_SIGNAL_KINDS`. Pure lib (R1).
2. Hub: generic internal `Entry<K>`; keep `rooms`, add `members`; separate `roomCount` / `memberCount`, `cap` (room,
   unchanged default 500) and new `memberCap` (default 500). `arm()` returns early when `roomCount === 0`; `remove`
   decrements the right counter and disarms only on `roomCount === 0`. `deliverMember(payload)` uses
   `parseMemberSignal` and the `${org}:${member}` key. `closeAll` collects both maps. Existing hub tests must stay
   green unchanged.
3. Listener: second `LISTEN` before `up = true` inside the same `try`; route by channel; keep the `c === current`
   guard. Logs stay `{event}` only (R3).
4. Stream: extract `openSignalStream`; `openRoomStream` signature and behaviour unchanged (existing `stream.test.ts`
   untouched and green); add `openMemberStream`.
5. `read.ts`: export `myMemberId` (same super-admin → null semantics as the list, so the stream 404 matches the
   empty list).
6. Route `src/app/api/me/events/route.ts`: `getPool()` null → 503; `myMemberId(pool, ctx.scope, ctx.sub, ctx.access)`
   null → 404; `getRealtime()` null or `!ensureUp(3000)` → 503; `openMemberStream` null → 503; else 200 with the room
   route's headers. Only reads before the stream; no writes, so R7 holds (401/403 only from `withAuth`). R6: org from
   `ctx.scope` (verified token), member from `ctx.sub`; the hub key includes the org.
7. Client: add the generic type parameter with default; no logic change. Add the member-kind test.
8. Run the Checks. No env names (R3), no migration (R2), layers: route → server/lib, server → server/lib, lib → lib
   (R1, `pnpm check:layers`).

Size estimate: about 200 product lines, about 300 test lines. One cycle.

## Specialist input used
- consult-api-platform-engineer Finding 1-3, 7: adopted as the basis (write side done; resolve member from `sub`;
  second LISTEN on the same connection; wrapper already fits R7).
- Finding 4 / Risk "midnight timer": adopted (separate `members` map, midnight timer counts rooms only, test).
- Finding 5 / OQ5: adopted, generalise `openRoomStream` into a shared body with `stream.test.ts` unchanged.
- Finding 6: adopted as a type-only generic on the client (needed for budget rule 2 test); hook wiring stays SIM-093.2.
- API contract recommendation: adopted as written (order, codes, frames, headers).
- Parser / listener / hub recommendations: adopted.
- Connection budget: separate stream (adopted); mitigation (a) hidden close (adopted, existing code + test); (b)
  separate member cap 500 (adopted, OQ2); (c) bell polling fallback (carried to SIM-093.2); (d) cross-tab sharing
  (deferred, depends on the HTTP version check under Ming verification, OQ3).
- Risk "missed signals": carried to SIM-093.2 (bell refetches on every `ready`).

## Assumptions
- A1 (consult OQ1) Super-admin grant or no member row → 404 `not_found`. Matches `GET /api/me/notifications`
  returning empty for these callers (`read.ts:30`, `:50`) and the room stream's 404 shape; a 404 makes the client stop
  (no idle connection). SIM-093.2 must treat a stream 404 as "poll only, no reconnect".
- A2 (consult OQ2) Member streams get their own cap of 500 per process; the room cap stays 500 (D93 A8 unchanged).
  Streams hold no DB connection, so up to 1000 open responses per process is acceptable. Ming can ask for one shared
  cap instead (that would change D93's effective room capacity).
- A3 (consult OQ3) The proxy protocol is unknown from the repo; not blocking for the server side. Checked by Ming after
  merge; HTTP/1.1 → follow-up for cross-tab sharing before SIM-093.2 ships.
- A4 (consult OQ4) Hook placement is SIM-093.2's decision; recommended there: open in the global shell for every
  signed-in visible tab (the bell is global, and NTF-01 says "reaches an open tab").
- A5 A member deactivated while the stream is open keeps it until expiry, as D93 (3) accepts; the stream carries no
  data and `GET /api/me/notifications` re-runs the gate.
- A6 Hotspots: no other open ticket (`IN_PROGRESS` / `REVIEW` / `DONE`) edits `src/server/realtime/**`,
  `src/lib/realtime/client.ts` or `src/server/notifications/read.ts` (SIM-115, the only `DONE`, does not). SIM-093.3
  (BACKLOG) will touch `src/server/notifications/write.ts`, not these files.
- A7 Tier `user` covers "every tier" (Manager and Admin pass `atLeast`).

## Blocking questions
None.

## Split proposal
None.
