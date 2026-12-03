# SIM-128 consult — frontend-developer

## Findings (SIM-128, M-140 = C)

**Title hook today**
- `src/ui/shell/useTabTitle.ts` is called once from `ShellWithBadge` (`src/ui/AppShell.tsx:30`). `AppShell` is mounted only by `src/app/(app)/layout.tsx`, inside `AuthGate`. So everything in the shell is signed-in only, and the sign-in and password pages never run it.
- `useTabTitle` keeps a `count` state (:20). It is fed by `createUnreadTitlePoll` (`src/lib/chat/unread-title-poll.ts:21`). The poll follows the check-in view's published count while live (`isLiveCount`, `src/lib/tab-title.ts:19`). Otherwise it loads `chatApi.list(roomId,{limit:1}).unread` at once and every 60 s (`TITLE_POLL_MS`). A failed load keeps the last count, and `not_found` calls `onGone` (`setRoom(null)`).
- The title effect (:57-70) applies `withUnreadPrefix(stripUnreadPrefix(title), count)`. A MutationObserver on `document.head` re-applies it after Next rewrites the title. Cleanup strips the prefix.
- Room and live count come from `ShownRoomProvider` (`src/ui/shell/ShownRoomProvider.tsx:56`): `roomId`, `unread`, `checkinMounted`, `publish`, `setRoom`. The room is persisted in sessionStorage.
- Pure helpers in `src/lib/tab-title.ts`: `formatUnread` (:4, 0 gives "", above 99 gives "(99+) "), `withUnreadPrefix`, `stripUnreadPrefix`.

**Bell count**
- `NotificationsProvider` (`src/ui/notifications/NotificationsProvider.tsx:98`) already owns the unread count. Its `useNotifications()` (:83) returns `state.unread`, or null outside the provider.
- It refreshes on mount and route change, on focus and visibility, on member-stream signals (`useMemberEvents`), and by polling while the tab is visible. The poll runs every 180 s with the stream live and every 60 s with it down (:194-222).
- It does not poll while the tab is hidden: `pollDelayMs` returns null when not visible, and the effect at :199 treats that as "don't arm". The ticket says "60 s refresh while the tab is hidden". This is a timing mismatch to resolve. Hidden-tab freshness only comes from the stream signal.
- It fetches `GET /api/me/notifications/unread-count`, through `notifications-api.ts:68`.
- In `AppShell.tsx:63`, `NotificationsProvider` wraps `ShownRoomProvider`, so `ShellWithBadge` (and `useTabTitle`) can call `useNotifications()` with no second fetch.

**Server mentions**
- There is no unread-mentions count. The only chat unread is per room: `unreadState` (`src/server/chat/chat.ts:278-302`). It counts messages after `chat_read.last_read_id`, within the 7-day window (`windowWhere`), not own, not deleted.
- Mentions live in `chat_message_mention (org_id, message_id, member_id, start_cp, end_cp)` (insert at `chat.ts:159`; JSON aggregate at `sql.ts:15-17`).
- A new route is needed. It would be a member-scoped route under `src/app/api/` (for example `/api/me/chat/unread-mentions`) that calls a new `src/server/chat` function. The query counts messages joined to the viewer's mention rows where `m.id > coalesce(chat_read.last_read_id,0)`, `author_id <> me`, `deleted_at is null`, and inside the retention window, all scoped by `org_id` (R6). It needs rooms the viewer can access and non-archived rooms, plus an index check on the mention table (member_id). Auth codes may only come from the auth wrapper (R7). It is a read, so there are no side-effect concerns.
- Overlap: the shown room's own mentions are already inside that room's unread count. The title sum would double-count them. Either the server excludes the shown room (send `?exclude=<roomId>`), or the count is mentions in other rooms only. This is the main design decision.

**Favicon and CSP**
- `src/app/icon.svg` is a 500x500 SVG: brown `#A56540` rounded rect plus a white pixel path. Next emits `<link rel="icon" href="/icon.svg?<hash>" type="image/svg+xml" sizes="any">`. `src/app/layout.tsx:28` has `metadata`; check there for any `icons` override.
- CSP (`src/lib/security/headers.ts:37`): `img-src 'self' data: blob:`. A same-origin `/icon-badge.svg` in `public/`, a `data:` URL, and a canvas `toDataURL` result are all allowed. No CSP change is needed, which keeps the ticket off the High path. Do not touch `headers.ts`.
- Canvas path: drawing an SVG into a canvas needs `new Image()` with src `/icon.svg` (same origin, so the canvas is not tainted). It is async, can fail, and `toDataURL` PNG works in Chromium and Firefox. It also lets the badge follow future icon changes.
- Static path: a prebuilt `public/icon-badge.svg` (copy of icon.svg plus `<circle cx="410" cy="90" r="80" fill="#E5252A"/>`, with a white stroke) is simpler, synchronous, has no canvas or taint risk, and is trivial to test. Downside: it has to be kept in sync with `icon.svg`. A test that reads both files and asserts the badge file contains the base path catches drift.

## Recommendations
1. **Prefer the static `public/icon-badge.svg`** (acceptance criterion 1). It avoids canvas and image-load async failure and needs no CSP change.
2. **Pure logic in `src/lib` (R1, criterion 6).** Add `src/lib/tab-title.ts` helpers, or a sibling `src/lib/favicon-badge.ts`:
   - `badgeState(total)` returning `{ on: boolean }`, with `on = total > 0`.
   - `sumUnread(room, mentionsElsewhere, bell)` with NaN and negative clamping.
   - `formatUnread` is reused for 99+.
   - A pure `applyFavicon(link, on, hrefs)` taking the link element as a parameter.
   - Tests in `tab-title.test.ts` for 0, 1, 99+ and a failed fetch that keeps the last state. The failed-fetch case lives in the poll tests, since `createUnreadTitlePoll` already keeps the last count.
3. **One hook.** Extend `useTabTitle` to compute `total = roomCount + mentionCount + bell.unread`. Feed the same `total` to the title effect and to a new `useFaviconBadge(total)` (in `src/ui/shell/`). That guarantees "dot and prefix at the same moments" (criterion 2).
4. **Bell, no duplicate poll.** Read `useNotifications()?.unread ?? 0` in `useTabTitle`. Do not add a second notifications fetch. Note the hidden-tab gap above: the bell is quiet while hidden, so bell items arrive in a hidden tab only via the member stream. Fix either by accepting that (document it as an amendment to criterion 2) or by letting `pollDelayMs` return 60 s while hidden. The second option would change the bell and needs its own review.
5. **Mentions poll: fold it into the existing 60 s loop, not a new timer.** Preferably extend the load in `useTabTitle` (:36) or `createUnreadTitlePoll` to take a combined load. Better still, make the new endpoint return both numbers so one request covers it. Poll it even when there is no shown room: today `update` returns early when `room === null` (`unread-title-poll.ts:67`), so mentions would never show before a room is chosen. This needs a small restructure: keep the count of mentions separate from the room, and run the mention poll on its own, always, when signed in. Reuse the same `TITLE_POLL_MS`.
6. **Live view.** While the check-in view is live and visible, the room count comes from `publish`. Mentions elsewhere and the bell still need their 60 s / provider refreshes. Chat read in the shown room should refetch mentions soon after, because reading it clears the mentions too.
7. **Sign-out.** The hook's cleanup (like the title cleanup at :67-69) must restore the link `href`. `AppShell` unmounts on sign-out, so the effect cleanup restores it. Keep the original href captured on first apply. Next may re-render the icon link on navigation; add the head MutationObserver pattern or re-apply on `count` and pathname changes, as the title does. Avoid creating a second `<link rel="icon">`: mutate the existing one, or if absent create one and remove it on cleanup. Wrap all of it in try/catch so a browser that cannot swap does nothing (criterion 5).
8. **Spec and decisions.** Amend PRE-08 "Browser tab title" bullet and D104 in `docs/spec-v1.md` and `work/decisions.md` per M-140. D74 ("no badges outside the shown room") is also affected for the tab only; note it. Per CLAUDE.md the spec wins, so amend it in the same PR.
9. **Copy and tests.** No new UI copy is needed unless an aria text is added. Add jsdom tests for link swap and restore. Add server tests for the mentions query (retention, unsent, own-message, other-org, other member), and `pnpm test:db` coverage if it touches SQL.

## Risks
- The double-count of the shown room's mentions (see Findings). It needs an explicit rule.
- The new route is a new API surface in `src/app/api/**` (check whether `.github/risk-tiers.yml` lists the chat or API paths as High; I did not verify). `src/lib/security/headers.ts` need not change.
- Hidden-tab bell freshness differs from "60 s refresh" in the criterion (recommendation 4).
- The poll restructure (rec. 5) touches tested code (`unread-title-poll`); update its tests rather than bypass them.
- Safari: favicon swaps may be ignored; the title prefix still works. Chromium caches favicons aggressively, so a cache-busting query (`?v=badge`) on the badge URL helps; the static file with a stable name is fine if the href changes.
- Mentions use `chat_message_mention` rows. A missing index on `(org_id, member_id, message_id)` could be slow on a 60 s poll per user. If one is needed, it is a forward-only migration (R2).
- Size M was already raised by Ming.

## Open questions
1. Does "unread mentions" exclude the shown room, to avoid double counting? (Suggest yes: other rooms only.)
2. Hidden tab: accept that bell items arrive via the member stream only, or change the bell poll?
3. Rooms the viewer can no longer access or that are archived: should their mentions count? (Suggest no.)
4. Does a mention count as read by the same `chat_read.last_read_id` as normal messages? (Matches "after their read state for that room"; assumed yes.)
5. Static `public/icon-badge.svg` (recommended) or canvas, since the ticket allows either?

Files: `src/ui/shell/useTabTitle.ts`, `src/lib/tab-title.ts`, `src/lib/chat/unread-title-poll.ts`, `src/ui/AppShell.tsx`, `src/ui/shell/ShownRoomProvider.tsx`, `src/ui/notifications/NotificationsProvider.tsx`, `src/server/chat/chat.ts`, `src/lib/security/headers.ts`, `src/app/icon.svg`.
