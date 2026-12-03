# SIM-093.5 consult: bell live updates over member SSE

## Findings

**Reading note:** I did not read `NotificationBellView.tsx`, `client.test.ts`, `src/lib/realtime/signal.ts` or the server `openMemberStream`. Check them when planning.

**Client state machine** (`src/lib/realtime/client.ts`)
- `createRoomEventsClient<K>` is already generic over the kind. Its deps `open`, `onLive`, `onSignal` and `onReady` fit a member stream without change.
- `ended()` stops only on `ApiAccessError`. Everything else, including `events_404`, goes to backoff and retries. That is the gap `StreamUnavailableError` closes.
- A 404 from `/api/me/events` means `myMemberId` is null (no member row). That is permanent for the session, so retrying is wasted traffic.
- `stopped` also covers `dispose()`. `visibilityChanged()` and `start()` ignore a `stopped` client, so a 404 stays stopped across tab visibility changes. This is what we want.
- After `stopped` the client calls `setLive(false)` but never calls `onLive` again. The provider must treat "stopped" as down and poll at 60 s. It does, as long as `live` is false.
- Stop vs. retry on `ApiAccessError`: `apiFetch` already handled the session when it threw, and the provider's own `stopped` ref follows access codes. Keep that separate.

**Stream reader** (`src/ui/checkin/useRoomEvents.ts`, lines 39-61)
- Everything specific to the room stream is the URL and `kindOf`. The `ready`/`signal` dispatch, the `TextDecoderStream` reader loop and the non-200 handling are generic.
- `createSseParser` calls `onBytes` on every push, pings included. That feeds the silence watchdog.
- Two small bugs to keep in mind, neither blocking:
  - The non-200 branch does `void res.body?.cancel()` and then throws.
  - `reader` is never released or cancelled when `done` is false and the abort fires. The abort rejects `read()`, so this is fine.

**Server** (`src/app/api/me/events/route.ts`)
- The only handler responses are 404 `not_found` and 503 `unavailable`. 401/403 come from the wrapper.
- Signals carry `{kind}` only, no data. `kind` should be `"notification"`.
- The stream is closed at token expiry (`expiresAt`). That arrives as a clean close, and the client reconnects at once if the stream was live for 10 s or more.

**Provider** (`src/ui/notifications/NotificationsProvider.tsx`)
- `refreshCount` uses the `seq` guard: a local change bumps `seq` first, so a stale fetch never overwrites it. It returns early when `stopped.current` is set (an access error was seen).
- `loadFirst` merges page 1 with `mergeFirstPage`, which preserves local read marks only for rows not in the new page. Rows in the fetched page win, which is correct for server truth.
- The poll effect is one `setTimeout` chain using `pollDelayMs(visible)`. It refreshes the count and, when the panel is open, page 1. It also re-arms on focus and visibility.
- Mark-read on open runs in an async loop that calls `refreshCount()` at the end. A signal arriving mid-flight triggers a second refetch. The `seq` guard makes this safe: the later `refreshCount` wins and the server count is already post-mark for any row that succeeded.
- `loadFirst` while mark-read is in flight can bring back rows as `readAt: null` from the server (not yet committed) and overwrite the local `markReadLocal`. The effect then re-runs on `items` change, but `attempted` blocks re-marking those ids, so the row would show unread with the "New" chip until the next refetch.
  - This is a pre-existing risk with the 60 s poll, but live signals make it much likelier: a notification created by the approve action can arrive while the user is opening the panel.

**Poll helper** (`src/ui/notifications/notifications-state.ts`)
- `pollDelayMs(visible)` returns 60 s or null. `POLL_MS` is exported. There is no `live` input yet.

**Tests**
- `client.test.ts` and `notifications-state.test.ts` exist, so there is a pattern for pure tests.
- There is no hook test and no DOM library (D2). `NotificationBellView.test.tsx` renders to a string (it checks `toContain('role="alert"')`).
- The bell view has `role="alert"` only on errors. There is no polite live region yet.

## Recommendations

1. **`StreamUnavailableError`** (AC2)
   - Export `class StreamUnavailableError extends Error` from `client.ts`.
   - In `ended()`, treat it like `ApiAccessError`: `state = "stopped"`, no timers. Check it before the clean-close branch.
   - Test: `open` rejects with it → `state() === "stopped"`, no timer scheduled, `onLive(false)` fires if it was live, and a later `visibilityChanged()` and `start()` do nothing.
   - `openEventStream` throws it on 404 only. Every other non-200 stays a plain `Error` (`events_${status}`), including 503, 429 and 5xx, so those go to backoff. Keep 401/403 as `ApiAccessError` from `apiFetch`.
   - The room hook would also get the 404-stop if it moves onto the shared function. A 404 for a room is also permanent (unknown or no access), so this is arguably correct. But the ticket says "without changing useRoomEvents behaviour", so decide explicitly:
     - Option A: the shared function takes `stopOn404: boolean`, default false, and the member hook sets it. This is the safest for AC "no behaviour change".
     - Option B: `useRoomEvents` stays untouched and only the member hook uses the new function (the plan says moving is optional). I recommend B or A. B is the smallest diff; A removes the duplication the ticket asks for.

2. **`openEventStream`** in `src/lib/realtime/open-stream.ts` (pure lib; it takes `apiFetch`, which is a lib type)
   - Signature: `openEventStream<K>({apiFetch, url, parseKind}) => (signal, sink) => Promise<void>`. It is a factory so the hook passes it as `open`.
   - Body is the current lines 40-60: fetch with the `Accept` header, non-200/no body → cancel and throw, parser, reader loop.
   - `parseKind(data: string): K | null`. Keep `kindOf` in `useRoomEvents` and add `memberKindOf` next to the member hook or in `src/lib/realtime/signal.ts`, which already holds `RoomSignalKind`.
   - `memberKindOf`: JSON parse in try/catch, return `"notification"` only for exactly that string. Unknown kinds are ignored (route doc: "Clients must ignore unknown kind values").
   - Release the reader in a `finally` (`reader.cancel().catch(() => {})`). This is harmless and avoids a dangling lock. It does not change observable behaviour.
   - Test with a fake `ApiFetch` returning a `Response` built from a `ReadableStream` of encoded chunks. Node 22 has `TextDecoderStream`, so no DOM is needed. Cases: `ready` then two signals; a signal split across chunks; a ping-only chunk calls `onBytes`; a 404 throws `StreamUnavailableError`; a 503 and a 200 without a body throw a plain Error; an unknown kind is dropped; a clean end resolves.

3. **`useMemberEvents(apiFetch, enabled, {onSignal, onReady}) → {live}`**
   - Same shape as `useRoomEvents`: `handlers` in a ref, effect keyed on `[apiFetch, enabled]`, `setLive(false)` on entry.
   - Under `enabled === false` (signed out) it opens nothing.
   - Hidden tabs hold no stream because the client already closes on hidden and reopens on visible (AC4). Cover with a client test if one does not exist yet.

4. **Provider wiring**
   - Call `useMemberEvents(apiFetch, signedIn, {onSignal: refresh, onReady: refresh})`, where `refresh` is a stable callback: `void refreshCount(); if (latest.current.open) void loadFirst();`. Both go through the existing `seq` guard.
   - The `live` flag drives the poll: `pollDelayMs({visible, live})` returns null when hidden, 180_000 when live, 60_000 otherwise. The poll effect must depend on `live` so the timer re-arms on every change. A `live` flip should re-arm (clear the old timer, start the new one), not add a second chain. Reuse the single `arm()` with `clearTimeout`.
   - When the stream goes down (`live` true → false), the existing arm picks up the 60 s cadence. Consider one immediate `refreshCount` on that transition? No: the next `ready` refetches on recovery (AC3), and a down transition does not itself lose data. Skip it.
   - Keep the existing triggers: mount, route change, focus, visibility. The refresh on `ready` doubles the mount fetch on the first open (mount fetch + `ready`). That is one extra tiny request; accept it, or skip `ready` while the first count fetch is in flight. I would accept it, since AC3 says "every ready".
   - Mark-read in flight: add a `markingRef` counter, set around the async loop in the on-open effect. While it is above 0, a signal-driven `refresh` should defer: set a `pendingRefresh` flag and let the loop's final `refreshCount()` run the refetch (it already does that), then also reload page 1 if the flag is set. This closes the "overwritten read mark" race above without dropping the signal. Alternatively, drop the flag and have `loadFirst` respect `attempted`: a row id in `attempted` that came back unread keeps the local `readAt`. The deferral is simpler to test.
   - The `stopped` ref (access errors) must also stop the member stream: `apiFetch` already throws `ApiAccessError`, which stops the client, so there is nothing more to wire.

5. **503 backoff**: no change. The client's existing 1 s to 30 s with 20% jitter is the D93 (4) rule, and a 503 is a plain Error (not `StreamUnavailableError`), so it goes to backoff. Add a client test for 503 → backoff, then a poll at 60 s while down. Do not add a higher floor (that needs a D93 amendment).

6. **Polite announcement**
   - Add a visually hidden `<div role="status" aria-live="polite" aria-atomic="true">` in the bell (view or provider). It must exist in the DOM before the text changes, so render it always and change only its content.
   - Announce only on an increase caused by a signal or ready/poll refetch while the panel is closed: `announceText(prev, next)` returns "N new notification(s)" when `next > prev`, otherwise null. Do not announce on the first load (prev unknown), on decreases, or on the local mark-read decrement. Track `lastServerCount` as a ref in the refresh path, not from the `setUnread` local changes.
   - Clear the text after about 5 s, or alternate the text, so a repeated "1 new notification" still re-announces. A trailing zero-width variation is hacky; clearing is cleaner.
   - Copy goes in `src/ui/copy/notifications.ts` (D36), as `copy.announce(n)`. It needs a plural form.
   - Do not use `role="alert"` (assertive) for this.

7. **Testability without a DOM library (D2)**
   - Put every decision in pure functions and test those: `pollDelayMs({visible, live})`, `memberKindOf`, `announceText(prev, next)`, and a pure `shouldDeferRefresh(markInFlight)` or equivalent.
   - Client and stream tests as in item 2. These need no DOM, only Node's `ReadableStream`, `Response` and `TextDecoderStream`.
   - For the hook, use `renderToString` only for the initial render (`live: false`, nothing opened because effects do not run on the server). A real hook test is not possible here, so keep the hooks thin (wiring only) and say so in the plan.
   - The live-region markup can be asserted with `renderToString` the same way `NotificationBellView.test.tsx` does (`aria-live="polite"`, `role="status"`).
   - AC1 and the "within about a second" claim go to the browser test (Manager approves, the requester's bell updates). That is a manual step in the PR unless a Playwright setup exists. I did not check.

## Risks

- **Mark-read vs. refetch race** (above): a signal-triggered page 1 reload can flip a just-marked row back to unread. This is the main correctness risk.
- **Double fetch on mount**: the route-change effect, the poll start and `ready` all fire close together. The `seq` guard keeps the result correct, but it is up to three count requests on first load.
- **Poll interval change on `live`**: if the poll effect is not keyed on `live`, a stream that drops will keep the 180 s timer and the bell goes stale for 3 minutes. Test the pure function and review the effect deps.
- **Token rotation at expiry**: the server closes the stream at `expiresAt`. A clean close after 10 s or more reconnects at once and `ready` refetches. A clean close sooner than 10 s goes through backoff, which is fine.
- **Stream 404 for a user with no member row**: polling `/unread-count` for the same user may also fail. That is existing behaviour and needs no work here, but the ticket text "leaves the bell on polling" assumes the poll works. Check what `unread-count` returns for such a user.
- **Moving `useRoomEvents` onto the shared function** risks a behaviour change in a live feature (check-in presence and chat) for little gain. Prefer option A with a default of no 404-stop, or leave it alone.
- **Announcement noise**: with a signal per notification, a burst of notifications can speak repeatedly. Debounce by announcing the net increase since the last announcement.
- **HTTP/2 stream limit**: the origin is HTTP/2 (M-134), so one member stream plus one room stream per tab is well inside the limits. A reverse proxy could still buffer; the route sets `X-Accel-Buffering: no`. Verify in the browser test.

## Open questions

1. `useRoomEvents`: shared function with a `stopOn404` flag (A), or leave the room hook untouched (B)? The ticket scope says "extracted from `useRoomEvents`", which suggests A.
2. Should a down transition (live to down) trigger an immediate refetch, or wait for the 60 s poll and the next `ready`? I suggest wait.
3. Where should the live region live: in `NotificationBellView` (pure, testable with `renderToString`) with the text passed from the provider, or in the provider? I suggest the view, with a new `announcement: string` field in `NotificationsValue`.
4. Does the spec's NTF-01 say anything about announcing arrivals, or about the 180 s / 60 s cadence? The ticket quotes only the first line. If the spec differs from the ticket, the spec wins.
5. Is there a Playwright or other browser test setup, or is the "approve as Manager" check manual in the PR description?
