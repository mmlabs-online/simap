# SIM-084 consult — api-platform-engineer

## Findings

Checked against the code: `src/server/http/with-auth.ts`, `src/lib/api/fetch.ts`, `src/app/api/routes-guarded.test.ts`, `src/app/api/rooms/[id]/chat/route.ts` and `src/server/identity/verify.ts`.

- **Wrapper and exp.** `withAuth` runs verify, org, tier and `memberGate`, then calls the handler. Every auth or 503 error is returned before the handler runs. `AuthContext` has no `exp`. `verify.ts` computes only `lifetimeS = exp - iat` (line 170) and does not expose `exp`. "Close at token exp" therefore needs a small additive change: add `exp` (epoch seconds) to the verified identity and to `AuthContext`. This is in `src/server/http/**`, so it is a High path.
- **Handler errors.** The wrapper's catch (lines 111-117) only covers a throw before the `Response` is returned. After that, the stream body is outside the wrapper. Errors inside the stream cannot become 401/403 and must be handled inside the stream.
- **routes-guarded test.** Each `route.ts` must export only `withAuth`-marked methods, and its source must not match `/authorization/i`. The events route must not set or read any header named Authorization. It also must not use that word in comments. `Vary: Authorization` is not needed (see below).
- **apiFetch.** It does `cache: "no-store"` and `redirect: "error"`. On 401/403 it re-mints once and re-sends, except for a stream request body (`isStream(init.body)`, which concerns the request body, not a streaming response). A GET with an SSE response has no body. The re-send happens before any stream bytes exist, so the first attempt is a plain error response and the retry is safe and idempotent. A 401/403 therefore cannot arrive late on this route. A token that expires mid-stream is a closed stream, not a status code. `apiFetch` returns the `Response` as soon as headers arrive, so the client can read `res.body` as a stream. `apiFetch` has no abort or timeout of its own; pass `init.signal`.
- **Existing patterns.** Room routes use `isCanonicalUuid(id)` then `apiError(404, "not_found")`. They use `getPool()` with 503 `unavailable` when absent. `force-dynamic` and `Cache-Control: no-store` are set per route. The `{ tier: "user" }` pattern and `ctx.scope` are the model to follow.

## Recommendations

**Contract: `GET /api/rooms/[id]/events`, `withAuth<{id}>(..., { tier: "user" })`, `export const dynamic = "force-dynamic"`.**

1. **Pre-stream order, all returning normal JSON errors via `apiError`:**
   - Non-canonical UUID: 404 `not_found`.
   - No pool: 503.
   - Room lookup scoped by `ctx.scope`: 404 `not_found` for a missing room or another org's room, with the same body for both so existence does not leak. Reuse the existing room-exists-in-org query. Do not return 403 for another org's room.
   - Only then construct the stream. No NOTIFY subscription and no DB write before these checks pass. Subscribe only after the room check succeeds, and take a subscription per request (see leak risk).
2. **Success: 200 with these headers:**
   - `Content-Type: text/event-stream; charset=utf-8`.
   - `Cache-Control: no-cache, no-transform`. Use `no-cache, no-transform` as the ticket says. `no-store` is not required alongside it, so keep it exactly as the AC states.
   - `X-Accel-Buffering: no`. Harmless, and helps if nginx is ever in front.
   - Do NOT set `Connection: keep-alive`. It is forbidden in HTTP/2, and Cloudflare and Next may strip it or warn. Omit it, or tolerate it only on HTTP/1.1. Do not test for it.
   - Do not add `Vary`. The response depends on the bearer token, but it is `no-cache` and sent over `fetch` with `no-store`. If a Vary is wanted, build the header string without writing the word "authorization" in the route file, for example in a shared constant in `src/server/**` like `IMAGE_VARY`. It is simpler to skip it.
3. **Framing (build in `src/server/realtime/sse.ts`, pure and unit-tested):**
   - First bytes: `retry: 5000\n\n` (client reconnect hint; the client uses its own backoff anyway), then an initial `: ok\n\n` comment so proxies flush headers immediately. Optionally send one `event: ready` frame so the client knows the stream is live and can refetch once, closing the gap between its last fetch and the subscription.
   - Signal: `event: signal\ndata: {"kind":"presence"}\n\n`. Use one event name, `signal`, with `kind` in `data` JSON, `presence | chat` (matching the AC and the NOTIFY payload). Alternatively use `event: presence` with `data: {}`. A single name plus `{kind}` matches the ticket wording and is simplest.
   - Heartbeat: comment line `: hb\n\n` every 25 s (AC says at most 30 s; Cloudflare idles at about 100 s). Use an injected timer for tests.
   - Encode with `TextEncoder`. Use a `ReadableStream` with `start` and `cancel`. Honor `req.signal` abort in addition to `cancel`, because Next may only fire one of them; both paths must unsubscribe and clear the timers exactly once (idempotent cleanup).
4. **Close at token exp.** Expose `exp` on `AuthContext` (additive, optional field so existing tests and fixtures stay valid). Set a timer for `exp*1000 - now`, then `controller.close()` after an optional `event: expired` frame. Cap the timer at 2^31-1 ms. Use `Math.max(0, ...)`. The client then reconnects through `apiFetch` and gets a fresh token or a 401. Also consider closing a little early (for example 5 s) to avoid a race with the client's token refresh. If the member is deactivated mid-stream, the stream is not re-checked. Closing at `exp` bounds this, and the signals carry no data, so exposure is nil. Note this in the decision.
5. **Last-Event-ID: not needed.** Signals carry no data. The client refetches state with the existing endpoints on every signal and on every (re)connect. Do not emit `id:` fields, and ignore `Last-Event-ID` on the server. State this in D93. Missed signals while disconnected are covered by the refetch on `ready`/reconnect plus the safety-net poll. Coalesce bursts: a client signal handler should debounce (for example 200-300 ms) so a burst of check-outs triggers one refetch.
6. **NOTIFY.**
   - Single channel, for example `simap_room_events`. Per-room channels would need LISTEN/UNLISTEN churn. Filter in-process by `org` + `room`.
   - Payload JSON `{"org":"<org>","room":"<uuid>","kind":"presence"|"chat"}`. It is far below the 8000-byte limit. Build it with a pure builder that validates `kind` and uses `JSON.stringify`.
   - Send it with `SELECT pg_notify($1,$2)` (parameterised; `NOTIFY` itself cannot take parameters), on the same client and transaction as the write, so it is delivered on commit only and discarded on rollback. For writes outside a transaction, call it after the write completes. Duplicate NOTIFYs in one transaction with identical payloads are collapsed by Postgres, which is fine.
   - Listener: one `pg.Client` per process (stored on `globalThis` like `__simapAuth`, so dev HMR does not leak). Reconnect with backoff after `error`/`end`, re-issue `LISTEN`, and on reconnect broadcast a synthetic signal for both kinds to all subscribers, since signals may have been missed. Parse failures in `notification` are dropped silently (log once without payload). Fan-out map is keyed by `org:room`. A missing `DATABASE_URL` means the route returns 503 or streams only heartbeats; choose 503 before the stream starts.
   - R6: the listener receives all orgs' signals, so the fan-out filter on `org` and `room` is the isolation point. Test it with a cross-org case.
7. **Client (stream hook, `src/ui/checkin/`).**
   - Use `apiFetch("/api/rooms/<id>/events", { signal, headers: { Accept: "text/event-stream" } })`, then parse `res.body` with a `TextDecoder` and a small SSE line parser in `src/lib/`. The parser must handle chunk boundaries, CRLF, comment lines (ignore), and multi-line data.
   - Treat a non-200 (404, 503) as down. `ApiAccessError` with `signed_out` or `unauthenticated` follows the existing sign-out path. Other errors reconnect with backoff (for example 1 s, 2 s, 4 s ... capped around 30 s, with jitter).
   - Detect a silent stall: if no bytes (including heartbeats) arrive for about 60 s, abort and reconnect.
   - On a `presence` signal, call the existing presence fetch (`GET /api/rooms/[id]/presence`) and apply it as `usePresencePoll` does today. On a `chat` signal, call `GET /api/rooms/[id]/chat?after=<lastId>` and the unread count. Do not add new data endpoints or send data in the stream.
   - Stream up: the presence poll runs every 2-5 min. Stream down: D76 cadence resumes immediately, and chat returns to 3-5 s polling. The switch is pure logic in `src/lib/presence/poll.ts` with injected timers.
   - On each (re)connect, do one refetch of presence and chat to close the gap.

## Risks

- **Subscriber leak.** If cleanup relies on only `cancel` or only `req.signal`, tabs that vanish may leave subscribers behind. Cover both paths, and test that the subscriber count drops to zero and timers are cleared.
- **Next standalone buffering.** Compression or buffering can hold back chunks. `no-transform` and an early flush help, and the standalone server must be verified manually through the Cloudflare tunnel. `next.config` compression should not apply to `text/event-stream`, but confirm it.
- **Pool exhaustion.** The LISTEN connection stays outside the `max: 5` pool. The membership/room check per connect uses the pool, so a reconnect storm after a deploy could queue. Jitter the backoff on the client.
- **Cardinality.** Each open tab holds one stream plus timers. Add a per-process subscriber cap or just a log metric, for example a 503 above a configured number. Name any env var in `.env.example` if one is added (R3).
- **Deactivated or role-changed members** keep a stream until `exp`. This is acceptable because there is no data in the stream, but record it.
- **R7.** Every 401/403 must come from the wrapper before the stream. Do not return 403 from the handler for a cross-org room (use 404). Do not turn mid-stream failures into status codes.
- **routes-guarded test.** It fails if the route file contains the word "authorization" anywhere, including comments and import names.
- **Wrapper change** to carry `exp` is High-path; the existing wrapper tests must still pass with the extra optional field.
- **Dev mode.** `NEXT_PUBLIC_SIMAP_DEV_TOKEN` replaces the Authorization header server-side (`dev-fetch.ts` has its own 401/403 handling). Check the stream works through that path and through `dev-fetch`.

## Open questions

1. Event shape: one event name `signal` with `{kind}` in `data` (recommended), or event name = kind? The AC only fixes the `kind` values.
2. Send an initial `ready` event, or only a comment, and rely on the client's refetch-on-connect?
3. How far before `exp` to close (0 s or about 5 s), and send a final `expired` frame or just close?
4. Should the stream refuse a second concurrent connection per member and room, or is one per tab fine?
5. Does the listener failure at startup (no `DATABASE_URL`, DB down) return 503 or stream heartbeats only? Recommend 503, so the client falls back to polling.
6. Name of the NOTIFY channel (`simap_room_events` proposed). Confirm it is fine in the shared Postgres, where other apps' databases are separate so there is no cross-talk.
