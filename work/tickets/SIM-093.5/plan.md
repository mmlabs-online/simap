Status: READY

# Plan — SIM-093.5: Notifications bell: live updates over the member SSE stream

## Scope summary
- `docs/spec-v1.md` NTF-01 *Shell* (l. 945-946): "New notifications reach an open tab over the D93 signal mechanism
  (Postgres LISTEN/NOTIFY + SSE); while the stream is down the app falls back to polling."
- D118: "delivered over the existing SSE signal (D93) with polling fallback."
- D93 (3): "`ready` on open, `signal` with `{kind}`, ping every 25 s; no event ids (clients refetch on every ready);
  closes at token exp, at most 60 min."
- D93 (4): "while live, presence and chat poll every 3 min as a safety net; when down, D76 / D92 cadence returns and
  the stream reconnects with backoff (1–30 s); the stream is closed while the browser tab is hidden."
- Ticket scope: `StreamUnavailableError` (404 stops the client), shared `openEventStream`, `memberKindOf`
  (`"notification"` only), `useMemberEvents`, refetch count (+ page 1 when open) on every `signal` and `ready`, poll
  180 s live / 60 s down / none hidden, 503 keeps the 1–30 s backoff, polite live-region announcement.
- Dropped scope bullet: the cross-tab leader (Web Locks / BroadcastChannel). M-134 (ticket Notes, 2026-12-03): the
  origin serves HTTP/2, so "One member stream per visible tab is fine; the cross-tab leader is not needed."

**Spec / decision check (asked by the orchestrator):**
- Poll cadence. No spec or decision line pins the bell's cadence. NTF-01 and D118 say only "polling fallback". D93 (4)
  pins the *room* presence/chat cadence: 3 min while live, D76/D92 cadence while down. The ticket's 180 s live value
  copies that 3-min safety-net rule. The 60 s down value is the existing SIM-093.2 bell cadence (`POLL_MS`,
  `notifications-state.ts:8`). "None while hidden" matches D93 (4) "closed while the browser tab is hidden" and the
  current `pollDelayMs`. **No conflict.**
- Announcements. Neither NTF-01, D93 nor D118 mentions screen-reader announcements. The ticket adds one, and nothing
  contradicts it. **No conflict.**
- Backoff. "1–30 s" comes from D93 (4), and `client.ts` already does it (`BACKOFF_START_MS`/`BACKOFF_MAX_MS`, l. 27-28).
  No change.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A notification for member X updates X's bell within about a second while the tab is visible. | `open-stream.test.ts` › "dispatches ready and notification signals, also split across chunks". Review the provider wiring: `useMemberEvents(..., {onSignal: refresh, onReady: refresh})` → `refreshCount` (+ `loadFirst` when open). The end-to-end timing is checked by Ming after merge (below). |
| 2 | A stream 404 leaves the bell on polling with no reconnect; 503 and drops reconnect with backoff and poll meanwhile. | `client.test.ts` › "StreamUnavailableError stops for good: no timer, visibility ignored" and "503 (plain error) backs off". `open-stream.test.ts` › "404 throws StreamUnavailableError only when stopOn404" and "503 / 200 without body throw a plain Error". `notifications-state.test.ts` › "pollDelayMs: hidden null, live 180 s, down 60 s". Review: the poll effect lists `live` in its deps. |
| 3 | Every `ready` refetches the count, covering signals missed while down. | Existing `client.test.ts` › "is live only after ready; ready triggers a refetch every time". Review: the provider passes `onReady: refresh`. |
| 4 | Hidden tabs hold no member stream. | Existing `client.test.ts` › "a member-kind client closes while hidden and reopens on visible, forwarding notification", plus "starting while hidden opens nothing until visible". Review: `useMemberEvents` registers `visibilitychange` → `client.visibilityChanged`, the same as `useRoomEvents`. |
| 5 | (ticket scope) Polite live-region announcement of new arrivals. | `NotificationBellView.test.tsx` › "always renders a polite status region; it carries the announcement". `notifications-state.test.ts` › "arrivalDelta: no baseline → 0, increase → delta, equal/decrease → 0". `copy`: `announce(1)` / `announce(3)` plural. |
| 6 | (race fix) A live refetch never flips a row just marked read back to unread. | `notifications-state.test.ts` › "mergeFirstPage keeps a local read mark for keepRead ids the server still returns unread" and "createRefreshGate defers while marking and flushes once at the end". |
| 7 | Room stream behaviour unchanged (Option A). | All existing `client.test.ts` and check-in tests pass. Review `useRoomEvents.ts`: it calls `openEventStream({apiFetch, url, parseKind: kindOf})` with no `stopOn404`, so a 404 is still `Error("events_404")` → backoff. |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` all green. |

## Ming verification after merge
- Browser, on the hosted app (no Playwright setup; spec §10 / D2 defer e2e):
  1. Sign in as a requester in tab A and as a Manager in another browser. Approve A's seat request. A's bell count
     rises within about a second, with no reload.
  2. In DevTools → Network, tab A has exactly one pending `/api/me/events` request. Hide the tab (switch tabs) and
     the request is cancelled; show it again and it reopens.
  3. With a screen reader (or the DevTools accessibility pane), the arrival is announced as "1 new notification".
  4. `X-Accel-Buffering: no` holds through the real proxy: the signal is not buffered (same check as step 1).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/realtime/client.ts` | Export `class StreamUnavailableError extends Error`. In `ended()` (l. 108-111), treat it like `ApiAccessError` (`state = "stopped"`, no timers). | AC2: a 404 stops the client. | No |
| `src/lib/realtime/client.test.ts` | Add a 404-stop test and a 503 backoff test (reuse `setup()`, l. 13-67). | AC2. | No |
| `src/lib/realtime/open-stream.ts` (new) | `openEventStream<K>({apiFetch, url, parseKind, stopOn404 = false})` returns `(signal, sink) => Promise<void>`. The body is moved from `useRoomEvents.ts` l. 39-61, and a `finally` cancels the reader (`.catch(() => {})`). | Ticket scope: shared opener (Option A). | No |
| `src/lib/realtime/open-stream.test.ts` (new) | Tests with a fake `ApiFetch` and `Response` built on a `ReadableStream`. | AC1, AC2, R5. | No |
| `src/lib/realtime/signal.ts` | Add `memberKindOf(data: string): MemberSignalKind \| null` (JSON parse in try/catch; only a kind in `MEMBER_SIGNAL_KINDS`, today exactly `"notification"`). | Ticket scope. | No |
| `src/lib/realtime/signal.test.ts` | `memberKindOf` cases. | R5. | No |
| `src/ui/checkin/useRoomEvents.ts` | Replace the inline `open` (l. 39-61) with `openEventStream({apiFetch, url: \`/api/rooms/${roomId}/events\`, parseKind: kindOf})`. Keep `kindOf` (l. 16-23) as it is, and leave `stopOn404` off. | Option A (dedupe, no behaviour change). | No |
| `src/ui/notifications/useMemberEvents.ts` (new) | `useMemberEvents(apiFetch, enabled, {onSignal, onReady}) → {live}`, shaped like `useRoomEvents`. URL `/api/me/events`, `parseKind: memberKindOf`, `stopOn404: true`, effect deps `[apiFetch, enabled]`. | Ticket scope. | No |
| `src/ui/notifications/notifications-state.ts` | `POLL_LIVE_MS = 180_000`. `pollDelayMs({visible, live})` (l. 147-150). `mergeFirstPage(prev, incoming, keepRead?)` (l. 76-77) keeps the local `readAt` for `keepRead` ids that come back unread. `arrivalDelta(shown: number \| null, server: number)`. `createRefreshGate()`. | AC2, race fix, announcement. Pure, so it can be tested. | No |
| `src/ui/notifications/notifications-state.test.ts` | Update the `pollDelayMs` test (l. 163-167). Add `mergeFirstPage` keepRead, `arrivalDelta` and `createRefreshGate` tests. | R5. | No |
| `src/ui/notifications/NotificationsProvider.tsx` | Wire `useMemberEvents`. Add a gate-aware `refresh()`. Make the poll effect live-aware. Add the `localReads` ref, the count rollback on a failed mark, the announcement state and the clear timer. Update the doc comment (l. 81-85). Details in Approach. | AC1-AC4, race fix, announcement. | No |
| `src/ui/notifications/NotificationBellView.tsx` | Prop `announcement: string \| null`. An always-rendered `<p role="status" className="sr-only">{announcement}</p>`, inside the root `div` and outside `{open && …}`. | Announcement. | No |
| `src/ui/notifications/NotificationBellView.test.tsx` | Test the status region (panel closed and open). Add `announcement={null}` to `render` defaults (l. 19-31). | R5. | No |
| `src/ui/notifications/NotificationBell.tsx` | Pass `announcement={n.announcement}` (l. 55-74). | Wiring. | No |
| `src/ui/copy/notifications.ts` | `announce: (n) => \`${n} new ${n === 1 ? "notification" : "notifications"}\`` (D36; same shape as `chatCopy.announceNew`). | Announcement copy. | No |

No file under `src/server/**`, `src/app/api/**`, `db/**` or any High path. **No server change** (the api consult,
Recommendation 4, says the SIM-093.4 contract already meets every AC). The security review trigger does not fire.

## Data model / migration
None.

## API contract
None (consumes the existing `GET /api/me/events`, SIM-093.4: 200 SSE / 404 `not_found` / 503 `unavailable` / wrapper
401/403).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `client.test.ts` › "StreamUnavailableError stops for good: no timer, visibility ignored" (open rejects with it while live → `live` ends `[true,false]`, `state()==="stopped"`, `timers()` empty; hide+show, `start()`, `advance(60_000)` → still 1 open) | AC2 |
| `client.test.ts` › "503 (plain error) backs off" (fail with `new Error("events_503")` → `state()==="backoff"`, one timer of 1000 ms) | AC2 |
| `open-stream.test.ts` › "dispatches ready and notification signals, also split across chunks" | AC1 |
| `open-stream.test.ts` › "a ping-only chunk calls onBytes and nothing else" | watchdog kept |
| `open-stream.test.ts` › "unknown kind, malformed data and unknown event names are dropped" | ignore unknown |
| `open-stream.test.ts` › "404 throws StreamUnavailableError only when stopOn404; otherwise Error('events_404')" | AC2, Option A |
| `open-stream.test.ts` › "503 and a 200 without body throw a plain Error and cancel the body" | AC2 |
| `open-stream.test.ts` › "sends Accept: text/event-stream and the abort signal; a clean end resolves" | contract |
| `signal.test.ts` › "memberKindOf accepts notification only; other kinds, non-JSON, null → null" | ticket scope |
| `notifications-state.test.ts` › "pollDelayMs: hidden null, live 180 s, down 60 s" (replaces the l. 163 test) | AC2, cadence |
| `notifications-state.test.ts` › "mergeFirstPage keeps a local read mark for keepRead ids the server still returns unread; server readAt wins otherwise" | race fix |
| `notifications-state.test.ts` › "arrivalDelta: no baseline → 0, increase → delta, equal/decrease → 0" | announcement |
| `notifications-state.test.ts` › "createRefreshGate: request runs when idle, defers while marking, end flushes once; nested begin/end" | race fix |
| `notifications-state.test.ts` › "announce copy is singular for 1, plural otherwise" | D36 copy |
| `NotificationBellView.test.tsx` › "always renders a polite status region; it carries the announcement" (closed and open; `role="status"` with class `sr-only`; text present when set, empty when null; never `role="alert"`) | announcement |

Hooks (`useMemberEvents`, the provider) get no hook tests. There is no DOM test library (D2), so the hooks stay
wiring-only and every decision sits in a pure function above. The reviewer checks the wiring by reading it.

## Approach
1. **Client stop on 404** (`client.ts`). Add `export class StreamUnavailableError extends Error { constructor() { super("stream_unavailable"); this.name = "StreamUnavailableError"; } }`. In `ended()`, change the check to `if (err instanceof ApiAccessError || err instanceof StreamUnavailableError) { state = "stopped"; return; }`. It already runs after `closeCurrent()`/`setLive(false)` and before the clean-close branch.
2. **Shared opener** (`src/lib/realtime/open-stream.ts`; lib → lib only: `@/lib/api/fetch` type, `@/lib/sse/parse`, `./client`). Move the `useRoomEvents` body verbatim:
   - fetch with the `Accept` header and the signal;
   - `if (res.status !== 200 || !res.body)`: cancel the body (`.catch(() => {})`), then throw `StreamUnavailableError` when `stopOn404 && res.status === 404`, else `Error(\`events_${res.status}\`)`;
   - parse with `createSseParser(…, sink.onBytes)`, dispatching `ready` → `sink.onReady()` and `signal` → `parseKind(e.data)` → `sink.onSignal`;
   - run the reader loop in `try { … } finally { reader.cancel().catch(() => {}) }`.
3. **`memberKindOf`** in `signal.ts` (pure; `signal.ts` is also imported by the server, which is fine because it stays pure).
4. **Option A for `useRoomEvents`**: swap the inline `open` for `openEventStream({ apiFetch, url, parseKind: kindOf })`. Do not change anything else in the file (deps, handlers, visibility wiring).
5. **`useMemberEvents`**. Copy the `useRoomEvents` shape: handlers in a ref, `setLive(false)` on entry, return early when `!enabled`, `createRoomEventsClient<MemberSignalKind>` with `open = openEventStream({apiFetch, url: "/api/me/events", parseKind: memberKindOf, stopOn404: true})`, a `visibilitychange` listener, and `dispose` on cleanup. Deps: `[apiFetch, enabled]`.
6. **Pure state helpers** (`notifications-state.ts`):
   - `pollDelayMs({ visible, live }: { visible: boolean; live: boolean })` returns `!visible ? null : live ? POLL_LIVE_MS : POLL_MS`. Update its doc comment.
   - `mergeFirstPage(prev, incoming, keepRead = EMPTY_SET)`: take the upsert result, then for each row with `readAt === null && keepRead.has(id)` whose `prev` row has `readAt !== null`, keep the prev `readAt`.
   - `arrivalDelta(shown, server)` returns `shown === null || server <= shown ? 0 : server - shown`.
   - `createRefreshGate()` returns `{ begin(), end(): boolean, request(): boolean }`. A counter plus a pending flag. `request()` returns true when nothing is marking, else it sets pending and returns false. `end()` returns true (and clears pending) when the counter hits 0 with a refresh pending.
7. **Provider** (`NotificationsProvider.tsx`):
   - `const gate = useRef(createRefreshGate())` and `const localReads = useRef(new Set<string>())`.
   - `refresh = useCallback(() => { if (!gate.current.request()) return; void refreshCount(); if (latest.current.open) void loadFirst(); }, …)`. Every external trigger goes through it: the route/mount effect (l. 146-148), the poll tick (l. 157-161), `onFocus`, `onVisibility` (l. 163-170), and the new `useMemberEvents(apiFetch, signedIn, { onSignal: refresh, onReady: refresh })`, whose `live` drives the poll.
   - Poll effect: `pollDelayMs({ visible: document.visibilityState === "visible", live })`. Add `live` to the deps (l. 179), so a flip clears the old timer and arms a new single chain (the existing cleanup does that). A live → down flip does not refetch at once. The next `ready` covers recovery (AC3), and the 60 s chain covers the outage (consult open question 2: wait).
   - `loadFirst` (l. 138): `mergeFirstPage(s.items, items, localReads.current)`.
   - Mark-on-open effect (l. 183-208): add ids to `localReads` with `attempted`, and call `gate.current.begin()` before the async loop. After the loop:
     - remove the failed ids from `localReads`;
     - restore the count for failed ids (`setUnread((n) => n + failed.length)`, next to the existing `markUnreadLocal`), so the shown count matches the server and a rollback is never announced as an arrival;
     - call `const flush = gate.current.end()`, then the existing `void refreshCount()`, plus `if (flush && latest.current.open) void loadFirst()`.
     - Call `end()` on the unmounted path too: put it in `finally` or before the `mounted` check.
   - `markAll` (l. 234-247): wrap it in `begin()`/`end()` the same way. Add `wasUnread` to `localReads` and remove it on failure.
   - `setOpen` (l. 212): reset `localReads` together with `attempted`.
   - Announcement:
     - `baseline` ref (false). Reset it in an effect keyed on `signedIn`.
     - In `refreshCount`, after the `seq` check: `const d = arrivalDelta(baseline.current ? latest.current.unread : null, r.value); baseline.current = true;`. If `d > 0`, then `burst.current += d`, set `announcement: copy.announce(burst.current)` in the same `setState`, and restart a 5 s timer that resets `burst` to 0 and `announcement` to null. Clear that timer on unmount.
     - Add `announcement: string | null` to `State`/`INITIAL`. It reaches the view through `NotificationsValue`.
8. **View**: render `<p role="status" className="sr-only">{announcement}</p>` as the last child of the root `div`, outside the panel conditional. It is always in the DOM, so the first change is announced. Keep the `role="alert"` blocks unchanged.
9. Run every check in `loop.config.md`.

Rules: R1 (lib files import only lib; ui imports lib through `@/`; nothing touches `src/server/**`; `pnpm check:layers`).
R3 (no config). R4 (only the files above). R5 (pure tests listed). R6/R7 do not apply (client only, and the stream
endpoint is a read; `apiFetch` re-sending a GET is safe). D36 (copy in `src/ui/copy/notifications.ts`).

### Decisions taken (asked by the orchestrator)
- **Option A** (shared `openEventStream`, `stopOn404` off by default):
  - The ticket scope says "Shared `openEventStream(...)` extracted from `useRoomEvents`". B would leave two copies of the
    same SSE glue, which is the duplication the ticket asks to remove.
  - With the flag off, the room path is still a plain `Error("events_404")` → backoff. Its observable behaviour does not
    change. The only addition is the `finally` reader cancel, which is a no-op after `done` or abort.
  - The existing room tests and the new `open-stream` test with `stopOn404` off pin that behaviour.
  - Should rooms also stop on 404? That is a separate call (a room 404 is arguably permanent too), so it is left as a
    follow-up rather than changed here.
- **Live region in `NotificationBellView`**, with the text passed down as `announcement` from the provider:
  - It matches the existing pattern (`RoomChat.tsx:319` `<p role="status" className="sr-only">{announce}</p>`, fed by
    `useChatPanel`).
  - It keeps the markup testable with `renderToStaticMarkup`.
  - It sits outside the panel, so it is announced while the panel is closed. That is the main case.
  - `role="status"` is implicitly polite and atomic, and is not `role="alert"`.
- **Mark-read vs. refetch race: two small guards.**
  - (a) A **refresh gate** defers every signal, ready, poll, focus, visibility and route refresh while a mark-read
    (or mark-all) batch is in flight. The batch's existing closing `refreshCount()` absorbs the deferred refresh, plus
    `loadFirst()` when the panel is open. This stops the count flickering back up and avoids a wasted page reload.
  - (b) A **`keepRead` set in `mergeFirstPage`** keeps the local `readAt` for rows marked in this panel visit whose
    request has not failed, when the server returns them unread. That covers a page load already in flight before the
    batch began, which (a) cannot stop.
  - Server truth still wins for every other field and row. Failed ids leave the set and are rolled back as today.
  - Mark-read is idempotent (NTF-01 *Rules*), so the server state converges either way.
  - This is the consult's deferral and its alternative together. Each covers a case the other misses.

## Specialist input used
- frontend-developer:
  - Adopted:
    - Rec. 1 (`StreamUnavailableError`, checked next to `ApiAccessError`).
    - Rec. 2 (`open-stream.ts` in lib, test cases, `finally` cancel).
    - Rec. 3 (hook shape).
    - Rec. 4: the poll keyed on `live`, no refetch on a down transition, and accepting the extra count fetch on the first
      `ready` (AC3 "every ready").
    - Rec. 5 (no 503 change).
    - Rec. 7 (pure functions, no hook tests).
  - Rec. 4 race: both of its options adopted, for the reasons above.
  - Rec. 6 adopted with changes:
    - The region is `<p role="status" class="sr-only">`, following the RoomChat precedent, instead of a
      `div aria-live aria-atomic`. The semantics are the same.
    - It announces on any server count increase after the first baseline, whether the panel is open or closed. While
      the panel is open, new rows are auto-marked, so the count rise is still a real arrival.
    - The burst is aggregated and cleared after 5 s.
- api-platform-engineer:
  - Adopted:
    - the status classification table (404 stops; 503, 429, 5xx and network errors back off; 401/403 →
      `ApiAccessError`);
    - no server change (Rec. 4);
    - per-member cap as a follow-up (Rec. 5);
    - the `pollDelayMs` truth table;
    - announcing only on a count increase, not on a reconnect with an unchanged count (Gap 7).
  - Open question 1: the effect re-runs on `[apiFetch, signedIn]` (see Assumptions).
  - Open question 2: no `Retry-After` handling.
  - Open question 3: one aggregated message.

## Assumptions
- An org switch either remounts the provider or changes `apiFetch`/`signedIn`, so a 404-stopped member stream is
  retried after a switch. The `Session` type (`src/lib/session.ts:4`) has no org id to key on. If a switch keeps the
  same `apiFetch` and session, the stream stays stopped until reload while polling still works (`countMyUnread`
  returns 0 for no member row, `src/server/notifications/read.ts:84-85`).
- `GET /api/me/notifications/unread-count` keeps working for a member whose stream returns 404 (it returns 0, see
  above), so "leaves the bell on polling" holds.
- Up to three count requests on first load (mount, poll start, `ready`) are accepted. The `seq` guard keeps the result
  correct.
- Hotspots: no other open ticket (IN_PROGRESS/REVIEW/DONE) touches these files. The only other open ticket, SIM-109
  (DONE), is the room map.
- Follow-ups for the PR description, not this ticket:
  - per-member stream cap and `desiredSize` backpressure (SIM-093.4 security review);
  - should room streams also stop on 404;
  - `Retry-After` handling for 429.
- Size: about 450 changed lines, more than half of them tests. That is near the ~400 guide but one coherent slice, so
  no split.

## Blocking questions
None.

## Split proposal
None. The cross-tab leader slice was dropped after M-134 (HTTP/2).
