# SIM-093.5 consult: client/stream contract (read-only)

I read the ticket, `src/app/api/me/events/route.ts`, `src/server/realtime/stream.ts`, `src/lib/realtime/client.ts` and `signal.ts`, `src/ui/checkin/useRoomEvents.ts`, `src/ui/notifications/NotificationsProvider.tsx`, the `pollDelayMs` function in `notifications-state.ts`, and the SIM-093.4 `review.md` and `security-review.md`. I skimmed `hub.ts`, `listener.ts` and `apiFetch` only through those reviews and the grep hits for `ApiAccessError`.

## Findings

**Server contract (SIM-093.4, merged, matches what the ticket assumes)**
- `GET /api/me/events` returns these statuses:
  - 401/403 (`unauthenticated`, `forbidden`, `member_deactivated`, `org_required`) come only from `withAuth`, before the handler runs (R7).
  - 404 `not_found` means `myMemberId` returned null: no member row, or a super-admin grant. This is stable for the session.
  - 503 `unavailable` means no pool, no realtime, listener not up within 3 s, or the member cap (500 per process) is reached. This is transient.
  - 200 is `text/event-stream`.
- Frames on a 200:
  - `retry: 5000` then `event: ready` with data `{}`, sent at open.
  - `event: signal` with data `{"kind":"notification"}`.
  - `: ping` comments every 25 s.
- The stream ends cleanly (`controller.close()`, so the reader sees `done`) at the earlier of token `exp` and 60 minutes. It also ends on abort or hub close. There is no error frame, and no status can follow once the stream is open.
- The comment says clients must ignore unknown `kind` values. `MEMBER_SIGNAL_KINDS` is `["notification"]` today, and SIM-093.3 may add more.
- The security review says signals are coalesced to at most one per kind per 250 ms. That fits "within about a second".

**Client machinery that already exists**
- `createRoomEventsClient<K>` in `src/lib/realtime/client.ts` is already generic over the kind type. It handles:
  - the hidden-tab close and reopen;
  - exponential backoff of 1–30 s with 20% jitter;
  - a 60 s silence watchdog, armed on `ready` and reset by any bytes, including pings;
  - an immediate reconnect after a clean close that was live for at least 10 s (CLEAN_LIVE_MS);
  - a `stopped` state on `ApiAccessError`, after which `visibilityChanged` does nothing.
- `useRoomEvents` holds the HTTP and SSE glue: `apiFetch` with `Accept: text/event-stream`, then `status !== 200` throws a generic `Error("events_<status>")`, then the SSE parser, then `kindOf`.
- Today a 404 or 503 both land in the generic error path and go through backoff. Only the 404 behaviour is missing.
- The provider polls every 60 s (`pollDelayMs(visible)` returns a constant or null). It has no SSE and no live flag.

**Classification the client must apply (by status only, not by body)**

| Outcome | Client action |
|---|---|
| 200 | Parse frames. `ready` → live + refetch. `signal` with kind `notification` → refetch. Unknown kind, unknown event name or `ping` → ignore, but `ping` still resets the silence timer through `onBytes`. |
| 404 | Throw `StreamUnavailableError`. `ended()` goes to `stopped`, calls `setLive(false)`, sets no retry timer and ignores visibility changes. Poll-only at the 60 s "down" cadence. |
| 503 | Generic error → existing backoff (1–30 s). Poll at 60 s meanwhile. Cancel the body of a non-200 response, as `useRoomEvents` does. |
| 401/403 | `apiFetch` re-mints and re-sends once, then throws `ApiAccessError` → `stopped`. This is safe to re-send because the endpoint is a read. The provider's `stopped` ref should also stop polling. Its `refreshCount` already sets `stopped` on the access codes. |
| 429, 5xx other than 503, network error | Generic error → backoff. Only `Retry-After` handling would be extra, and the shared client does not do it today. |

**Token expiry and 60-minute closes**
- Both end as a clean `done`. After at least 10 s live, the client reconnects at once through `apiFetch`, which uses the token store's current token, and `ready` triggers a refetch. No client change is needed.
- A stream opened with under 10 s left on the token goes through backoff, which is fine.
- If the token cannot be re-minted, `apiFetch` throws `ApiAccessError` → `stopped`.

**Gaps and edge cases to design for**
1. `ended()` needs the 404 branch next to the `ApiAccessError` branch. Add `StreamUnavailableError` in `client.ts`, and add it in the new shared opener (see Recommendations 1) so that a 404 throws it instead of the generic error.
2. A 404 is permanent only for the current session. The effect should re-run when the member or org changes. Today the effect depends on `[apiFetch, roomId]`, so the member hook should depend on `apiFetch` and the signed-in state.
3. If `ready` never arrives (headers arrive but the stream stalls, or fetch hangs), the state stays `connecting` with no timer. The silence watchdog is armed only on `ready`. The 60 s down-cadence poll covers this, so it is a pre-existing minor gap. It is not worth fixing here.
4. The provider's poll `arm()` computes its delay once. When `live` flips, the timer must be re-armed, or a 180 s timer would outlive a drop and leave a 3 min staleness window. Make `pollDelayMs(visible, live)` return null when hidden, 180 s when live and 60 s otherwise. Re-arm on every live change.
5. `ready` and `signal` can arrive together with the mount, route-change and visibility refetches. The existing `seq` guard in `refreshCount` makes duplicate refetches harmless.
6. If the panel is open, `signal` and `ready` should call `loadFirst()` as well as `refreshCount()`. `mergeFirstPage` already merges. The ticket scope states this.
7. The polite live-region announcement should fire only on a count increase or new rows from a signal-driven refetch, not on the first load or `ready`-after-reconnect with an unchanged count. Otherwise a reconnect announces stale arrivals.

## Recommendations

1. **Shared opener.** Extract `openEventStream({apiFetch, url, parseKind})` into `src/lib/realtime/` (pure, `apiFetch` injected, so it is testable with a fake stream and R1 holds). `useRoomEvents` becomes a thin caller with `parseKind = presence|chat`.
   - 404 → `StreamUnavailableError`.
   - Any other non-200 → cancel the body, then throw the generic error.
   - `memberKindOf` accepts `"notification"` only and returns null for everything else, including malformed JSON. The AC "unknown kinds ignored" is then tested in one place.
2. **`client.ts`.** Treat `StreamUnavailableError` like `ApiAccessError` in `ended()`, with no timers. Tests to add:
   - 404 → `stopped`, no retry timer, `visibilityChanged` is a no-op;
   - 503 → backoff;
   - a clean close after at least 10 s reconnects at once.
3. **`useMemberEvents`.** It calls the shared client with `/api/me/events` and `memberKindOf`, and returns `{live}`. The provider passes `onSignal` and `onReady`, both doing refetch count (and page 1 if open).
   - Keep it mounted only while signed in.
   - Keep the hidden-tab guarantee from the client (AC 4).
4. **No server change in this ticket.** The contract already satisfies every AC. A diff touching `src/server/**` would also pull in the security review trigger and the High-path question, for no benefit.
5. **Per-member stream cap: keep it separate.** The ticket's Out of scope section lists it, and R4 applies.
   - The fix is server-side. It means a per-key limit in `hub.subscribeMember`, plus the same limit for rooms and a backpressure guard.
   - It may need a D93 note in `decisions.md`.
   - It is a different layer, with its own tests, review and risk surface.
   - It also does not block this client: a capped caller gets 503 → backoff, which this ticket already handles.
   - Record it as a follow-up ticket and name it in the PR, together with the `desiredSize` backpressure follow-up.
6. **Tests.**
   - Unit tests as in the ticket, plus the 404 and 503 classification, unknown-kind and unknown-event ignoring, and the `pollDelayMs` truth table (hidden → null, live → 180 s, down → 60 s).
   - The provider's re-arm on a live change is hard to test in a unit test. Put it in the pure state helper where possible.
   - Browser check: as Manager, approve a request and watch the requester's bell update within about a second, and confirm that a hidden tab holds no `/api/me/events` request.

## Risks

- **Cap exhaustion (security review, yellow).** One caller can hold all 500 member slots. Everyone else gets 503, the bell falls back to polling, and the backoff keeps the retry rate low. This degrades the service rather than breaking it, and the follow-up should land soon.
- **A 404 during a rolling deploy** (new client, old image) stops the stream for that session until reload. That is acceptable, and the poll still works.
- **Reconnect storms** if 503 were treated as an immediate retry. The existing backoff avoids this, so do not special-case 503 in the new code.
- **Per-tab streams.** Each visible tab holds up to two streams (member plus room). That is fine on HTTP/2 (M-134). StrictMode or dev double-mounts briefly open two member streams, so check that `dispose()` aborts the first.
- **No backpressure on a stalled reader** is pre-existing and bounded. It is not a client concern.
- **A deactivated member keeps the stream until expiry.** Accepted by D93 (3); each refetch goes through the auth wrapper.

## Open questions

1. Should the 404 stop be retried when the session or org changes in the same page (an org switch)? Recommendation: yes, through the effect deps, with no other retry.
2. Should the 429 `Retry-After` header be honoured by the shared client? Recommendation: no, treat it as a generic error with backoff. That is a separate improvement.
3. Does the announcement use a single polite region saying "N new notifications", or one message per arrival? Recommendation: a single aggregated message, so signal coalescing does not produce a flood.
4. Can the pre-existing poll cadence of 60 s (the spec text may say so) change to 180 s while live without a spec update? NTF-01 says "falls back to polling" and gives no number. Confirm that D93 or D118 does not pin the live cadence.
