# Consult — frontend-developer (BUG-026)

**Findings**
- NotificationsProvider is already an ancestor of ShellWithBadge (AppShell.tsx:84 vs 88), so ShellWithBadge can call `useNotifications()` with no reordering.
- `refreshCount` (NotificationsProvider.tsx:144-173) already computes `d = arrivalDelta(baseline ? latest.unread : null, server.unread)`; `d` is 0 on first load, on a drop (mark-read) and on a failed fetch (early return). That is exactly the ticket's "no re-read" set.
- The context carries only counts (`unread`, `unreadChatMention`, `announcement`), not kinds; the unread-count API has no kinds either (no server changes).
- `announcement` is not usable as a signal (cleared after 5 s; consecutive arrivals can leave the string unchanged).
- `useOwnBalance(pathname, refreshKey)` refetches on a `refreshKey` bump and the celebration provider already checks on a balance rise: the only missing piece is a counter that bumps on arrival.

**Recommendations**
1. Add `arrivals: number` to the provider State (init 0), a monotonic counter; in `refreshCount`'s `d > 0` branch set `arrivals: s.arrivals + 1` in the same `setState` that sets `unread`. Exposed through `NotificationsValue` since `State` is spread into it.
2. In `ShellWithBadge`: `const arrivals = useNotifications()?.arrivals ?? 0;` and pass `balanceTick + arrivals` as `useOwnBalance`'s `refreshKey` (no new state/effect; no change to `useOwnBalance` or the celebration provider).
3. Do not filter by kind (the count API cannot supply kinds): any new unread notification causes one cheap `/points/me` re-read; the balance rise is the real gate. Say "a new unread notification" in the spec amendment and decision.
4. Stream signal, poll and focus all go through `refresh`/`refreshCount`, so this one hook covers all of them; `useOwnBalance`'s counter drops stale responses.
5. Tests (Vitest): extract the decision into a pure helper in `notifications-state.ts` (e.g. `nextArrivals(prev, delta)`), cases: null baseline no bump, rise bump, equal no bump, drop no bump. Stronger if a jsdom/RTL provider test is possible (render `NotificationsProvider` with a mocked fetch returning 1 then 2 unread; consumer sees `arrivals` 0→1, not bumped on first load) — verify the test setup first.
6. Docs: amend PTS-14 "When it checks" and OQ-213, add a decision, update the `useOwnBalance` doc comment.

**Risks**
- One extra `/points/me` call per arrival burst (minor).
- `balanceTick + arrivals` sum: both counters only increase, so no collision.
- Sign-out / org change resets `baseline`; the first load after gives `d = 0`, no bump (correct).

**Open questions**
- Is there a jsdom/RTL provider-level test setup? If not, accept the pure-helper test.
- Keep `arrivals` in the public `NotificationsValue`? Harmless (`useTabTitle` unaffected).
