Status: READY

# Plan — SIM-084: Realtime room updates over SSE with Postgres LISTEN/NOTIFY

Gate: plan-approval (High paths `src/server/http/with-auth.ts` **and** `src/server/identity/verify.ts`, see A10).
Ming asked for one ticket and one PR (ticket "Notes from Ming", 2026-12-01), so there is no split. Ming can approve
every default below in one line: **"SIM-084: approve A1–A15 as proposed"**. Defaults marked **[AC]** change or add
to the ticket's acceptance criteria; the reworded criteria are in the table below.

## Scope summary
Ticket scope reference (Ming 2026-12-01): "one ticket for the three items, one PR when all are done (size L on Ming's
call, no split). It changes `docs/spec-v1.md` §6 PRE-06 / PRE-08 *Polling* ("no websockets or SSE"), D76 (presence
cadence) and D92 (chat cadence): the ticket records a new decision (D93) and amends the spec in the same PR. Stack
stays as is (Next.js route handlers, `pg`, no new dependency or service); R1, R6, R7 apply."

Spec text this ticket amends (quoted as it stands):
- PRE-06 (`docs/spec-v1.md:812-814`): "Other members' check-ins, moves and check-outs appear by **polling** every
  30–60 s (no websockets; stack unchanged), with their walk-in or walk-out. This amends D24 for the presence view only
  (D76). Polling pauses while the tab is hidden."
- PRE-08 *Polling* (`docs/spec-v1.md:889-892`): "(no websockets or SSE; stack unchanged) While the Chat tab is open and
  the browser tab is visible, chat polls every 3–5 s with `after=<id>`. Otherwise (Who's here tab open) the unread
  count refreshes at the presence cadence, 30–60 s (PRE-06). Polling pauses while the browser tab is hidden."
- D92 (4): "Chat polls every 3–5 s while the Chat tab is open and the browser tab visible, else 30–60 s as presence;
  cursor `after=<id>`; no websockets/SSE."
- D79: "the presence work day and its end-of-day boundary use UTC+7 (Asia/Ho_Chi_Minh) for every org".
- D82 (spec, `src/server/presence/end.ts:15-19`): losing the seat ends the check-in, inside the caller's transaction.

Ticket items: (1) server event stream (NOTIFY on presence/chat writes, one LISTEN connection, `GET
/api/rooms/[id]/events`), (2) check-in map client (refetch on signal, 2–5 min safety-net poll, D76 fallback), (3) chat
client (refetch `after=` + unread on signal, same fallback). Out of scope (ticket): WebSockets, custom server, Redis,
hosted realtime; row data on the stream; other pages; speech-bubble changes beyond reading the same refreshed data.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | **[AC, reworded per A1 + A12]** Each presence write (self check-in, check-out, move, applied provider check-in, D82 system check-outs for seat / member / room) and each chat post/delete sends exactly one `NOTIFY` via `pg_notify` inside its transaction (Postgres delivers it on commit only, drops it on rollback), payload only `{org, room, kind}` with `kind` in `presence \| chat`; no-op and refused writes send nothing. End of day (no DB write, D79) is signalled by one server `presence` signal to every open stream at UTC+7 midnight. | `pnpm test:db` › `src/server/realtime/notify.db.test.ts` (every path listed, plus rolled-back / no-op cases); `pnpm test` › `hub.test.ts` "midnight boundary signal" and `work-date.test.ts` "msUntilNextWorkDate"; `signal.test.ts` payload keys exactly `org, room, kind`. |
| 2 | **[AC, adds per A6/A8/A9]** `GET /api/rooms/[id]/events` answers auth errors only from the auth wrapper (R7), 404 for a non-uuid id or a room outside the token's org (R6), 503 `unavailable` when the DB / listener is unavailable or the per-process cap is reached, and otherwise streams `text/event-stream` with `Cache-Control: no-cache, no-transform`, a heartbeat every 25 s (at most 30 s), only signals for that org and room, and closes when the token's `exp` passes (and at the latest 60 min after open). | `src/app/api/rooms/[id]/events/route.test.ts` (codes, headers, first frames, no 401/403 from the handler); `src/app/api/routes-guarded.test.ts` (route guarded, no "authorization" in source); `stream.test.ts` (heartbeat, close at exp, 60-min cap); `hub.test.ts` "cross-org / other room never delivered"; manual: `curl -N -H "Accept: text/event-stream"` against `pnpm dev` (dev token) shows `retry`, `event: ready`, `: ping` every 25 s. |
| 3 | One `LISTEN` connection per server process, outside the `max: 5` pool, reconnects after a drop; a closed stream removes its subscriber (no leak), covered by unit tests. | `listener.test.ts` (single client, reconnect with backoff, LISTEN re-issued, health ping, streams closed on loss); `hub.test.ts` + `stream.test.ts` (size back to 0 after abort, after cancel, after failed write, after exp; cleanup idempotent; timers cleared). Manual: `select count(*) from pg_stat_activity where application_name = 'simap-realtime'` = 1 with two tabs open. |
| 4 | **[AC, clarified per A2]** A second browser sees a self check-in, check-out or move (and a D82 system check-out) on the check-in map within 2 s (plus the walk animation); a provider check-in shows at the next presence refetch in that org (any signal-driven refetch or the ≤ 3 min safety net). With the stream down, presence still updates at the D76 cadence; with it up, the poll runs every 3 min (A3). | `poll.test.ts` (live → 180 s, drop → immediate load then 45 s, `reschedule`, trailing re-run); `client.test.ts` (ready → live, signal dispatch, backoff, watchdog, hidden close); manual two-browser run on `pnpm dev` per the ticket test plan (record timings in impl-log). |
| 5 | A new chat message or deletion appears in another member's open Chat tab within 2 s without the 3–5 s poll; the unread count updates on the Who's here tab; fallback as above. | `src/lib/chat/poll.test.ts` (`chatPollDelay` with `live`: 180 s both tabs; not live: 4 s / 45 s unchanged); `client.test.ts` chat signal dispatch; manual two-browser run: post, delete, unread label on Who's here tab; stream killed (DevTools offline / stop DB listener) → 4 s polling resumes. |
| 6 | D93 recorded in `work/decisions.md`; `docs/spec-v1.md` PRE-06, PRE-08 *Polling*, the D76 cadence text and a change-log row amended. | Diff review of `work/decisions.md` (new D93 row, D76/D92 rows untouched: append-only) and `docs/spec-v1.md` (lines named under Files). |

## Ming verification after merge
- Through the Cloudflare tunnel on the standalone image: two browsers on the same room see check-in / chat within
  ~2 s; the stream is not buffered (first `ready` frame arrives at once, `: ping` every 25 s in DevTools); an idle
  stream survives > 100 s.
- The `simap` Postgres role's connection limit allows the pool (5) + 1 listener per process (+ migrator).
- Deploy: open streams may delay container stop up to the Docker grace period (10 s); clients reconnect and refetch
  (note for the SIM-004 image, no change here).

## Files to create / modify
Line ranges are current `main`. Commit letters follow the architect's order (see Approach).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/realtime/signal.ts` (new) | (a) `ROOM_EVENTS_CHANNEL = "simap_room_events"`, `RoomSignalKind = "presence" \| "chat"`, `buildRoomSignal(org, room, kind)` → JSON string with exactly those keys (throws on bad kind) | AC1 payload builder, pure + testable | No |
| `src/lib/realtime/signal.test.ts` (new) | (a) builder tests | R5 | No |
| `src/lib/validate/room-signal.ts` (new) | (a) `parseRoomSignal(text)` → `{org, room, kind}` or null (canonical uuids via `isCanonicalUuid`, kind enum, no extra keys, ≤ 512 chars) | Hub drops malformed payloads (validators live in `src/lib/validate/`, R1) | No |
| `src/lib/validate/room-signal.test.ts` (new) | (a) parser tests | R5 | No |
| `src/server/realtime/notify.ts` (new) | (a) `notifyRoom(c, scope, roomId, kind)`: `orgQuery(c, scope, "select pg_notify($2, $3) from (select $1::uuid as org_id) o where o.org_id = $1::uuid", [ROOM_EVENTS_CHANNEL, buildRoomSignal(scope.orgId, roomId, kind)])` (same idiom as the chat insert, `chat.ts:147-149`, so the `orgQuery` guard passes and `org` always comes from the verified scope, R6) | AC1 | No |
| `src/server/presence/presence.ts` | (a) `checkIn` (`:200-215`): notify `roomId` after `writeCheckIn` (not on `same`, not on refusals); `applyProviderCheckIn` (`:279-294`): notify `room[0].id` only on `applied`; `checkOut` (`:319-335`): add `r.id as room_id` to the codes query and notify inside `if (rows[0])`; `moveSeat` (`:375-395`): notify `active.room_id` only when `decision === "move"` | AC1 | No |
| `src/server/presence/end.ts` | (a) `endWhere` (`:30-47`): `update presence p … from seats s where p.org_id = $1 and s.org_id = p.org_id and s.id = p.seat_id and …` returning `s.room_id`; after the audits, `notifyRoom` once per distinct `room_id` | AC1 (D82 seat-loss paths in `seats.ts:331,522`, `manage.ts:426`, `rooms.ts:254` get it with no caller change; seats still exist at `rooms.ts:254-255`) | No |
| `src/server/chat/chat.ts` | (a) `postMessage` (after the insert, `:144-151`): notify `roomId` kind `chat`; `deleteMessage` (`:326-333`): notify only after the real update (not on the `row.deleted` early return `:323`); `markRead` unchanged | AC1 | No |
| `src/server/realtime/notify.db.test.ts` (new) | (a) DB integration tests (see Tests) | AC1, ticket test plan | No |
| `src/server/identity/verify.ts` | (b) `VerifiedIdentity` (`:33-42`) gains optional `exp?: number` (epoch s); set `exp: payload.exp as number` in both success returns (`:150`, `:161-171`). Purely additive; no change to what verifies | AC2 close at `exp` (A10) | **Yes** (`src/server/identity/**`) |
| `src/server/identity/verify.test.ts` | (b) one test: verified identity carries `exp` equal to the token's claim | R5 | **Yes** |
| `src/server/http/with-auth.ts` | (b) `AuthContext` (`:11-18`) gains optional `expiresAt?: number` (epoch ms); set from `v.identity.exp` in the frozen ctx (`:83-90`); nothing else changes (no new status, order unchanged) | AC2; the route must not decode the JWT again (dev swaps the header) | **Yes** (`src/server/http/**`) |
| `src/server/http/with-auth.test.ts` | (b) one test: `ctx.expiresAt === exp * 1000`; absent when the identity has no `exp` | R5 | **Yes** |
| `src/lib/sse/encode.ts` (new) | (c) pure frame encoders: `encodeRetry(ms)`, `encodeEvent(name, data)` (one `data:` line per line of JSON, rejects `\n`/`\r` in name), `encodeComment(text)` | AC2 framing | No |
| `src/lib/sse/encode.test.ts` (new) | (c) | R5 | No |
| `src/lib/presence/work-date.ts` | (c) add `msUntilNextWorkDate(now: Date): number` (ms to the next UTC+7 midnight, D79) | A1 boundary signal | No |
| `src/lib/presence/work-date.test.ts` | (c) add cases | R5 | No |
| `src/server/realtime/hub.ts` (new) | (c) `createHub({setTimer, clearTimer, now, mergeMs = 250, cap = 500})`: `Map<"org:room", Set<Subscriber>>`; `subscribe(org, room, sub)` → idempotent `unsubscribe` or `null` at the cap; `deliver(payloadText)` (parse via `parseRoomSignal`, drop bad ones, merge per subscriber + kind over 250 ms); `closeAll()`; `size()`; one midnight timer (A1) armed while `size() > 0` that sends `presence` to every subscriber and re-arms | AC2, AC3, A1, A8 | No |
| `src/server/realtime/hub.test.ts` (new) | (c) | AC3 | No |
| `src/server/realtime/listener.ts` (new) | (c) `createListener({connect, hub, setTimer, clearTimer, random, log})`: one client, `LISTEN simap_room_events`, `notification` → `hub.deliver`; on `error`/`end` → `hub.closeAll()`, reconnect 1 s doubling to 30 s with jitter, `LISTEN` again; `select 1` every 60 s with a 5 s timeout, failure → destroy + reconnect; `ensureUp(timeoutMs)` → boolean; logs `{event}` only, never payloads | AC3, A9, A11 | No |
| `src/server/realtime/listener.test.ts` (new) | (c) injected fake client factory | AC3 | No |
| `src/server/realtime/stream.ts` (new) | (c) `openRoomStream({hub, scope, roomId, expiresAt, now, setTimer, clearTimer, signal})` → `ReadableStream<Uint8Array>`: first `retry: 5000` + `event: ready`; `: ping` every 25 s; close timer at `min(expiresAt, open + 60 min) - now` (≥ 0); one idempotent `cleanup()` from `req.signal` abort, `cancel()`, a failed enqueue, the exp timer and `hub.closeAll()` | AC2, AC3 | No |
| `src/server/realtime/stream.test.ts` (new) | (c) | AC2, AC3 | No |
| `src/server/realtime/room.ts` (new) | (c) `roomInOrg(db, scope, roomId)`: `select 1 from rooms where org_id = $1 and id = $2` via `orgQuery` | R6 check before subscribing (no shared helper exists today) | No |
| `src/server/realtime/index.ts` (new) | (c) `getRealtime()`: `globalThis.__simapRealtime` singleton (like `__simapPool`, `pool.ts:8-38`) building hub + listener from `process.env.DATABASE_URL` (`pg.Client`, `application_name: "simap-realtime"`, `keepAlive: true`, `connectionTimeoutMillis: 3000`); null when unset. Lazy: nothing connects at import (routes-guarded imports every route) | AC3 | No (name avoids `**/config.*`) |
| `src/app/api/rooms/[id]/events/route.ts` (new) | (c) `GET = withAuth<{id}>(…, {tier: "user"})`, `dynamic = "force-dynamic"`, `runtime = "nodejs"`; order: uuid → 404; `getPool()` null → 503; `roomInOrg` false → 404; `getRealtime()` null or `ensureUp(3000)` false → 503; subscribe (null at cap → 503); return 200 stream with headers `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` (no `Connection`, no `Vary`). Never 401/403; the word "authorization" never appears in the file | AC2 | No |
| `src/app/api/rooms/[id]/events/route.test.ts` (new) | (c) mocks as in `presence/route.test.ts:1-37` | AC2 | No |
| `src/lib/sse/parse.ts` (new) | (d) `createSseParser(onEvent)`: `push(chunk)`; chunk splits, `\r\n`/`\r`/`\n`, comments, `event:`/`data:` (multi-line), dispatch on blank line; `onBytes` hook for the watchdog | Client stream reading | No |
| `src/lib/sse/parse.test.ts` (new) | (d) | R5 | No |
| `src/lib/realtime/client.ts` (new) | (d) pure connection state machine `createRoomEventsClient({open, isVisible, now, setTimer, clearTimer, random, onLive, onSignal, onReady})` (A4–A6): states idle / connecting / live / backoff / hidden / stopped | AC4, AC5 | No |
| `src/lib/realtime/client.test.ts` (new) | (d) | AC4, AC5 | No |
| `src/lib/presence/poll.ts` | (d) `SAFETY_NET_MS = 180_000`; `livePollDelay(live, visible, failures)`; `createPoller` gains `reschedule()` (generalises `visibilityChanged` `:72-83`: wait the remainder of the new delay, run now if due) and a trailing re-run (a `refreshNow` during a load sets `dirty`; when the load ends it runs once more, `:48-67`) | AC4/5 cadence switch; a signal during a load must not be lost | No |
| `src/lib/presence/poll.test.ts` | (d) new cases | R5 | No |
| `src/lib/chat/poll.ts` | (d) `chatPollDelay({visible, chatOpen, failures, live})`: `live` → `SAFETY_NET_MS` (both tabs), else today's values (`:7-19`) | AC5 | No |
| `src/lib/chat/poll.test.ts` | (d) new cases | R5 | No |
| `src/ui/checkin/useRoomEvents.ts` (new) | (d) hook: owns the client for `roomId`; `open` = `apiFetch(\`/api/rooms/${id}/events\`, {signal, headers: {Accept: "text/event-stream"}})`, reads `res.body.pipeThrough(new TextDecoderStream())` into the parser; non-200 → down; `ApiAccessError` → stopped (the existing session path handles sign-out); `visibilitychange` listener; returns `{live}` and calls `onPresence` / `onChat` / `onReady` | Items 2–3 | No |
| `src/ui/checkin/usePresencePoll.ts` | (d) extra `live: boolean` arg (ref); `delay: livePollDelay`; `reschedule()` when `live` flips (`:12-46`) | AC4 | No |
| `src/ui/checkin/useChatPoll.ts` | (d) extra `live` arg (ref, like `open` `:17-24`); pass to `chatPollDelay`; `reschedule()` on flip | AC5 | No |
| `src/ui/checkin/useChatPanel.ts` | (d) accept `live` and pass it to `useChatPoll` (`:23-28`, `:59`) | AC5 | No |
| `src/ui/checkin/CheckinPage.tsx` | (d) `const events = useRoomEvents(apiFetch, roomId, {onPresence: poll.refreshNow, onChat: chatPanel.refreshNow, onReady: both})` near `:107-118`; pass `events.live` to `usePresencePoll` and `useChatPanel` | Items 2–3 wiring | No |
| `work/decisions.md` | (e) append D93 (text under Approach step e) | AC6 | No |
| `docs/spec-v1.md` | (e) PRE intro `:710-713` (add "D93 adds realtime signals"), PRE-06 `:812-814`, PRE-08 *Polling* `:889-892`, consequential wording `:868` ("by their next poll" → "by their next refresh") and `:895` ("by poll" → "by poll or stream signal", A13), §12 change-log row at `:1156` (top) | AC6 | No |

No other file is touched. `.env.example`, `next.config.ts`, `src/proxy.ts`, `apiFetch` (`src/lib/api/fetch.ts`) and
`dev-fetch.ts` stay unchanged (consult: both already return the raw streaming `Response`).

## Data model / migration
None. `pg_notify` needs no schema; the channel is per database (A7). No migration, so R2 does not apply.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/events` | Bearer (via `apiFetch`); optional `Accept: text/event-stream`; no body; `Last-Event-ID` ignored | 200 `text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`. Frames: `retry: 5000\n` + `event: ready\ndata: {}\n\n` at open; `event: signal\ndata: {"kind":"presence"}\n\n` or `{"kind":"chat"}`; `: ping\n\n` every 25 s; no `id:`. Stream closes at `min(token exp, open + 60 min)` or when the listener is lost | 200; 401 / 403 `unauthenticated` / `forbidden` / `member_deactivated` / `org_required` only from `withAuth` before the handler (R7); 404 `not_found` (bad uuid, room missing or in another org, same body); 503 `unavailable` (no DB, listener not up within 3 s, cap reached) | tier `user` (every member, like `GET /api/rooms/[id]/presence`) |

Internal: NOTIFY channel `simap_room_events`, payload `{"org":"<uuid>","room":"<uuid>","kind":"presence"|"chat"}`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/realtime/signal.test.ts` › builds `{org, room, kind}` only; rejects unknown kind | AC1 |
| `src/lib/validate/room-signal.test.ts` › accepts valid; rejects non-canonical uuid, unknown kind, extra keys, non-JSON, oversized | AC2 isolation |
| `src/server/realtime/notify.db.test.ts` › one NOTIFY each for `checkIn` (insert and D81 reopen), `checkOut`, `moveSeat`, `applyProviderCheckIn` applied, `releaseSeat` (seat_released), `setOccupant` reassign (seats.ts:331 path), `deactivateMember`, `deleteRoom` force with two members present (exactly one per room), `postMessage`, `deleteMessage` | AC1 |
| `notify.db.test.ts` › nothing for: `checkIn` same room (`same`), `checkIn` refusal (409/422), `checkOut` with nothing open, `moveSeat` to the same seat / refused, provider skip outcomes, `postMessage` 422 `not_checked_in_here` and 429, `deleteMessage` already deleted / `not_allowed`, `markRead` | AC1 rollback / no-op |
| `notify.db.test.ts` › payload `org` is the scope's org; listener `pg.Client` on `testPool` filters by the `newOrg()` org so parallel files do not interfere; waits ≤ 1 s for a signal, 300 ms to prove absence | AC1, R6 |
| `src/server/identity/verify.test.ts` › identity carries `exp` | AC2 (b) |
| `src/server/http/with-auth.test.ts` › `ctx.expiresAt` = `exp * 1000`; absent without `exp` | AC2 (b) |
| `src/lib/sse/encode.test.ts` › event / comment / retry frames; multi-line data split; rejects newline in event name | AC2 |
| `src/lib/presence/work-date.test.ts` › `msUntilNextWorkDate` at 16:59:59Z, 17:00:00Z, mid-day UTC+7, invalid Date throws | A1, Domain focus (UTC vs UTC+7) |
| `src/server/realtime/hub.test.ts` › subscribe/unsubscribe, `size()` back to 0, unsubscribe idempotent, empty sets deleted | AC3 |
| `hub.test.ts` › other org / other room / malformed payload never delivered | AC2, R6 |
| `hub.test.ts` › burst of 10 signals in 250 ms → one per kind per subscriber | merge |
| `hub.test.ts` › 501st subscribe → null; midnight boundary signal sends `presence` to all and re-arms; no timer when empty; `closeAll` closes every subscriber | A1, A8, A11 |
| `src/server/realtime/listener.test.ts` › one client; `LISTEN` issued; `error`/`end` → `closeAll` + reconnect after 1 s, 2 s, … ≤ 30 s (+ jitter) + `LISTEN` again; ping timeout → reconnect; `ensureUp` false while down; logs never contain the payload | AC3, A9, A11 |
| `src/server/realtime/stream.test.ts` › first bytes `retry` + `ready`; `: ping` every 25 s; signal frame; closes at exp; closes at 60 min when exp is later or missing; exp already past → closes right after `ready`; cleanup exactly once from abort, cancel, failed enqueue, exp and `closeAll`; hub `size()` 0 and no timers left | AC2, AC3 |
| `src/app/api/rooms/[id]/events/route.test.ts` › 404 non-uuid; 503 no pool; 404 room not in org (same body as missing); 503 no realtime / listener down / cap; 200 with exact headers and `ready` frame; subscribes with `ctx.scope.orgId` (not the client's input); handler never returns 401/403 | AC2, R6, R7 |
| `src/lib/sse/parse.test.ts` › chunk split mid-line and mid-CRLF; `\r`, `\n`, `\r\n`; comments ignored; multi-line data; no dispatch without blank line; unknown fields ignored | client |
| `src/lib/realtime/client.test.ts` › live only after `ready`; `onReady` refetch on every ready; signals dispatched by kind; non-200 / throw → backoff 1 s doubling to 30 s with jitter, reset after ≥ 60 s live; clean close after ≥ 10 s live → reconnect at once, < 10 s → backoff; 60 s silence → abort + reconnect; hidden → abort and not live, visible → reconnect; `ApiAccessError` → stopped; `dispose` aborts and clears timers | AC4, AC5, A4, A6 |
| `src/lib/presence/poll.test.ts` › `livePollDelay` (live 180 s; not live 45 s / 60 s; hidden null); `reschedule` waits the remainder, runs at once when overdue, no-op while hidden or in flight; `refreshNow` during a load runs exactly one more load after it | AC4 |
| `src/lib/chat/poll.test.ts` › `chatPollDelay` with `live` (180 s for both tabs) and without (unchanged 4 s / 5 s / 45 s / 60 s / null) | AC5 |

## Approach
Five commits, each green on Checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`,
`pnpm build`; `pnpm test:db` for (a)), in the architect's order so the High review can focus on (b) and (c):

a. **NOTIFY helper and call sites + DB tests.** `signal.ts`, `room-signal.ts`, `notify.ts`; call sites in
   `presence.ts`, `end.ts`, `chat.ts` only where a row really changed (A12; also prevents a loop signal → refetch →
   provider sync → NOTIFY, since a skip writes nothing). All through `orgQuery` with `org` bound from `scope` (R6).
b. **`exp` in `AuthContext` (High).** Additive optional fields in `verify.ts` and `with-auth.ts`, two tests. No change
   to verification, order of checks or status codes (R7 unchanged).
c. **Listener, hub, stream, route.** Each module takes its dependencies (client factory, timers, clock) as arguments;
   `index.ts` is the only place that reads `DATABASE_URL` (R3: no new env) and holds the `globalThis` singleton.
   The route does every check before subscribing and returns only 404/503 itself (R7); once the `Response` is
   returned the wrapper's try/catch no longer covers the stream, so `stream.ts` catches its own errors and always runs
   `cleanup()`. Server files start with `import "server-only"`; the route imports server + lib only (R1).
d. **Client.** Pure parser, state machine and poller changes in `src/lib/**` with injected timers; thin hooks in
   `src/ui/checkin/**` (ui → lib only, R1). On every `ready` the page refetches presence and chat once (covers signals
   missed while down, so no `Last-Event-ID`). `live` flipping calls `reschedule()` on both pollers: up → 3 min;
   down → the remainder of 45 s / 4 s (an overdue poll runs at once). No UI copy change.
e. **Docs.** Append D93 to `work/decisions.md`:
   > D93 | 2026-12-01 | Realtime room signals on the check-in view over Server-Sent Events (SIM-084); amends spec PRE-06
   > and PRE-08 *Polling* ("no websockets or SSE"), D76 (presence cadence) and D92 (4) (chat cadence). (1) Presence
   > writes (self check-in, check-out, move, applied provider check-in, D82 system check-outs) and chat post/delete call
   > `pg_notify('simap_room_events', {org, room, kind})` inside their transaction, so it is delivered on commit only
   > and dropped on rollback; no member or message data; no-op writes send nothing. End of day is not a write: the
   > server sends one `presence` signal to every open stream at UTC+7 midnight (D79). (2) One dedicated LISTEN
   > connection per server process from `DATABASE_URL` (outside the pool, no new env), reconnecting with backoff; when
   > it is lost every stream closes. (3) `GET /api/rooms/[id]/events`, user tier: 404 outside the token's org, 503 when
   > the DB/listener is unavailable or above 500 streams per process; `text/event-stream`, `Cache-Control: no-cache,
   > no-transform`; `ready` on open, `signal` with `{kind}`, ping every 25 s; no event ids (clients refetch on every
   > ready); closes at token exp, at most 60 min. A deactivated or demoted member keeps an open stream until then
   > (signals carry no data; every refetch is re-checked). (4) Client: fetch streaming with the bearer; while live,
   > presence and chat poll every 3 min as a safety net; when down, D76 / D92 cadence returns and the stream reconnects
   > with backoff (1–30 s); the stream is closed while the browser tab is hidden. Provider check-ins stay pull-on-read
   > and show at the next presence refetch in the org (≤ 3 min). Seat assignment, layout and room edits send no
   > signal. No WebSockets, custom server, Redis or hosted service (D1/D2). | Ming 2026-12-01 (SIM-084; plan defaults
   > A1–A15 approved at the gate)
   Spec: PRE-06 bullet → "appear within about a second via a room signal stream (SSE, D93) with their walk-in or
   walk-out; while the stream is up a 3-min safety-net poll runs, while it is down polling every 30–60 s (D76) resumes;
   amends D24 for the presence view only (D76, D93); the stream closes and polling pauses while the tab is hidden".
   PRE-08 *Polling* heading → "*Updates* (signal stream, D93; polling fallback)" with the same pattern for chat (3–5 s
   / 30–60 s fallback unchanged). PRE intro line 713 adds "D93 (2026-12-01) adds realtime room signals over SSE".
   Change-log row at the top of §12 naming D93 and the amended sections.

Rules: R1 (layers, `check:layers`), R3 (no new env; listener logs carry no payload or ids), R4 (file list above),
R5 (tests per module), R6 (org from `scope` on NOTIFY, room check via `orgQuery`, hub keyed by `org:room`), R7 (route
returns only 404/503; mid-stream problems close the stream, never a status). R2 not applicable (no schema change).

## Specialist input used
- Architect Finding 1 / R4 (end of day is not a write) → adopted as A1, AC1 reworded.
- Architect Finding 2 + R1 (`pg_notify` inside the transaction, notify only on a real change, `endWhere` returns
  `room_id`) → adopted; API engineer §6 agrees (parameterised `pg_notify`, same client).
- Architect Finding 3 (provider pull on read) → A2; hub-driven pull rejected (R8: keep narrow; changes G3).
- Architect Finding 4 / R4 + API engineer "Wrapper and exp" (`exp` via `verify.ts` + `AuthContext`, optional) →
  adopted, commit (b), A10.
- Architect Finding 5 + API engineer "apiFetch" (no `apiFetch` change, re-send on 401/403 is safe for this GET) →
  adopted; `fetch.ts` and `dev-fetch.ts` untouched.
- Architect Finding 6 + API engineer §2 (`no-transform` also stops Next compression; `X-Accel-Buffering: no`; no
  `Connection`, no `Vary`) → adopted.
- Architect Finding 7 / R6 (`reschedule`, trailing re-run, `SAFETY_NET_MS`) → adopted.
- Architect R2 (listener singleton, backoff, 60 s ping, close all streams on loss, hub merge 250 ms, cap 500,
  `size()`) → adopted; A8, A11.
- Architect R2 `src/lib/sse/encode.ts` vs API engineer `src/server/realtime/sse.ts` → lib location adopted (pure code
  belongs in lib, reusable by tests).
- Architect R5 (parser, client state machine, backoff, watchdog, hidden close, live after `ready`, refetch on
  every `ready`) → adopted; A4, A5.
- API engineer §1 (pre-stream order, 404 same body for missing and cross-org, subscribe last) → adopted.
- API engineer §3 (`retry` + `: ok` comment + optional `ready`; one `signal` event with `{kind}`) → `ready` event
  instead of the comment (it also flushes headers and marks "live"), A5.
- API engineer §4 (close margin, `expired` frame) → no margin, no frame, 60-min cap added, A6.
- API engineer §5 (no `Last-Event-ID`; client debounce) → no ids adopted; client debounce replaced by the server
  merge + the poller's trailing re-run (one refetch per burst without another timer).
- API engineer §6 synthetic signals on listener reconnect → rejected in favour of closing streams (A11): clients see
  "down", poll at D76 and refetch on the next `ready`.
- API engineer open Q4 (one stream per member) → no per-member cap, A8. Q5 → 503, A9. Q6 → A7.
- Architect Risks (SIGTERM, role connection limit, stale permissions) → Ming verification / D93 text.
- Architect R8 (1.2–1.8k lines, tight but one cycle) → accepted; no split per Ming.

## Assumptions
Numbered defaults for Ming's one-line approval. **[AC]** = changes or adds to the ticket's acceptance criteria.

- **A1 [AC — AC1 reworded]** End of day: the server hub sends one synthetic `presence` signal to every open stream at
  the next UTC+7 midnight (one in-process timer while any stream is open, no job, no DB write). AC1 then reads "each
  presence write …; end of day by a boundary signal" (see table). Alternative (client timer) rejected: logic in one
  place.
- **A2 [AC — AC4 clarified]** Provider check-ins in a quiet room show at the next presence refetch in the org (any
  signal- or `ready`-driven refetch triggers the pull, whose `applied` write then signals the room), at the latest the
  3-min safety net. No hub-driven provider pull (pull-on-read, G3, unchanged). AC4's "within 2 s" covers app-made
  presence writes and D82 system check-outs.
- **A3** Safety-net poll while live: **180 s** for presence and for chat (both tabs), inside the ticket's 2–5 min.
- **A4** The stream closes while the browser tab is hidden (matching the polling pause) and reopens on visible, with
  one refetch on `ready`.
- **A5** Event shape: `retry: 5000` + `event: ready` at open; `event: signal` with `data: {"kind":"presence"|"chat"}`;
  heartbeat comment `: ping` every 25 s; no `id:` and `Last-Event-ID` is ignored. The client is "live" only after
  `ready`.
- **A6 [AC — adds to AC2]** Close margin before `exp`: none (close at `exp`; the browser token store already re-mints
  60 s before `exp`, `tokenStore.ts:60`), no `expired` frame; streams also close at the latest 60 min after open
  (bounds a deactivated member's stream and covers a missing `exp`). The client reconnects at once after a clean
  close if the stream was live ≥ 10 s, otherwise with backoff (prevents a tight loop inside the verifier's 30 s clock
  tolerance).
- **A7** NOTIFY channel name `simap_room_events`. Postgres channels are per database, so the shared mmlabs server has
  no cross-talk with other apps; the throwaway test database is separate too.
- **A8 [AC — adds 503 to AC2]** Cap 500 open streams per process (code constant, no env, so `.env.example` is
  untouched); above it the route answers 503 `unavailable`. No per-member or per-room cap (one stream per tab).
- **A9 [AC — adds 503 to AC2]** No `DATABASE_URL`, or the listener not connected within 3 s → 503 `unavailable`
  before any stream; the client treats it as "down" (D76 / D92 cadence + backoff).
- **A10** The plan touches a second High path, `src/server/identity/verify.ts` (additive `exp` only), next to
  `src/server/http/with-auth.ts`. Both are covered by this plan-approval gate.
- **A11** When the listener connection is lost, every open stream is closed (clients fall back to polling and
  refetch on the next `ready`); the route answers 503 until it is back. No synthetic "catch-up" signals.
- **A12 [AC — AC1 wording]** "Sends one NOTIFY after its transaction commits" is met by `pg_notify` inside the
  transaction (delivered only on commit, discarded on rollback). Identical payloads in one transaction collapse, so a
  room delete with several members present sends one signal.
- **A13** Consequential spec wording: PRE-08 speech bubbles "arrives **by poll**" (`spec:895`) → "by poll or stream
  signal", and "by their next poll" (`spec:868`) → "by their next refresh". Behaviour unchanged (SIM-083 bubbles read
  `arrival` from the same `refresh()`, `useRoomChat.ts:135`).
- **A14** Signals only for presence and chat (ticket scope). Seat assignment, layout and room edits do not signal and
  appear at the safety-net cadence; stated in D93.
- **A15** The listener stays connected once started (one connection per process, not closed when the last stream
  ends); no SIGTERM hook (open streams may hold a deploy up to Docker's grace period; clients reconnect).
- Non-default notes: no other ticket is open (board: only SIM-084 is not `MERGED`), so no hotspot or rebase is
  expected. Size ≈ 1.4–1.8k changed lines incl. tests across ~40 files; accepted by Ming as one PR. Stale-permission
  window on an open stream (deactivated / demoted member) is bounded by A6 and leaks only activity timing (no data).

## Blocking questions
None. (Ming approves A1–A15 at the plan-approval gate; A1, A2, A6, A8, A9 and A12 change the acceptance criteria as
shown in the table.)

## Split proposal
None (Ming: one ticket, one PR).
