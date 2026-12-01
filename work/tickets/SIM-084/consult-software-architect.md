# SIM-084 consult — software-architect

## Consult: SIM-084 realtime (architecture), read-only

### Findings
1. **End-of-day check-out never writes to the database.** "Active" is computed at read time (`src/server/presence/sql.ts:10`, `activeWhere`: `work_date = today and checked_out_at is null ...`). `src/server/presence/end.ts:17` says so too ("Rows of earlier work dates already count as ended on read"). With no write, there is nothing to `NOTIFY` from. Scope item 1 and AC 1 assume there is one, so that wording needs changing (see R4).
2. **Seat-loss check-outs run inside other modules' transactions.** `endPresenceFor{Seat,Member,Room}` is called from `src/server/seats/seats.ts:331,522`, `src/server/members/manage.ts:426` and `src/server/rooms/rooms.ts:254`, inside each caller's `withTx`. An "after commit" emit in app code would mean passing affected room ids back out through 3 modules. `endWhere` returns `seat_id` only, not `room_id`.
3. **The provider pull runs when someone reads presence.** `GET /api/rooms/[id]/presence` calls `syncProviderCheckIns` first, throttled to 30 s per org per process (`src/server/presence/provider/pull.ts`). Once polling drops to 2–5 min, a provider check-in in a quiet room only shows at the next safety-net poll, or when another signal makes someone refetch.
4. **`withAuth` can already pass a streaming `Response` through.** It returns whatever the handler returns (`with-auth.ts:111-112`). But `AuthContext` has no expiry: `VerifiedIdentity` exposes only `lifetimeS` (`src/server/identity/verify.ts:170`), not `exp`. Closing the stream at `exp` therefore needs edits in two High paths: `src/server/identity/verify.ts` and `src/server/http/with-auth.ts`. The ticket names only `http/**`. Also, once the handler has returned, the wrapper's try/catch no longer covers anything the stream does, so the stream code must handle its own errors and cleanup.
5. **`apiFetch` needs no change** (`src/lib/api/fetch.ts`). It returns the raw `Response`, so `res.body` can be read as a stream. `init.signal` passes through for abort. On a 401/403 it re-mints the token and re-sends once, which is harmless for a GET with no side effects.
6. **Nothing else in front of the route should buffer.** `src/proxy.ts` does not run on `/api/`, and the dev launcher does not proxy HTTP. Next's built-in compression (the `compression` package) skips responses whose `Cache-Control` includes `no-transform`, so the required header also stops Next itself from buffering, not just Cloudflare.
7. **Gaps in `createPoller` (`src/lib/presence/poll.ts`):**
   - It has no way to reschedule when the cadence changes. The delay is only re-read after a load or a visibility change, so a pending 3-min timer would survive the stream dropping.
   - `refreshNow` joins a load already in flight. A signal that arrives during a load would be lost, because that load may have read the data before the change committed.

### Recommendations
- **R1 Emit NOTIFY inside the transaction (`pg_notify`), not from app code after commit (AC 1).** Postgres only delivers it at COMMIT and drops it on ROLLBACK, so it is atomic with the write and the "rolled back → no notify" DB test follows directly. Identical payloads in one transaction are merged, which collapses the many rows of a room delete. It also avoids the plumbing problem in Finding 2.
  - Add one helper, `src/server/realtime/notify.ts`: `notifyRoom(c, scope, roomId, kind)` → `select pg_notify('simap_room', json_build_object('org',$1,'room',$2,'kind',$3)::text)` through `orgQuery`.
  - Call it only when a row actually changed: `checkIn` (not when the decision is `same`), `checkOut` (only when the update returned a row), `moveSeat` (only on `move`), `applyProviderCheckIn` (only when the outcome is `applied`), `endWhere` (once per distinct `room_id`; change it to `update … from seats … returning s.room_id`), `postMessage`, `deleteMessage` (only on a real delete). `markRead` sends nothing.
  - Notifying only on a real change also keeps refetches from looping: signal → refetch → provider sync → NOTIFY.
  - Record in D93 that "after commit" means delivered on commit.
- **R2 Layout of `src/server/realtime/*`.** Every piece takes its dependencies as arguments so it can be unit-tested.
  - `listener.ts`: one dedicated `pg.Client` built from `DATABASE_URL` (no new env), `application_name: "simap-realtime"`, `keepAlive: true`. Stored as a `globalThis.__simapRealtime` singleton, like `__simapPool`, so dev hot reload does not leak connections. Starts on the first subscriber.
    - On `error`/`end`: reconnect with backoff (1 s doubling to a 30 s cap, with jitter), then issue `LISTEN` again.
    - Run a `select 1` every ~60 s with a timeout to catch a half-open connection.
    - When the connection is lost, close every subscriber stream. A dead listener must never look "live" to clients, or they would sit at the 2–5 min cadence and miss updates.
  - `hub.ts`: `Map<"org:room", Set<Subscriber>>`. `subscribe` returns an idempotent `unsubscribe`, and empty sets are deleted.
    - Validate payloads with a pure `src/lib/validate/realtime.ts` (uuid org, uuid room, kind enum) and drop malformed ones.
    - Merge repeated signals per subscriber and kind over ~250 ms (a provider batch or room delete can produce bursts).
    - Cap subscribers per process (e.g. 500) and refuse with 503 above it.
    - Expose `size()` for the leak tests.
  - `stream.ts`: builds the `ReadableStream`.
    - Send `retry:` plus `event: ready` straight away, so headers and the first bytes go out and Cloudflare does not time out waiting for a first byte.
    - Heartbeat `: ping` every 25 s.
    - Close timer at `exp`.
    - One idempotent `cleanup()`, called from `req.signal` abort, from `cancel()` on the stream, from a failed write, and from the `exp` timer. Rely on both the abort signal and `cancel()`: do not trust `req.signal` alone on Next 16 standalone.
  - Frame encoding as a pure function in `src/lib/sse/encode.ts`.
- **R3 Route `src/app/api/rooms/[id]/events/route.ts`.**
  - Wrap with `withAuth({tier:"user"})`, set `dynamic = "force-dynamic"`, Node runtime.
  - Check the uuid, then check the room through `orgQuery`; outside the token's org → 404 (R6).
  - Pool or listener unavailable → 503. Never return 401/403 from the route itself (R7).
  - Headers: `Content-Type: text/event-stream`, `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`.
  - Subscribe only with `ctx.scope.orgId` and the checked room.
- **R4 Exposing `exp` (High).** Add `exp` to `VerifiedIdentity` and `expiresAt` to `AuthContext`, purely additive, and add one test in `with-auth.test.ts`. Do not decode the JWT a second time in the route: in dev the header is swapped for the dev token.
  - List `src/server/identity/verify.ts` in the plan as a High path next to `http/**`.
  - Reword scope item 1 and AC 1: end-of-day is not a write. Instead the hub runs one timer at the next UTC+7 midnight (D79) and sends a `presence` signal to every subscriber. The alternative is a client timer through `workDateUtc7`. The hub version keeps the logic in one place.
- **R5 Client.**
  - Pure SSE parser in `src/lib/sse/parse.ts`: handles chunk splits, `\r\n`/`\r`/`\n`, comments, `event:`/`data:`, dispatch on a blank line.
  - Pure connection state machine in `src/lib/realtime/client.ts` with injected timers and clock, in the style of `createPoller`:
    - backoff 1 s doubling to a 30–60 s cap with jitter, reset after the stream has been up for ≥60 s;
    - reconnect at once after a clean close at `exp` (`apiFetch` picks up the fresh token);
    - a silence watchdog (no bytes for ~60 s → abort and reconnect);
    - close while the tab is hidden, reopen when it is visible again;
    - "live" only after `event: ready`.
  - `src/ui/checkin/useRoomEvents.ts`: hook that opens the stream with `apiFetch(url, {signal})` and reads `res.body.pipeThrough(new TextDecoderStream())`.
  - Refetch once on every `ready`. This covers signals missed while disconnected, so `Last-Event-ID` is not needed.
- **R6 Poller changes in `src/lib/presence/poll.ts` (AC 4 and 5).**
  - Add `reschedule()`: generalise the visible branch of `visibilityChanged` to "wait the remainder of the new delay".
  - Add a trailing re-run: a `refreshNow` that arrives during a load sets a dirty flag, and the poller loads once more when that load finishes.
  - Add `SAFETY_NET_MS = 180_000`. The `delay` functions read a `live` ref: presence uses the safety net when live, otherwise D76. Chat uses the safety net when live, otherwise `chatPollDelay` (4 s when the Chat tab is open).
  - `usePresencePoll` and `useChatPoll` call `reschedule()` when `live` flips, and `refreshNow` on a signal of their kind. A chat signal refreshes both `after=` and the unread count.
- **R7 Tests (AC 1 and 3).**
  - Unit (Vitest, fake timers):
    - hub: subscribe/unsubscribe, size returns to 0, merging, cap, bad payload dropped;
    - listener: injected client factory; reconnect, LISTEN issued again, streams closed when the connection is lost;
    - stream: heartbeat, close at `exp`, cleanup runs once whether triggered by abort or cancel;
    - encoder, parser (split chunks), client backoff/watchdog, poller `reschedule` and trailing re-run.
  - DB (`pnpm test:db`): a test `pg.Client` LISTENs and filters by the random org from `newOrg()`, so parallel test files do not see each other's signals. Cover check-in, check-out, move, provider `applied`, each `end*` path, chat post and delete: exactly one notify each. Also check no notify on an Abort/refusal or on no-op paths (`same`, check-out with nothing open, provider skip).
- **R8 Feasibility.** One implement/review cycle is doable, but tight: about 15–20 files, 1.2–1.8k lines including tests.
  - Keep the plan narrow: no provider pull driven by the hub, no per-member caps, no shutdown hooks.
  - Order the commits so each one is green: (a) notify helper and call sites plus DB tests, (b) `exp` in `AuthContext` (High), (c) realtime listener, hub, stream and route, (d) client parser, state machine, poller and hooks, (e) spec, D93 and changelog.
  - The High review then only needs to look closely at (b) and (c).

### Risks
- **A silently dead listener** would degrade every client to the 2–5 min cadence. Mitigated by the ping in R2 and by closing all streams when the connection is lost.
- **`req.signal` may not fire on client disconnect** in Next 16 standalone. Mitigated by also cleaning up on `cancel()` and on a failed write. Check manually: close a tab and confirm the subscriber count drops.
- **Deploys:** open streams can hold up SIGTERM until Docker kills the container (default 10 s). Clients reconnect, so this is acceptable, but note it for the SIM-004 image.
- **Stale permissions on an open stream:** a member deactivated or demoted mid-stream keeps receiving signals until `exp`. Signals carry no data and the refetch is checked again, so the only leak is activity timing.
- **Load:** one Postgres connection per process on top of the pool's 5 (check the `simap` role's connection limit). Every signal triggers N clients × 1–2 GETs, kept down by merging and by the trailing re-run joining loads.
- **Other changes** (seat assignment, layout) do not send signals and still appear at the safety-net cadence. This is out of scope, but state it in D93.

### Open questions for Ming
1. End-of-day: may the server send a synthetic signal at UTC+7 midnight (one in-process timer, no job)? Then AC 1 is reworded to "each presence write; end of day by a boundary signal".
2. Provider check-ins in a quiet room: accept up to the safety-net delay (2–5 min), or should the hub run the pull for orgs with open streams? That changes G3 ("pull on read").
3. Safety-net value: 3 min is suggested. Close the stream while the tab is hidden (suggested yes, matching the polling pause)?
4. The plan touches High path `src/server/identity/verify.ts` in addition to `src/server/http/with-auth.ts`. Is that OK under the plan-approval gate?

Relevant files: /home/user/simap/src/server/http/with-auth.ts, /home/user/simap/src/server/identity/verify.ts, /home/user/simap/src/server/presence/presence.ts, /home/user/simap/src/server/presence/end.ts, /home/user/simap/src/server/presence/sql.ts, /home/user/simap/src/server/presence/provider/pull.ts, /home/user/simap/src/server/chat/chat.ts, /home/user/simap/src/server/db/pool.ts, /home/user/simap/src/server/db/tx.ts, /home/user/simap/src/lib/presence/poll.ts, /home/user/simap/src/lib/chat/poll.ts, /home/user/simap/src/ui/checkin/usePresencePoll.ts, /home/user/simap/src/ui/checkin/useChatPoll.ts, /home/user/simap/src/lib/api/fetch.ts, /home/user/simap/src/app/api/rooms/[id]/presence/route.ts, /home/user/simap/src/proxy.ts, /home/user/simap/next.config.ts, /home/user/simap/.github/risk-tiers.yml
