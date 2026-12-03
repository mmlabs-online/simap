# Consult — ux-architect (SIM-102.3)

**Findings**
- `RoomChat` (`src/ui/checkin/RoomChat.tsx`) is pure. It has early returns for `loading` and `error`, then a `flex-col gap-2` wrapper: optional stale `<p role="status">`, the scroll region (`min-h-48 max-h-[60dvh]`, `lg:flex-1`), the "new messages" button, an sr-only status `<p>`, then `{composer}`. It has no `hint` slot yet.
- `CheckinPage.tsx:335-363` builds `<RoomChat … composer={…}/>` inline, so adding `hint={<PushChatHint/>}` there is a one-line change.
- `usePushOptIn` (`src/ui/push/usePushOptIn.ts`) already gives `status` (`PushStatus`) and fetches the key and resyncs on mount. Mounting it in the chat panel means one extra `GET` of the key per check-in page load. `status` starts as "checking" until key, env and subscription are known.
- The Profile URL is `/portal?tab=profile`, and `portalTabHref("/portal","profile")` produces it (`portal-state.ts:22`). Use the helper or the same string, not a hard-coded copy.
- `pushCopy` has no hint strings yet.

**Recommendations**
1. **Placement.** Add `hint?: ReactNode` to `RoomChat` and render it between the scroll region and the composer: after the "new messages" button and sr-only status, before `{composer}`. The hint then stays out of the message scroll, the history, and the stale and error states. Because the `loading` and `error` early returns skip it, it appears only when the chat is ready. Do not put it above the list. It would push messages down on a small screen and compete with the stale banner. Render it only in the `ready` branch.
2. **Component.** Add `src/ui/push/PushChatHint.tsx` (a container using `usePushOptIn`) and `PushChatHintView.tsx` (pure, testable, like `PushCardView`). Show it only when `status === "off"` and the flag is not set. Keep the "checking" state hidden so there is no flash. Render nothing, with no layout shift, for every other status.
   - `denied`, `unsupported`, `server_off`, `key_error`: hidden. That covers the ticket AC.
   - `ios_home_screen`: hidden. The hint would send a Safari-tab user to a card that can only say "add to Home Screen", which is a dead end. Consider a later follow-up if Ming wants it.
3. **Wording** (draft for `pushCopy.hint`):
   - Text: "Get a notification when someone mentions you in a chat. You can turn it on in your profile."
   - Link: "Open profile"
   - Dismiss button: aria-label "Dismiss", with a visible "×" or "Not now".
   Keep the hint to one short line plus two actions.
4. **Dismiss and link.**
   - The dismiss button sets `localStorage["simap.push-hint-dismissed"]="1"` and hides the hint at once through local React state.
   - The link is a `next/link` to `/portal?tab=profile`. Its `onClick` sets the flag and then navigates normally. Do not `preventDefault`. Wrap every `localStorage` call in try/catch (see 6).
   - Opening the Profile tab does not auto-dismiss. Only the link or the button does. If the user turns push on, the status stops being `off`, so the hint disappears anyway.
   - Never dismiss on mount or on render, because Strict Mode double-invokes effects.
5. **A11y and mobile.**
   - Use `<aside aria-label="Push notifications tip">` or a plain `div`. Do not use `role="alert"` or `role="status"`. A one-time static tip should not interrupt a screen reader or fight the existing polite chat region.
   - Both controls need at least a 44px touch target.
   - The dismiss button gets a visible focus ring and an aria-label.
   - Lay it out as `flex flex-wrap items-center gap-2`, so the text, link and dismiss wrap on narrow screens.
   - Use token colours (`bg-tile`/`border-border`) so light and dark both work.
   - Keep it compact so the composer stays on screen above the soft keyboard. It sits outside the scroll region, so it takes height from the list (`min-h-48` still holds).
   - When the dismiss button removes the hint, focus falls to `body`. Move focus to the composer input or the chat region, or at least do not leave it lost.
6. **Storage safety.** Put the read and write in a pure helper, e.g. `src/lib/push/hint.ts` (`readHintDismissed(storage)`, `dismissHint(storage)`), with injected storage and try/catch. If `localStorage` throws, the hint still shows once per page view and the dismiss still hides it for the session through local state. Chat must never break. The unit test should cover a throwing getter and a throwing `setItem`.
7. **Suppress rule: user-facing edge cases to handle or document.**
   - Two windows: if either one is visible and shows that room's chat, suppress. The worker must iterate all clients, answer once, and stop at the first confirming reply. Use one shared 300 ms deadline for all clients, not 300 ms each.
   - Visible but a different room, or the Who's here tab: show the push.
   - A visible tab whose window is not focused (a second monitor, or a split screen) counts as visible and suppresses the push. This matches D106, but it can hide a mention if the user is not actually looking. Document it. Do not add a `document.hasFocus()` check unless Ming asks. It would reduce silent pushes in the focused-elsewhere case but adds browser variance.
   - Scrolled up: the user is in the chat and a new message is below the fold. The "new messages" button already covers this. Suppression is still right.
   - Presence reports `chatOpen` from the `tab` state. Make sure the signed-out and loading states report `chatOpen:false`, so a pre-login tab never suppresses.
   - Org switch or a room-switcher change must update the reported `roomId` immediately (hook deps), or a stale reply could suppress a mention for a different room.
   - Reply validation: `roomId` must be an `isRoomId` string and the booleans must be strictly `true`. Anything else means show.
   - The mention message already appears in the visible chat through polling, but polling lags. So a suppressed push relies on the poll or visibility catch-up. Check that `useChatPoll` refreshes promptly when the tab is visible.
8. **Tests.** Cover `RoomChat` with and without `hint`, and the hint view in the off, dismissed, denied, unsupported and checking states. Cover the throwing-storage case. Leave the existing `sw.js` no-`fetch` guard untouched.

**Risks**
- Browsers penalise a push that shows nothing: Chrome shows a generic "site updated in the background" notice, and Firefox and Safari can revoke the subscription after repeated silent pushes. Suppress only on a confirmed visible plus same-room plus chat-open reply. The timeout means show. Test this by hand on Firefox and on iOS Home Screen, where a visible-room mention is the likely trigger.
- The `MessageChannel` reply path can fail if the page is frozen or bfcache'd, in which case the push shows. That is the safe direction.
- The hint mounts `usePushOptIn` in the check-in page. That adds one key fetch plus a resync call per load, even for members who dismissed the hint. To avoid it, check the dismissed flag first and skip mounting the hook, or accept the one extra call. I recommend checking the flag first.
- `usePushOptIn` is a per-instance hook. The Profile card and the hint have separate state, so after a user turns push on in Profile, the hint's state is only refreshed on the next mount. That is fine because it is a different page.
- A shared flag name across users on one browser is acceptable (per-browser). It is not per-member, so a second member on the same browser never sees the hint. Note it.

**Open questions**
1. For `ios_home_screen` status, should the hint stay hidden (my recommendation) or show an iOS variant?
2. Should the hint appear in the first session ever, or only after the member has opened chat N times? I recommend showing it immediately, as the ticket says.
3. Should the link dismiss on click (the ticket's reading) or only when Profile actually loads? I recommend on click.
4. Per-browser flag versus per-member: accept per-browser?
5. Should `document.hasFocus()` be part of the suppress rule? Keep it out unless Ming wants it (see 7).
