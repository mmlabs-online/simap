## SIM-180 consult (frontend/UI), read-only

### Findings
**Spec (docs/spec-v1.md NTF-02, lines 1335-1384).**
- Banner shows label "What's new", sparkle icon, version chip (when set), title and the first two body lines, with "Show more"/"Show less".
- Closing is stored on the server. If the close write fails, the banner stays hidden in that tab and shows again on the next page load (line 1344).
- Close, publish and withdraw sync at once across tabs of the same browser. Other devices and tabs pick up changes on the next `GET /api/me`, or on visibility change at most every 5 minutes (lines 1349-1352).
- The banner is a region named "What's new" with a heading. It is not `role=alert`, Esc does not close it, and there is no auto-hide.
- Placement is above the page, pushing content down. It sits below dialogs, menus, toasts and snow (z 25) (lines 1364-1369). It is not shown on sign-in or org-picker screens.

**Shell structure.**
- `src/ui/AppShellView.tsx:195-214` is the `<main id="main" class="flex-1 min-h-0 overflow-auto relative">`. Children render only when `session` is set.
- `AppShellView` is presentational and has a `bell` slot prop (line 57). It has no slot for page-top content.
- `src/ui/AppShell.tsx:23-60` (`ShellWithBadge`) wires the shell. Providers are nested in `AppShell` at lines 63-81.
- Sign-in and org-picker screens are rendered by AuthGate, not by AppShellView with a session, so a banner placed inside the `session ?` branch of `main` is automatically absent there.
- Option A: render the banner as the first child inside `<main>` when `session`. This is sticky-free, scrolls with the page, and pushes content down. Check-in's room map is inside `children`, so it is pushed down naturally.
- Option B: a new `banner?: ReactNode` prop, like `bell`, placed above `children` in `main`. It keeps the view presentational and testable. I recommend B.
- z-scale comment at `AppShellView.tsx:19-22` and `snow-z.test.ts` guard the order. An in-flow banner needs no z-index, which satisfies "below snow, dialogs and menus".

**Help button.**
- `src/ui/HelpFab.tsx:21-33` takes `version, pathname, onReport`. It renders pills for version, Credits (Link) and Report (button, lines 92-105).
- The Report entry calls `setOpen(false)` and then `onReport()`. The new entry should follow this pattern, add an `onWhatsNew` prop, and use a new `copy` string. The Fab's own Esc/outside-click handling is unaffected.
- `HelpFab` is rendered at `AppShellView.tsx:216`, so the new prop passes `AppShell` → `AppShellView` → `HelpFab`, like `onReport`.
- Dialog precedent: `src/ui/EntityFormDialog.tsx` (native `<dialog>` with `showModal()` at line 70) and `src/ui/report/ReportDialog.tsx`. `ReportProvider` (`AppShell.tsx:14,30`) is the model for a small provider that exposes `openX()` and owns the dialog. A native `<dialog>` is in the top layer, so it is above the Fab and snow.
- `EntityFormDialog` is form-oriented (submit/cancel). Check whether it can be used read-only. Otherwise write a small `<dialog>` with a close button, `aria-labelledby` on the title, and focus returned to the Fab trigger.

**Data source.**
- `/api/me` is read only by `AuthGate.runCheck` (`src/ui/auth/AuthGate.tsx:326-334`) and by `DevGate`. The result is mapped by `src/lib/identity/flow.ts` (`MeResult.me` lines 52-60, `MeView` ready lines 64-72, `viewForMe` lines 91-99). It is stored in `Session` (`src/lib/session.ts:10-13`, built at `AuthGate.tsx:256-264` and `DevGate.tsx:134`).
- `announcement` is not in any of these yet. 179.1 adds it to the server route only.
- The gate re-reads `/api/me` on `check()` (permission refresh, org switch), which sets `checking` and remounts the shell on a new generation (comment at `AuthGate.tsx:252`). A banner seeded from `session.announcement` therefore resets itself on these events. That is correct for "next GET /api/me read".
- For the visibility re-read, the banner cannot rely on the session, which is static between gate checks. It needs its own fetch of `GET /api/me` through `useApiFetch`. This is the same approach as `SeasonController` (`src/ui/shell/SeasonController.tsx:30-46`), which calls `apiFetch("/api/org/settings")`.
- `apiFetch` re-sends once on 401/403 (R7 note). A GET is safe for that.

**Reusable precedent for sync and visibility.**
- `src/ui/shell/season-sync.ts:31-86` is a deps-injected factory with a visibility re-check, an abort, a 5-minute `recheckDue` (`src/lib/season.ts:47,193`), a `storage` event listener, and a same-tab custom event. It is unit-tested with fakes (`season-sync.test.ts`). Copy this shape for the announcement sync.
- `BroadcastChannel` is used in only one place (`src/ui/auth/authChannel.ts`, with an injectable `EndpointLike` and a message validator). The season feature uses the `storage` event.
- The `storage` event never fires in the originating tab, but React state handles that tab. Season also dispatches a same-tab window event for that.

**Other pieces.**
- Icon `auto_awesome` is already in the icon subset (`src/lib/icons.ts:10`), so no font change is needed. The `Icon` component is decorative by default (`src/ui/Icon.tsx`).
- `shellCopy.help` is at `src/ui/copy/shell.ts:44-51`. The new copy goes in `src/ui/copy/announcements.ts` (new file) per the ticket and D36. The help entry label can live there too.
- The `src/ui/shell/` directory is the right home for `AnnouncementBanner.tsx`, the sync module, a pure `formatAnnouncementBody` and a provider.

### Recommendations
1. **Pure formatter in `src/lib` (tests per ticket).** Put `parseAnnouncementBody(body): Block[]` in `src/lib/announcements/format.ts`. It returns paragraphs, list items and link segments, and never produces HTML. React renders text nodes only; do not use `dangerouslySetInnerHTML`.
   - URL regex: `https://` only, with trailing punctuation (`.,)`) trimmed.
   - Links get `target="_blank" rel="noopener noreferrer"`. Add `referrerPolicy="no-referrer"` too.
   - Also add `noreferrer`; the spec says "no referrer".
   - Consecutive "- " lines group into one `<ul>`.
   - Test: `<script>`, a `javascript:` URL (must stay text), `http://` (text), a URL in a list item, CRLF.
2. **Collapsed text: "first two body lines".** Clamp by lines of the body (split on `\n`), not by CSS line-clamp. A very long first line still wraps. Use CSS `line-clamp` as a second guard, as the spec says "about four text lines high". Pick one and test. The "Show more" button should only render when the body exceeds the collapsed view (more than 2 lines, or a clamped long line). A pure `needsExpand(body)` is easy to test.
3. **State: a provider/hook `useAnnouncement()`.**
   - Hold `current: MemberAnnouncement | null` and the set of locally closed ids.
   - Seed from `session.announcement` (add the optional `announcement` to `MeResult.me`, `MeView` ready, `Session`, `AuthGate:256` and `DevGate:134`).
   - Mount it in `AppShell.tsx`, e.g. near `ReportProvider`, so the banner and the help dialog share state.
   - The visibility re-fetch (Season-style `createAnnouncementSync`) reads `/api/me` and takes only `.announcement`. Any parse failure keeps the current state.
   - Visible = `current !== null && !current.closed && !locallyClosed.has(current.id)`.
   - This also fits the unit test "show/hide logic from current + close state".
4. **Close flow.** On click, optimistically hide, post to the other tabs, and `POST /api/announcements/{id}/close`.
   - If the POST fails, keep it hidden and do not revert (spec line 1344). Do not retry in a loop.
   - Do not call the cross-tab message before the POST; either order is fine, but the hide must be immediate.
   - Closing is idempotent, so `apiFetch`'s re-send is safe.
   - Treat 204 and 404 as done.
5. **Cross-tab: choose BroadcastChannel, or `storage` as in season.** Decide at PLAN.
   - `storage` is already proven in this repo (season) and works without a channel object. It needs a key such as `simap.announcement.<orgId>` holding `{type:"closed"|"published"|"withdrawn", id|null, at}`.
   - Make writes unique (include a timestamp or nonce), because the `storage` event fires only when the value changes.
   - Use `localStorage` only to broadcast. It must not be the source of truth for close state, since close is server-side.
   - A publish or withdraw by the Admin tab (SIM-181) needs a hook for the same message. Export a `publishAnnouncementEvent(orgId, state)` helper modelled on `src/ui/shell/publishSeason.ts` and `SEASON_PUBLISH_EVENT`, so SIM-181 can call it after a publish or withdraw. Document that in the plan.
   - If BroadcastChannel is chosen, follow `authChannel.ts` (an injectable endpoint and a validating parser).
   - Validate incoming messages in either case: ids must be canonical UUIDs, and the org must match.
6. **Org and account scoping on the broadcast.** The key and message carry `orgId`, so org A's close never hides org B's banner (R6 spirit, AUT-06 org switch).
   - Another account signed in on the same browser has the same origin storage. The message should carry only the announcement id, and a tab that receives "closed(id)" hides only if `current.id === id`. A different account on the same browser (same org, so same announcement id) would also be hidden. This is a minor mismatch; it matches the spec wording "tabs of the same browser", but flag it in the plan.
   - A cheap guard is to include the account id; the auth channel already carries a non-secret `accountId` (`authChannel.ts:8`).
7. **Help entry.** Add the `onWhatsNew` prop and an entry with an `auto_awesome` chip. Wire it to a provider `openWhatsNew()`.
   - The dialog uses the shared `current` state, not just the unclosed one. It shows the title, the full body and the version chip.
   - With none, it shows "Nothing new right now".
   - It does not call the close endpoint.
   - The Fab entry should always be enabled, unlike the Report entry. Show the dialog empty state rather than disabling.
   - If the visibility refresh has not run recently, optionally refresh on open (a cheap GET). This is optional; the ticket does not ask for it.
8. **A11y.**
   - Banner: `<section aria-labelledby={headingId}>` (or `role="region"` with `aria-label`). The accessible name must be exactly "What's new" (`aria-label` on the region, with the title as an `<h2>`). Use `aria-labelledby` pointing at the label text rather than the title; otherwise the region would be named after the title.
   - Heading level: the page's `<h1>` lives in `children`, so use `h2` for the title and check that no page expects the first heading in `main` to be an `h1`.
   - "Show more" is a `<button aria-expanded aria-controls>`.
   - The close button is `IconButton` with label "Close What's new" (check `src/ui/Button.tsx` for the IconButton focus ring and tap size).
   - No `Esc` handler on the banner.
   - Do not use `role=alert` or `aria-live`.
   - At 320px reflow: use `min-w-0`, `break-words` and wrap. Long URLs need `overflow-wrap:anywhere`.
   - Info tokens: use the existing `bg-info/...` and `text-info` token classes used in HelpFab (line 88). Check 4.5:1 for text in dark and season palettes. Body text should use `text-text-primary` on the tint, not `text-info`, to be safe.
   - Dialog: `aria-labelledby` on the title, focus restored to the Fab trigger on close.
9. **Layer rules (R1).** All new code goes in `src/ui/**` and `src/lib/**`. Import types from `@/lib/announcements/types` (SIM-179 DTOs, lib layer). Do not import from `@/server/**`. Run `pnpm check:layers`.
10. **Tests.**
    - Pure formatter, `needsExpand`, and the visibility decision.
    - A sync factory test with fakes (storage and visibility), copying `season-sync.test.ts`.
    - A banner render test (renders as plain text; `aria-expanded`; close name; no `alert` role).
    - `HelpFab` test with the new entry (see the existing HelpFab test for the pattern, `initialOpen` prop).
    - `AppShellView` test: the banner slot renders only with a session.
    - `viewForMe` test: `announcement` passes through, and a missing field is `null`.

### Risks
- **Hard dependency on 179.1.** `/api/me` has no `announcement` field yet. The ticket must not start building before 179.1 merges, or it must code against the contract at `work/tickets/SIM-179/plan.md:154-162`: `MemberAnnouncement = {id, title, versionLabel, body, publishedAt, closed}` or `null`, and close is `POST /api/announcements/[id]/close` → 204.
- **`announcement` read is best-effort on the server.** A read failure gives `null`. A visibility re-fetch that gets `null` because of a transient server error would hide the banner, which is wrong. The contract does not distinguish "none" from "failed". Mitigation: only treat `null` as withdrawn when it comes from a 200; accept the small false-hide risk; flag it for 179.1 (e.g. a distinct marker).
- **Session shape change.** Adding `announcement` to the `MeView`, `Session` and both gates touches AuthGate and DevGate (auth-sensitive files). The change is small and optional-typed.
- **Banner state vs. generation remount.** A permission refresh remounts the shell and re-seeds from `/api/me`. The re-seed has a race with an unfinished close POST. The re-seeded `/api/me` could show the old unclosed state if the close hasn't committed. Rare.
- **Same-browser, different-account** broadcast (see item 6).
- **Layout.** Putting the banner inside `<main>` (scrolling container with `overflow-auto`) means it scrolls away with the page. This matches "pushes content down (no overlay)". Check the check-in view: the room map may use `h-full` or `100dvh`. A banner above it could create a double scroll, or clip the map. Verify against `src/app/**` check-in page (not read here).
- The spec sets "at most about four text lines" collapsed. The chip, title and label add lines at 320px. Verify visually.
- `EntityFormDialog` may not fit a read-only dialog; a second dialog implementation is more code.

### Open questions
1. `BroadcastChannel` vs `storage` for sync (ticket says settle at PLAN). I recommend `storage` plus a same-tab event helper, for consistency with season, which SIM-181 can reuse.
2. Should the help dialog refresh from the server on open, or only use the cached state?
3. Does the check-in page layout (map height) work with a banner above it? Needs a look at the check-in page component.
4. For 179.1: can the `/api/me` announcement distinguish "none" from "read failed", so the visibility re-read does not hide a banner on a transient failure?
5. A different account in the same browser: should the broadcast carry the account id (item 6)?

### Evidence files
- /home/user/simap-wt180/work/tickets/SIM-180/ticket.md
- /home/user/simap-wt180/work/tickets/SIM-179/plan.md:133-162
- /home/user/simap-wt180/docs/spec-v1.md:1282-1384
- /home/user/simap-wt180/src/ui/AppShell.tsx:23-81
- /home/user/simap-wt180/src/ui/AppShellView.tsx:19-22,195-216
- /home/user/simap-wt180/src/ui/HelpFab.tsx:21-33,92-105
- /home/user/simap-wt180/src/ui/shell/season-sync.ts:31-86
- /home/user/simap-wt180/src/ui/shell/SeasonController.tsx:30-46
- /home/user/simap-wt180/src/ui/auth/AuthGate.tsx:252-264,326-334
- /home/user/simap-wt180/src/lib/identity/flow.ts:52-99
- /home/user/simap-wt180/src/lib/session.ts:10-13
- /home/user/simap-wt180/src/ui/auth/authChannel.ts
- /home/user/simap-wt180/src/ui/EntityFormDialog.tsx:66-70
- /home/user/simap-wt180/src/lib/icons.ts:10
