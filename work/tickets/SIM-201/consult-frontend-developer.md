## Findings

**Detection**
- Balance re-read (BUG-024): `src/ui/points/useOwnBalance.ts` has one effect keyed on `[api, signedIn, gateOn, orgId, pathname]`. It calls `api.me()`, and `balanceFromResult` (in `own-balance-state.ts`) turns the result into `spend`. The hook returns a bare `number | null` and keeps no "previous value". It is called once, in `ShellWithBadge` in `src/ui/AppShell.tsx` (line 36), and the value goes to `AppShellView` as `cookieBalance`. Provider order is PointsGateProvider > OwnPhoto > RequestBadge > HandoffBadge > Notifications > Report > Announcements > ShownRoom > ShellWithBadge. So a celebration host rendered inside `ShellWithBadge` can use `useAnnouncements()`, `usePointsGate()`, `useSession()` and `useApiFetch()`.
- Gap in the spec rule "rose vs the value the tab last saw": the hook does not expose the prior value. Also, `spend` is the spend balance, so a credit that arrives together with a lounge spend may not raise it. The spec accepts this, because the next check reads history from the marker.
- What's new (NTF-02): `AnnouncementsProvider.tsx` computes `popupId` once with `useState(() => announcementPopupId(...))`, so it opens on mount only. The dialog is open when `dialogOpen || popupOpen`, where `popupOpen = isAnnouncementPopupOpen(state, popupId)` (`src/lib/announcements/member-state.ts`). `useAnnouncements()` exposes only `{current, visible, close, openWhatsNew, announceChanged}`. It does not expose `popupOpen` or `dialogOpen`.
  - To order the celebration after What's new, add a field to the context (for example `whatsNewOpen: boolean = dialogOpen || popupOpen`). The default context value in the file must be updated as well.
  - What's new uses a native `<dialog>` with `showModal()`.
- Own history API: `GET /api/points/me/history`, wrapped as `createPointsMemberApi(...).myHistory(before?)` in `src/ui/points/points-member-api.ts`.
  - **`myHistory` always sends `limit=POINTS_PAGE_DEFAULT` (20), not 50.** OQ-214 and PTS-14 say "up to 50 rows". `POINTS_PAGE_MAX` is 50 (`src/lib/points/history.ts`). The `query()` helper and `myHistory` need an optional limit parameter. That is a UI-layer change only, with no server change.
  - Item type `PointsHistoryItem`: `id` (uuid string), `amount`, `source`, `reason` (string or null), `date` (UTC+7 `YYYY-MM-DD`), `createdAt` (null for `checkin` and `checkin_early`), `actor` (null for the system, otherwise `{displayName: string | null}`), `reverses`, `reversed`, `earnMonth`.
  - The ticket question on sender and author is answered. Kudos sender, grant author and mission approver are all in `actor.displayName`. `entryLabel` already gives "Cookie from X" for kudos. `granterText` gives "From X" for grant and mission, and a `null` name means an admin (`pointsCopy.history.fromAdmin`). Reason is in `reason`. Reuse `sourceLabel` for the labels of device return, profile and mission.
  - **Id ordering:** ids are uuids, so they have no numeric order. The server orders by `created_at desc, id desc` (`src/server/points/history.ts`), and the cursor is the last id. "Newer than the marker" can therefore only mean the items that come before the marker id in the newest-first array. Never compare ids or `createdAt` (it is null for check-in rows). If the marker id is not in the page, treat it as a long absence (OQ-214 default: celebrate the page rows, then move the marker to the newest row).
  - `reversed` and `reverses` give "already reversed when read is skipped". A `reversal` row is negative and is dropped anyway. The `music_refund` source is positive and must be excluded explicitly (OQ-212). Qualifying set: `checkin`, `checkin_early`, `device_return_on_time`, `profile_complete`, `kudos`, `grant`, `mission`, with `amount > 0 && !reversed`. In `sources.ts`, `EARNING_SOURCES` is the same list plus `reversal`. It is not a good filter on its own, so define an explicit celebrated list in the new module.
  - `date` is the work date for check-in rows. Compare it to today in UTC+7 with `workDateUtc7` (`src/lib/presence/work-date`) for the "on 10 Dec" wording. `formatPointsDate` is `d Mon yyyy`, so a new short form is needed for "10 Dec".
  - Settings for the early cutoff: `myApi.settings()` returns `PointsPublicSettings`. I did not check the cutoff field name. Fall back to "checked in early" when unknown.
- Own check-in success: `src/ui/checkin/useCheckinFlow.ts`, function `checkIn(roomId)` (line 76). On `r.ok` it calls `myPresence.apply(r.value)` and `checkInOutcome(r).close` dispatches `"checkedIn"` to close the popup. This is the single own-check-in call site. There is no existing event or context from there to the shell.
  - The check-in view is a page below the shell, so the trigger needs a small shared channel. Options: a context in the celebration provider (`notifyOwnCheckIn()`), or a `CustomEvent` on `window`.
  - Call it after `r.ok`, and run the check once the control has closed. The spec says "as soon as the check-in control has closed", so the check needs to be gated while the check-in popup `<dialog>` is open.
  - A check-in by someone else is not covered (the next navigation picks it up).

**Storage**
- Existing localStorage keys:
  - `simap.theme`, `simap.sidebar`, `simap.push-hint-dismissed`
  - `simap.music-volume`, `simap.music-listening`
  - `simap.season:`, `simap.season.last`, `simap.effects:` (prefixes with `:`)
  - `mm_account_id`, `mm_org_id:<accountId>`, defined in `src/lib/identity/device-keys.ts`
- Suggested key: `simap.cookie-celebrated:<sub lowercase>:<orgId lowercase>`. This follows the `simap.` prefix with a `:` suffix. Existing readers wrap every access in try/catch and fetch the `localStorage` global inside the try. See `src/ui/auth/orgId.ts` and `src/lib/push/hint.ts`, which take a `() => Storage` getter so they can be tested.
- `sub` source: the shell uses `getAuthRuntime().store.accountId() ?? (session?.devToken ? "dev" : null)` (AnnouncementsProvider line 67). Reuse that expression so dev mode works.
- The marker must report "storage unavailable" separately from "no marker". A failed read or write means the celebration never opens (spec). So the marker module should return a tri-state (`unavailable | none | id`), not `null` for both. A write-then-read probe is the safe way to confirm that storage works.
- Multi-tab (OQ-215): the marker is written when the pop-up opens, so a second tab will find it moved. For safety, re-read the marker right before opening, because the first read may be stale.

**Structure**
- Pure module `src/lib/points/celebration.ts`. Rules: no `server-only`, imports only lib. It should export:
  - `selectCelebration({items, marker, today, earlyCutoff})` returning `{kind: "none" | "silent-move" | "celebrate", newestId, total, lines, more}`
  - the first-use rule (marker `none` → set to `items[0]?.id` with no pop-up; empty history → leave empty)
  - the check-in pair grouping by same `date`
  - the cap of 4 lines plus `more` count
  - Lines hold raw data (source, amount, name, reason, date, `isToday`). The strings and the `cookies()` / `signedCookies()` wording stay in the UI via `src/ui/copy/cookie-celebration.ts` and `src/ui/copy/cookies.ts`. Keep copy out of lib.
  - Reuse note: `src/lib/points/history.ts` imports `workDateUtc7`, which is fine for lib.
- UI structure, under `src/ui/points/` (the shell folder has no points code today):
  - `celebration-marker.ts`: storage get/set with injected storage
  - `celebration-gate.ts`: a pure function `canOpenCelebration({visible, dialogOpen, editableFocused, whatsNewOpen, pointsOn})`
  - `useCookieCelebration.ts`: orchestration hook
  - `CookieCelebrationDialog.tsx`: the dialog, plus `CookieRain.tsx` for the scene
  - `CookieCelebrationProvider.tsx`: the provider and the own-check-in channel
  - Render the provider's dialog inside `ShellWithBadge`, or just inside `AnnouncementsProvider`.
- Gate checks (all computed at the moment of opening, polled or event-driven):
  - Visible tab: `document.visibilityState === "visible"` and a `visibilitychange` listener to retry.
  - Any dialog open: `document.querySelector("dialog[open]")` (covers What's new, check-in popup and native modal dialogs). Also read `whatsNewOpen` from the context. A `MutationObserver` on the `open` attribute, or a short poll, is needed for "waits until the dialog closes". There is no existing shared registry of open dialogs.
  - Focused field: `document.activeElement` matches `input, textarea, select, [contenteditable]`, excluding non-text inputs if wanted. Add a `focusout` listener to retry.
  - The pending result lives in a ref or state, and retries happen on `visibilitychange`, `focusout`, dialog close, and the next pathname change.
- Dialog: copy the `WhatsNewDialog` pattern. It uses a native `<dialog>` with `showModal()`, `onCancel` for Esc, `aria-labelledby` on the title heading, and the `popin` animation. Do not use `role=alert`. Initial focus on "Yay!". The × button needs an `aria-label`. Layout `w-[calc(100%-…)] max-w-md` works at 390 px.
- Reduced motion: reuse `useReducedMotion` in `src/ui/roomlayout/useReducedMotion.ts` (SSR-safe, `useSyncExternalStore`). Gate the rain and the pop animation on it, and also check `src/app/globals.css` for the existing `popin` rule.
- Pixel scene reference: `src/ui/announcements/OfficeScene.tsx` and `officeScene.ts`. Cookie sprite: `sprites:cookie` writes `public/sprites/cookie.png`.

**Tests**
- Vitest `environment: "node"`, no jsdom or happy-dom. Component tests use `renderToStaticMarkup` (for example `WhatsNewDialog.test.tsx`), so only static markup and pure functions are testable. There is no click, focus or effect testing.
- Testable: the selection module (all cases from the ticket), marker storage with an in-memory fake `Storage` (including throwing), the gate function, copy builders, the dialog's static markup (role, label, reduced-motion class absent, "and N more", "See history" href) and the check-in channel as a plain function.
- Not testable here: real focus and dialog gating, tab visibility, Esc, focus restore. Those go to the manual list. The hook's effect logic must therefore be pushed into pure reducers or functions to be testable.
- Add `useReducedMotion` as a prop of the view so the static render can test both states.
- Run `pnpm check:layers`. `src/lib/points/celebration.ts` may only import lib, and the UI imports it via `@/`.

**Size**
- M is plausible but at the top end. The ticket itself offers the split, and I recommend it. Two parts, with the pure module and the thing a user sees kept apart:
  - (a) `selectCelebration`, marker storage, copy, `myHistory` limit parameter, gate function, tests. It has no visible behaviour and is easy to review.
  - (b) dialog + scene + provider + triggers (mount, balance rose, own check-in) + What's new ordering + manual testing. This part carries the risk.
- If it stays as one ticket, size it as M with a note that triggers are the largest piece.

## Recommendations
- Detection (AC: first check-in pair, kudos while away, at most once):
  1. Add an optional `limit` to `myHistory` (default 50 for this use).
  2. Build "newer than marker" from array position.
  3. Track the last balance in the celebration hook by passing it to the hook from `ShellWithBadge` (`cookieBalance`), not by changing `useOwnBalance`'s return type. Compare the previous non-null value for the same org. After an org change, reset the stored value so the first read is not seen as "rose".
  4. Run the mount check when `gateOn`, signed in, and a member row exists. For a D86 super-admin, `/api/points/me` and history may fail or be empty. Treat errors as "do nothing and do not move the marker".
- What's new first (AC): extend `AnnouncementsContextValue` with `whatsNewOpen`. The celebration host waits on it and retries when it turns false. When the What's new popup and a celebration are both due, the celebration must not open until What's new closes (also stop it opening between the two).
- Marker move when the dialog opens, written only after the open succeeds (OQ-215). Move silently when nothing qualifies, except when storage is unavailable. Do not move it while the history read failed.
- Own check-in: add a callback in `useCheckinFlow.checkIn` after `r.ok` (via the celebration context, optional so existing tests with no provider keep working; the default context value should be a no-op, like the other contexts here). On call, re-read the balance and history, then wait for the check-in dialog to close through the gate.
- Show no check-in time anywhere (`createdAt` is null for those rows; use only `date`).
- Points off: the provider does nothing when `usePointsGate().on` is false (AC).
- Never stacked: keep one pending-result ref. While the pop-up is open, ignore new checks. Credits that arrive meanwhile are found by the next check from the new marker.

## Risks
- Page size mismatch: `myHistory` sends 20, spec wants 50. Without the parameter, a long absence would celebrate fewer rows than the spec says.
- Id ordering: uuids. Any code that sorts or compares ids is wrong. Order comes only from the API.
- `spend` can fall while a credit arrives (spend and credit between two navigations). The balance trigger can miss it until the next rise or load. This is in the spec, so only note it in the PR.
- Dialog detection by `dialog[open]` also matches non-modal dialogs and the celebration's own dialog. Handle both, and make sure a stray `<dialog open>` of other widgets (for example the chat or help pill, if any use non-modal) does not block the celebration forever.
- Race on first use: if mount check and balance check run together, two history reads could both see "no marker". Serialise the checks (one in-flight guard) and re-read the marker after the fetch.
- Two tabs reading the marker at the same moment can both open. The spec accepts this, and re-reading the marker immediately before opening narrows the window.
- The own-check-in event crosses the check-in page and the shell. If the provider is missing in a test or route, the no-op default avoids a crash.
- `src/app/globals.css` `popin` and any new rain keyframes must respect `prefers-reduced-motion` in CSS as well as in JS.
- R1 and R6: UI must not import `src/server/**`. The API calls stay through `apiFetch`. No cross-org reads (the history is per org with the token's org).
- Dev/token case: `accountId()` can be null for the dev token, so the `"dev"` fallback matters. If both are null, skip (no marker).

## Open questions
1. Does the ticket want the check on org switch to rely on provider remount? NTF-02 treats org switch as a remount (the `[orgId]` effect). I did not verify how the shell handles org switch. Confirm the celebration hook resets its "last balance" and in-flight state when `session.orgId` changes.
2. Which field of `PointsPublicSettings` holds the early cutoff time (for "before 09:00")? I did not read `src/lib/points/settings.ts`. The plan should name it and say what to show when `checkin_early` is disabled or the settings read fails.
3. Split decision for Ming: one M ticket or (a)/(b)? I recommend (a)/(b).
4. Should "See history" link to My Portal → Cookies with a `?tab=` style URL? I did not find the route for the Cookies tab. The plan should confirm the route and tab id in `src/ui/portal`.
5. Dialog presence detection: is `dialog[open]` plus `whatsNewOpen` acceptable, or does Ming want a shared "modal open" registry? The first is smaller and needs no changes in other dialogs.

Files read: `/home/user/simap/work/tickets/SIM-201/ticket.md`, `/home/user/simap/docs/spec-v1.md` (PTS-14, OQ-212 to OQ-215, SHL-01), `/home/user/simap/src/ui/AppShell.tsx`, `/home/user/simap/src/ui/points/useOwnBalance.ts`, `/home/user/simap/src/ui/points/points-member-api.ts`, `/home/user/simap/src/ui/points/history-format.ts`, `/home/user/simap/src/lib/points/history.ts`, `/home/user/simap/src/lib/points/sources.ts`, `/home/user/simap/src/ui/announcements/AnnouncementsProvider.tsx`, `/home/user/simap/src/ui/announcements/WhatsNewDialog.tsx`, `/home/user/simap/src/lib/announcements/member-state.ts`, `/home/user/simap/src/ui/checkin/useCheckinFlow.ts`, `/home/user/simap/src/ui/auth/orgId.ts`, `/home/user/simap/src/ui/roomlayout/useReducedMotion.ts`, `/home/user/simap/vitest.config.ts`. I did not open `docs/art/mockups/cookie-celebration.html`.
