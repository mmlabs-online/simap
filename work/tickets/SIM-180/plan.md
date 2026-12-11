Status: READY

# Plan — SIM-180: What's new banner in the shell and help-button entry

## Scope summary
Source: `docs/spec-v1.md` NTF-02, lines 1335–1384. Decision D176 (NTF-02 in scope; one current announcement per org; closes keyed per org, `sub` and announcement).

- 1336–1340: "From then on it shows on every signed-in page, after reloads, new sign-ins and on other devices, until the member closes it; it is never hidden just because it was displayed (OQ-166). Closing is stored on the server per (org, account `sub`, announcement)".
- 1341–1344: "Closing it hides it at once in that tab and in the member's other open tabs of the same browser … Close is idempotent (`apiFetch` may re-send, R7) … If the write fails, the banner stays hidden in that tab and shows again on the next page load."
- 1345–1347: "every publish creates a new announcement with a new id … the new announcement has no closes yet and shows to everyone in the org".
- 1349–1352 (OQ-168, SHL-04 OQ-105 rule): "A tab that is already open picks up a new or withdrawn announcement on its next `GET /api/me` read (page load, token or permission refresh) or when it becomes visible again (checked at most about every 5 minutes) … Other tabs of the same browser follow a publish, withdraw or close at once."
- 1353–1354: "the neutral `info` status colours plus a sparkle icon and the visible label "What's new", so it is never shown by colour alone".
- 1355–1357: "the label, the version chip (when set), the title and the first two lines of the body; a "Show more" button expands the full body in place (and "Show less" collapses it) … Expanding does not count as closing."
- 1358–1361 (OQ-174): "the floating help button (SYS-05 …) gets a "What's new" entry that opens the org's current announcement in a dialog at any time, also after it was closed. Opening it there changes no close state. With no current announcement the entry shows "Nothing new right now"."
- 1364–1369 (SHL-01): "a full-width strip at the top of the main content area, below the header and beside the nav rail, on every signed-in page (including the check-in view, where it sits above the room map and pushes it down; it never covers the map) … It pushes content down (no overlay) and stays below dialogs, menus, popovers, toasts and the SHL-06 snow layer order. Collapsed it is at most about four text lines high; text wraps; the banner has a close button on the right … not shown on the sign-in, sign-up, password-reset or org-picker screens."
- 1370–1371: page-level banners such as DEV-10 stay inside their page; "the announcement is above the page header".
- 1374–1378 (Accessibility): "a landmark region named "What's new" whose title is a heading. It is not announced as an `alert` … "Show more" is a real button with `aria-expanded`. The close button is a real button with the accessible name "Close What's new", reachable by keyboard, with a visible focus ring; Esc does not close it … No auto-hide timer. Text meets 4.5:1 contrast … reflows at 320 CSS px and 200 % zoom."
- 1320–1321 (body format, shared with SIM-181): "line breaks are kept, a line starting with "- " shows as a list item, and `https://` URLs show as links that open in a new tab with no referrer."
- 1380–1384 (not in scope): no bell item, no list of earlier announcements, and no realtime push.
- HTTP contract: SIM-179.1 plan, *API contract* (see Assumptions).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | With a current, unclosed announcement the banner shows at the top of the content area on every signed-in page. On check-in it sits above the room map and pushes it down. It is not on sign-in or org-picker screens, and it survives reloads (re-read from `/api/me`). | `AppShellView.test.tsx`: "renders the banner slot first inside main, before children, only with a session" and "no banner slot when signed out". `member-state.test.ts`: "a fresh read with closed:false is visible", "closed:true is hidden". Diff review: `main` gains `flex flex-col`, and `CheckinView.tsx:91` changes `lg:h-full` to `lg:flex-1`. `flow.test.ts`: "readMeResult passes announcement through". Layout checked by Ming (below). |
| 2 | Closing hides the banner at once in that tab and in other tabs of the same browser, and it does not show again for that announcement. A newly published announcement shows again. | `member-state.test.ts`: "local close hides; a later read of the same id with closed:false stays hidden in this tab" and "a read with a new id is visible again". `announcement-sync.test.ts`: "closed message from same account and org calls onClosed", "other account or org is ignored", "changed message forces a re-read even inside 5 minutes". `announcement-channel.test.ts`: validator cases. Cross-tab behaviour is checked by Ming in a browser. |
| 3 | "Show more" expands the full body in place and does not count as closing. Text renders as plain text (no HTML injection), "- " lines render as list items, and `https://` URLs render as links. | `format-body.test.ts` (all cases below). `AnnouncementBanner.test.tsx`: "`<script>` in title and body is escaped text", "`aria-expanded=false` collapsed, true with initialExpanded", "links have target=_blank rel=noopener noreferrer referrerpolicy=no-referrer". The view's toggle does not call `onClose` (diff review). `grep -r dangerouslySetInnerHTML src/ui/announcements src/ui/shell/AnnouncementBanner.tsx` finds nothing. |
| 4 | The help-button "What's new" entry opens the current announcement at any time without changing close state. | `HelpFab.test.tsx`: "What's new entry renders with onWhatsNew, absent without". `WhatsNewDialog.test.tsx`: "shows title, chip and full body of a closed announcement" and "empty state: Nothing new right now". Diff review: `openWhatsNew` never calls `close` or the close endpoint. |
| 5 | Accessibility per NTF-02: region named "What's new", title as a heading, `aria-expanded` on "Show more", close button named "Close What's new", keyboard reachable, Esc does not close, no auto-hide, contrast and reflow. | `AnnouncementBanner.test.tsx`: "section aria-labelledby points at the visible label "What's new"", "title is an h2", "no role=alert, no aria-live", "close button aria-label "Close What's new"", "region={false} and no onClose: no section landmark, no close button". Diff review: no `keydown`/Esc handler and no timer in the banner. Contrast and 320 px reflow are checked by Ming. |
| 6 | UI imports no server code. | `pnpm typecheck && pnpm check:layers`. |
| 7 | Checks green (R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. The existing `snow-z.test.ts` and `page-container.test.ts` pass without edits. |

## Ming verification after merge
Local run (`pnpm dev`, two tabs, SIM-181 page or a manual `POST /api/announcements`):
1. Publish. Open the app: the banner shows on check-in above the map (lg, md and 320 px wide) and on another page (e.g. Devices, above the DEV-10 overdue banner). Reload: it is still there.
2. "Show more" / "Show less" works. Close in tab A: tab B hides it at once. Reload both: it stays hidden.
3. Publish again: the admin tab updates at once (via SIM-181); the other tab updates at once. The banner shows again.
4. Help button → "What's new": the dialog shows the announcement, also after closing. After withdraw it shows "Nothing new right now".
5. Contrast is readable in light, dark and one season palette. At 200 % zoom the banner text wraps with no horizontal scroll.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/announcements/format-body.ts` | new, pure. **Shared with SIM-181.** Exports `formatAnnouncementBody`, `collapseAnnouncementBody`, `linkifyLine` and types `BodyPart`, `BodyBlock`. | AC3; ticket test plan | no |
| `src/lib/announcements/format-body.test.ts` | new | R5 | no |
| `src/lib/announcements/member-state.ts` | new, pure. Exports `parseMemberAnnouncement`, `readAnnouncementField`, `AnnouncementState`, `initialAnnouncementState`, `applyAnnouncementRead`, `applyAnnouncementClose` and `isBannerVisible`. | AC1, AC2 (show/hide logic, the three-state field) | no |
| `src/lib/announcements/member-state.test.ts` | new | R5 | no |
| `src/lib/identity/flow.ts` | `MeResult.me` (lines 52–60) and `MeView` ready (lines 64–72) gain `announcement?: MemberAnnouncement \| null`. `viewForMe` (lines 91–99) and `readMeResult` (lines 152–165) pass it through via `readAnnouncementField`. | Seed from the gate's `/api/me` read | no |
| `src/lib/identity/flow.test.ts` | cases for the field | R5 | no |
| `src/lib/identity/dev-flow.ts` | `DevView` ready (lines 9–17) gains the same optional field | dev gate passes it | no |
| `src/lib/session.ts` | `Session` gains `announcement?: MemberAnnouncement \| null` (after line 13) | seed for the provider | no |
| `src/ui/auth/AuthGate.tsx` | lines 256–264: add `...(v.announcement !== undefined ? { announcement: v.announcement } : {})` | seed | no (auth-adjacent UI; one line) |
| `src/ui/auth/DevGate.tsx` | lines 129–137: same one-line spread | seed in dev mode | no |
| `src/ui/announcements/announcement-channel.ts` | new. BroadcastChannel wrapper modelled on `src/ui/auth/authChannel.ts`. Exports `ANNOUNCEMENT_CHANNEL_NAME`, `AnnouncementMessage`, `parseAnnouncementMessage` and `createAnnouncementChannel`. | AC2 cross-tab | no |
| `src/ui/announcements/announcement-channel.test.ts` | new (uses `createFakeChannelHub` from `src/ui/auth/fakeTabs.ts:53`) | R5 | no |
| `src/ui/announcements/announcement-sync.ts` | new, deps-injected factory `createAnnouncementSync` modelled on `src/ui/shell/season-sync.ts:31-87` | AC1/AC2 (OQ-105 visibility re-read and channel) | no |
| `src/ui/announcements/announcement-sync.test.ts` | new (fakes: `createFakeDoc` from `fakeTabs.ts:85`, fake channel, fake fetch) | R5 | no |
| `src/ui/announcements/AnnouncementsProvider.tsx` | new client provider. Exports `AnnouncementsProvider` and `useAnnouncements`. Owns state, sync, close, and the What's new dialog. **SIM-181 calls `useAnnouncements().announceChanged()`.** | AC1, AC2, AC4 | no |
| `src/ui/announcements/AnnouncementBody.tsx` | new presentational renderer of `BodyBlock[]` (text nodes and `<a>` only). **Shared with SIM-181.** | AC3 | no |
| `src/ui/announcements/WhatsNewDialog.tsx` | new read-only native `<dialog>` (pattern: `src/ui/EntityFormDialog.tsx:61-99`) | AC4 | no |
| `src/ui/announcements/WhatsNewDialog.test.tsx` | new (SSR markup) | R5 | no |
| `src/ui/shell/AnnouncementBanner.tsx` | new. Exports `AnnouncementBannerView` (presentational; works with no close button and no landmark: **SIM-181 preview**) and `AnnouncementBanner` (connected; returns null when hidden). | AC1, AC3, AC5; file named in ticket | no |
| `src/ui/shell/AnnouncementBanner.test.tsx` | new (SSR markup) | R5 | no |
| `src/ui/copy/announcements.ts` | new. `announcementsCopy` with `banner` and `help` keys. **SIM-181 adds `admin`.** | D36; ticket | no |
| `src/ui/AppShellView.tsx` | props `banner?: ReactNode` and `onWhatsNew?: () => void` (after line 57). `main` (line 198) adds `flex flex-col`. Lines 200–201 render `<>{banner}{children}</>`. Line 216 passes `onWhatsNew` to `HelpFab`. | AC1, AC4 placement | no |
| `src/ui/AppShellView.test.tsx` | banner slot cases | R5 | no |
| `src/ui/AppShell.tsx` | mount `AnnouncementsProvider` inside `ReportProvider` (lines 70–74). In `ShellWithBadge`, pass `banner={<AnnouncementBanner />}` and `onWhatsNew={openWhatsNew}`. | wiring | no |
| `src/ui/HelpFab.tsx` | optional `onWhatsNew` prop and a "What's new" pill after the version pill (line 80). The class string `fixed right-4 z-30` is untouched. | AC4 | no |
| `src/ui/HelpFab.test.tsx` | new entry cases | R5 | no |
| `src/ui/checkin/CheckinView.tsx` | line 91: `lg:h-full` → `lg:flex-1` (keep `lg:min-h-0`), so the map fills main below the banner | AC1 "pushes the map down, never covers it" | no |

No file matches a High path in `.claude/loop.config.md`.

## Data model / migration
None.

## API contract
None changed. This ticket consumes the contract from the SIM-179.1 plan:

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/me` | — | existing body plus `announcement`: a `MemberAnnouncement` object, `null` (none) or **key absent** (read failed: keep the previous state) | unchanged | `user` |
| POST | `/api/announcements/[id]/close` | no body | empty | 204; 404 `not_found` | `user` (every tier, D86 included) |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `format-body.test.ts` › plain lines become `line` blocks; a blank line becomes a `blank` block; CRLF and lone CR are treated as LF | AC3 |
| › consecutive "- " lines group into one `list` block; "-x" and " - x" are plain lines; "- " alone is an empty item | AC3 |
| › `https://example.com/a?b=1` becomes a link part with href equal to the URL text; a trailing `.`, `,`, `;`, `:`, `!`, `?` or an unbalanced `)` is left as text after the link; `(https://x.org/a_(b))` keeps the balanced paren | AC3 |
| › `http://x`, `javascript:alert(1)`, `data:text/html,…`, `HTTPS://X` (not lower-case scheme) and `https://` with no host stay text | AC3 |
| › `<script>alert(1)</script>` and `<b>x</b>` come back as text parts unchanged (no tags interpreted) | AC3 |
| › a URL inside a list item is linked | AC3 |
| › `collapseAnnouncementBody`: first two non-blank lines kept, `truncated` true when a third non-blank line exists, false for ≤ 2; a list split at the cut keeps only the shown items; empty body → `[]`, false | AC3 collapse rule |
| › Vietnamese text with diacritics (NFC "Cập nhật mới") passes through unchanged | Domain focus |
| `member-state.test.ts` › `readAnnouncementField`: key absent → `undefined`; `null` → `null`; valid object → the object with exactly the six keys; malformed (bad id, upper-case id, missing `closed`, non-string title, `versionLabel` number) → `undefined` | AC1, 179.1 three-state rule |
| › `initialAnnouncementState(undefined)` and `(null)` → current null, not visible | AC1 |
| › `applyAnnouncementRead(state, undefined)` keeps the state; `(state, null)` clears current; a new object replaces it | AC1, AC2 |
| › visible iff current and `!closed` and id not in `closedIds`; `closed:true` → hidden | AC1, AC2 |
| › `applyAnnouncementClose` hides; a later read of the same id with `closed:false` stays hidden; a read with a new id is visible | AC2 (spec 1344, 1345) |
| `announcement-channel.test.ts` › parse accepts `closed` (with canonical id) and `changed`; rejects wrong `v`, unknown type, non-UUID or upper-case `id`, bad `orgId`, `accountId` that is neither a UUID nor `"dev"`, `at` older than 10 s or more than 5 s ahead, extra fields stripped | AC2 |
| › `createAnnouncementChannel` with the fake hub: tab A post reaches tab B, not A's own subscriber; `create` returning undefined or throwing → post/subscribe no-ops | AC2 |
| `announcement-sync.test.ts` › visibility "visible" within 5 min of start → no fetch; after 5 min → one fetch; a second visibility event while in flight → no second fetch | OQ-105 |
| › fetch resolves object/null → `onRead` called with it; resolves `undefined` or rejects → `onRead(undefined)` not called with a value that clears; `lastReadAt` advances (no retry) | AC1, absent-key rule |
| › `closed` message for same account and org → `onClosed(id)`; different `accountId` or `orgId` → ignored | AC2, multi-account |
| › `changed` message → aborts in-flight read and fetches at once, ignoring the 5 min throttle | AC2 publish/withdraw |
| › `announceClosed(id)` and `announceChanged()` post messages carrying this tab's `accountId`, `orgId`, `at=now()` | AC2 |
| › `stop()` removes listeners, aborts, closes nothing it does not own; a fetch settling after `stop` calls nothing | lifecycle |
| `AnnouncementBanner.test.tsx` › renders `<section aria-labelledby=X>` where X is the id of the visible "What&#x27;s new" label; title in `<h2>`; version chip only when `versionLabel` set | AC5, AC1 |
| › no `role="alert"`, no `aria-live` | AC5 |
| › "Show more" button has `aria-expanded="false"` and `aria-controls` = body id; with `initialExpanded` it reads "Show less", `aria-expanded="true"`, and all lines render | AC3, AC5 |
| › no "Show more" button for a one-line short body | AC3 |
| › close button `aria-label="Close What&#x27;s new"`, `type="button"` | AC5 |
| › `<script>` in title and body appears escaped (`&lt;script&gt;`); a link has `target="_blank"`, `rel="noopener noreferrer"`, `referrerPolicy="no-referrer"` | AC3 |
| › `region={false}` and no `onClose`: no `<section`, no close button (SIM-181 preview) | shared view |
| `WhatsNewDialog.test.tsx` › open with an announcement (`closed:true`): title (`aria-labelledby`), chip, full body with list and link; no close-state wording | AC4 |
| › open with `null`: heading "What's new", text "Nothing new right now" | AC4 |
| `HelpFab.test.tsx` › with `onWhatsNew` and `initialOpen`: a `button` "What&#x27;s new" with the `auto_awesome` chip; without it: no entry; the existing tests still pass | AC4 |
| `AppShellView.test.tsx` › with a session, the `banner` node renders inside `<main` before children; signed out → no banner; `main` class contains `flex-col` | AC1 |
| `flow.test.ts` › `readMeResult` + `viewForMe`: object passes to `ready.announcement`; `null` passes as `null`; absent key → `"announcement" in view === false`; malformed → absent, and the gate still reaches `ready` | AC1, never fails sign-in |

## Approach
Settled defaults for the consults' open questions are listed in *Specialist input used*.

1. **Copy** `src/ui/copy/announcements.ts`:
   ```ts
   export const announcementsCopy = {
     banner: { label: "What's new", showMore: "Show more", showLess: "Show less", close: "Close What's new",
               version: (v: string) => `Version ${v}` /* chip title/sr text */ },
     help: { entry: "What's new", dialogTitle: "What's new", empty: "Nothing new right now", close: "Close" },
   };
   ```
   SIM-181 adds `admin: {…}` to this object. It must not rename `banner` or `help`.

2. **Pure formatter** `src/lib/announcements/format-body.ts`:
   - Types:
     - `BodyPart = { kind: "text"; text: string } | { kind: "link"; href: string; text: string }`
     - `BodyBlock = { kind: "line"; parts: BodyPart[] } | { kind: "blank" } | { kind: "list"; items: BodyPart[][] }`
   - `formatAnnouncementBody(body)`:
     - Normalise `\r\n` and `\r` to `\n`, then split on `\n`.
     - A line matching `/^- /` is a list item; consecutive items form one `list` block.
     - An empty or whitespace-only line is `blank`.
   - `linkifyLine(text)`:
     - Scan with `/https:\/\/[^\s<>"'`]+/g`.
     - Trim trailing `.,;:!?` and unbalanced `)` or `]` back into text.
     - Accept a match only if `new URL(m)` succeeds with `protocol === "https:"` and a non-empty `hostname`; otherwise it stays text.
     - `href` is the matched text, not `url.href`, so what is shown is what is opened.
   - `collapseAnnouncementBody(body, maxLines = 2)` returns `{ blocks, truncated }`. It keeps blocks until 2 non-blank lines or items are shown, and drops blank blocks at the cut.
   - No HTML is ever produced. Format characters (bidi and similar) are refused at publish by SIM-179.1, so they are not stripped here.

3. **Pure state** `src/lib/announcements/member-state.ts`:
   - `parseMemberAnnouncement(v): MemberAnnouncement | undefined` checks:
     - `isCanonicalUuid` (`@/lib/validate/uuid`) on `id`;
     - string `title`, `body` and `publishedAt`;
     - `versionLabel` is a string or null;
     - boolean `closed`.
     It returns a fresh object with the six keys.
   - `readAnnouncementField(obj: Record<string, unknown>)`:
     - `!("announcement" in obj)` → `undefined`;
     - `null` → `null`;
     - otherwise `parseMemberAnnouncement` (a malformed value → `undefined`).
   - `AnnouncementState = { current: MemberAnnouncement | null; closedIds: ReadonlySet<string> }`.
   - `initialAnnouncementState(read)`, `applyAnnouncementRead(state, read)` (`undefined` keeps the state), `applyAnnouncementClose(state, id)`, `isBannerVisible(state)`.

4. **Seed through the gate**:
   - `flow.ts`: add the optional field to `MeResult.me` and `MeView` ready.
   - In `readMeResult`, compute `const announcement = readAnnouncementField(obj)` and spread it only when it is not `undefined`. `viewForMe` spreads it the same way.
   - `dev-flow.ts`: add the same field to the `DevView` ready type.
   - `session.ts`: add the optional field.
   - `AuthGate.tsx:256-264` and `DevGate.tsx:129-137`: add the one-line spread.
   - Never test the field for falsiness. A malformed value never changes the gate outcome.

5. **Channel** `announcement-channel.ts`:
   - Name: `ANNOUNCEMENT_CHANNEL_NAME = "simap.announcements"`.
   - `AnnouncementMessage = { v: 1; type: "closed"; accountId; orgId; id; at } | { v: 1; type: "changed"; accountId; orgId; at }`.
   - `parseAnnouncementMessage(raw, now)`:
     - same freshness window as `authChannel.ts:30-44`;
     - `accountId` is a UUID or the literal `"dev"`;
     - `orgId` is a UUID, lower-cased;
     - `id` passes `isCanonicalUuid`.
   - `createAnnouncementChannel({ create, name, now })`: a copy of `createAuthChannel` (`authChannel.ts:71-113`) that reuses its exported `EndpointLike` type. Every failure is a no-op.

6. **Sync** `announcement-sync.ts`, `createAnnouncementSync(deps)`:
   - Deps:
     - `{ accountId: string | null; orgId: string; doc; channel: AnnouncementChannel | null }`
     - `fetchAnnouncement(signal) => Promise<MemberAnnouncement | null | undefined>`
     - `onRead(read)`, `onClosed(id)`, `now`
   - The shape follows `season-sync.ts:31-87` and uses `recheckDue` from `@/lib/season` (5 min):
     - `lastReadAt = now()` at creation (the gate just read).
     - On visible + due + not in flight: fetch. On resolve: `lastReadAt = now()`, and call `onRead(read)` only when `read !== undefined`. On reject: `lastReadAt = now()` and no retry.
   - Channel subscription:
     - Ignore a message whose `accountId` or `orgId` differs from this tab's.
     - `closed` → `onClosed(id)`.
     - `changed` → `refresh()`, which aborts any in-flight read and fetches now with no throttle.
   - Methods: `start`, `stop`, `refresh()`, `markRead()` (the gate re-read, so `lastReadAt = now()`), `announceClosed(id)` and `announceChanged()` (post when `channel && accountId`).

7. **Provider** `AnnouncementsProvider.tsx` (client):
   - `session = useSession()`, `apiFetch = useApiFetch()`. Account: `getAuthRuntime().store.accountId() ?? (session?.devToken ? "dev" : null)`.
   - State: `useState(() => initialAnnouncementState(session?.announcement))`.
   - An effect on `session?.announcement` (skipping the first run) applies `applyAnnouncementRead` and `sync.markRead()`. This covers a permission refresh that keeps the generation (`AuthGate.tsx:255`).
   - Sync effect keyed on `[orgId, accountId, apiFetch]`:
     - Create the channel and the sync with `fetchAnnouncement = (signal) => apiFetch("/api/me", { signal }).then(r => r.ok ? r.json().then(b => typeof b === "object" && b ? readAnnouncementField(b) : undefined) : undefined)`.
     - Clean up with `stop()` and `channel.close()`.
     - No sync without `orgId`.
   - `close()`:
     - If not visible, return.
     - Otherwise: `applyAnnouncementClose`, then `sync.announceClosed(id)`, then `void apiFetch(`/api/announcements/${id}/close`, { method: "POST" }).catch(() => {})`.
     - Ignore the status. There is no revert and no retry (spec 1344). The POST is idempotent, so a re-send is safe (R7).
   - `openWhatsNew()` sets `dialogOpen = true`. It never touches the close state.
   - `announceChanged()` (**SIM-181 entry point**) calls `sync.announceChanged()` and then `sync.refresh()`. Other tabs re-read on the message; this tab re-reads at once.
   - Context value `{ current, visible, close, openWhatsNew, announceChanged }`. The default context has no-ops, so SIM-181 code works without the provider in tests.
   - Renders `children` and `<WhatsNewDialog open={dialogOpen} announcement={current} onClose={…} />`. On close, focus `document.querySelector<HTMLElement>('[data-slot="help-fab"] > button')`, because the pill has unmounted.

8. **Body renderer** `AnnouncementBody.tsx`:
   - Props: `{ blocks: BodyBlock[]; id?: string; className?: string }`.
   - `line` → `<p>`, `blank` → `<p aria-hidden className="h-2" />`, `list` → `<ul className="list-disc pl-5">`.
   - Links render as `<a href target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline [overflow-wrap:anywhere]">`.
   - Text nodes only; never `dangerouslySetInnerHTML`.

9. **Banner** `src/ui/shell/AnnouncementBanner.tsx`:
   - `AnnouncementBannerView` props:
     - `{ title: string; versionLabel: string | null; body: string; onClose?: () => void; region?: boolean (default true); initialExpanded?: boolean }`.
     - It owns its `expanded` state.
   - Markup:
     - Root: `<section aria-labelledby={labelId} data-slot="announcement-banner">`, or a `<div>` when `region={false}`.
     - Root classes: `flex-none w-full border-b border-info/30 bg-info-tint text-text-primary px-4 py-3 md:px-6`, with a flex row of icon | content (`min-w-0 flex-1 break-words`) | close.
     - Label row: `<Icon name="auto_awesome" className="text-info">` (decorative), then `<span id={labelId} className="text-caption font-semibold">What's new</span>`, then an optional chip `rounded-sm border border-info/40 px-1.5 font-mono text-caption`.
     - Title: `<h2 className="text-label font-semibold">`.
   - Body:
     - Collapsed: `collapseAnnouncementBody(body)` rendered in a container with `line-clamp-2`, so a very long first line cannot exceed the "about four lines" height.
     - Expanded: the full `formatAnnouncementBody(body)`.
   - "Show more" button:
     - Rendered when `truncated`, or when a layout effect measures `scrollHeight > clientHeight + 1` on the collapsed container (a `ResizeObserver` updates it).
     - Attributes: `type="button" aria-expanded aria-controls={bodyId}`, text-styled, with a visible focus ring (`state-layer` / focus-visible ring as in `Button.tsx`).
   - Close: `IconButton icon="close" label="Close What's new"`, only when `onClose` is given.
   - No Esc handler, no timer, no `role="alert"` and no `aria-live`.
   - The view needs no z-index (it is in flow, so it sits below snow 25, the FAB 30 and dialogs; this matches the comment at `AppShellView.tsx:19-22`).
   - `AnnouncementBanner` (connected): `const { current, visible, close } = useAnnouncements()`. It returns null when not visible; otherwise `<AnnouncementBannerView key={current.id} … onClose={close} />`. The key resets `expanded` for a new announcement.

10. **Dialog** `WhatsNewDialog.tsx`:
    - Use the `EntityFormDialog.tsx:66-99` pattern: an effect calls `showModal()`, `onCancel` calls `onClose` (Esc closes the *dialog*, which is correct for a modal), scrim click closes, and `aria-labelledby` points at the title.
    - With an announcement:
      - label row with icon and chip;
      - `<h2>` with the title;
      - full `AnnouncementBody`;
      - a "Close" `Button` that calls `onClose`.
    - With `null`: an `<h2>` "What's new" and the text "Nothing new right now".
    - Use `max-h-[calc(100dvh_-_2*var(--space-5))] overflow-auto` for long bodies, and `break-words` / `overflow-wrap:anywhere` on body text.

11. **HelpFab**:
    - Add an optional `onWhatsNew?: () => void`.
    - When it is set, render a `<button type="button" className={ACTION} onClick={() => { setOpen(false); onWhatsNew(); }}>` between the version pill (line 80) and Credits (line 81). The button shows `announcementsCopy.help.entry` and `<span className={`${CHIP} bg-info/15 text-info`}><Icon name="auto_awesome" size={20} /></span>`.
    - The entry is always enabled. Do not edit the root class string (`snow-z.test.ts:15`).

12. **Shell wiring**:
    - `AppShellView`: add the two props.
    - `main` className becomes `flex flex-1 flex-col min-h-0 overflow-auto relative outline-none`.
    - Render `{session ? (<>{banner}{children}</>) : …}`. The fixed two-slot fragment keeps `children` at the same position, so closing never remounts the page.
    - Pass `onWhatsNew` to `HelpFab`.
    - Page roots are non-scrolling blocks with `min-height:auto`, so as flex items they keep their content height and `main` still scrolls as today. `CheckinView` (the only root with `lg:h-full`, verified by grep) changes to `lg:flex-1 lg:min-h-0` and fills the space under the banner.
    - `AppShell`: wrap `<ShownRoomProvider>…` in `<AnnouncementsProvider>` inside `ReportProvider`. In `ShellWithBadge`, read `openWhatsNew` from `useAnnouncements()` and pass `banner={<AnnouncementBanner />}` and `onWhatsNew={openWhatsNew}`.

13. Run the Checks.

Rules:
- **R1:** new code is in `src/ui/**` (imports `@/lib/**` and `../auth/*`, ui to ui) and `src/lib/**` (lib only). It imports no `@/server/**`. `pnpm check:layers` verifies this.
- **R6:** the client sends no org in the request. Close and `/api/me` are scoped by the token. Cross-tab messages carry `orgId` and `accountId`, and a tab ignores other orgs and accounts, so one account's close never hides another org's or account's banner.
- **R7:** close is a POST that is idempotent server-side. A re-send is safe, and no UI retries.
- **R3:** nothing is logged and there is no new env.
- **D36:** all text lives in `announcementsCopy`.
- **R5:** the tests above.

## Specialist input used
**frontend-developer** (`consult-frontend-developer.md`)

Adopted:
- Option B `banner` slot (Findings, Shell structure).
- `onWhatsNew` following the `onReport` pattern; the entry is always enabled with an empty state (Rec 7).
- A provider modelled on `ReportProvider`.
- A season-style deps-injected sync with `recheckDue` (Rec 3).
- Close behaviour: optimistic hide, no revert, no retry (Rec 4).
- Validated messages that carry the org and account (Recs 5–6).
- A11y details: `aria-labelledby` on the visible label, `h2` title, `IconButton`, `overflow-wrap:anywhere`, body text in `text-text-primary` on `bg-info-tint` (Rec 8).
- The test list (Rec 10).

Rejected:
- `storage`-event transport (Rec 5 / OQ1). See the next consult.
- The consult's 204/404 special-casing. The status is ignored entirely, since the outcome is the same.

Answered:
- Risk "null vs failed" is settled by SIM-179.1 (absent key).

**ux-architect** (`consult-ux-architect.md`)

Adopted:
- BroadcastChannel keyed by org and account (Cross-tab).
- The `flex flex-col` main fix plus the check-in change (Finding 5).
- Do not touch the `fixed right-4 z-30` string (Finding 7).
- The dialog lives outside HelpFab and focus goes back to the FAB trigger (Finding 7, Help entry).
- A pure banner-state helper.
- Linkify only with `new URL` + `https:`.

Changed:
- The helper is `useAnnouncements().announceChanged()` (hook method) rather than a free `postAnnouncementChanged()`. It also refreshes the calling tab, so SIM-181 needs one call.

Defaults for the open questions:
1. **Cross-tab mechanism:** BroadcastChannel (`simap.announcements`). It writes no persisted data, has a tested precedent (`authChannel.ts` + `fakeTabs.ts`), and a missing API degrades to the visibility re-read. Messages carry `accountId` and `orgId`. In dev-token mode the account is `"dev"`.
2. **Collapse rule:** the first 2 non-blank logical lines, with a `line-clamp-2` guard. "Show more" appears when more lines exist or when the measured clamp overflows.
3. **Help-entry wording:** the entry is always labelled "What's new". The dialog shows "Nothing new right now" when there is none. This reads spec 1360 ("the entry shows …") as what activating the entry shows, consistent with the ticket.
4. **Check-in layout:** `main` becomes `flex-col`, the banner is `flex-none`, and `CheckinView` uses `lg:h-full` → `lg:flex-1`.
5. **Help dialog refresh on open:** no. It uses the provider state, which follows the OQ-105 rule.
6. **Needs-profile gate screen:** no banner, because the shell is not rendered there.
7. **Version on the help entry:** none. The chip shows only in the banner and the dialog.

## Assumptions
- **Builds on SIM-179.1, not merged yet:** `/home/user/simap-wt179.1/work/tickets/SIM-179.1/plan.md`, *API contract*.
  - `/api/me` `announcement` is `MemberAnnouncement` (current; `closed` = this `sub` closed it), `null` (none) or **key absent** (read failed: keep the previous state; on first load there is no state, so show nothing).
  - This ticket tests `"announcement" in obj` and never tests the field for falsiness.
  - Close is `POST /api/announcements/[id]/close` → 204, idempotent, 404 for bad or foreign ids.
  - SIM-179.1 adds the error codes `invalid_title`, `invalid_version_label`, `invalid_body`, `not_current` and their copy in `src/ui/copy/api.ts`. SIM-180 adds no codes and shows no close errors.
  - SIM-179.1 also refuses `\p{Cf}` at publish, so the formatter does not strip bidi characters.
  - Branch `ticket/SIM-180` from `main` after SIM-179.1 merges. If built earlier, rebase on it. Unit tests do not depend on the route existing.
- **Shared pieces owned here, for SIM-181 to reference by these paths:**
  - `src/lib/announcements/format-body.ts` (`formatAnnouncementBody`, `collapseAnnouncementBody`, `linkifyLine`, `BodyBlock`, `BodyPart`).
  - `src/ui/announcements/AnnouncementBody.tsx` (`AnnouncementBody`).
  - `src/ui/shell/AnnouncementBanner.tsx` (`AnnouncementBannerView`). For the preview use `region={false}` and omit `onClose`.
  - `src/ui/copy/announcements.ts` (`announcementsCopy.banner` / `.help`; SIM-181 adds `.admin`).
  - `src/ui/announcements/AnnouncementsProvider.tsx` (`useAnnouncements().announceChanged()`, to call after a successful publish or withdraw).
- `getAuthRuntime().store.accountId()` is safe to call under the dev gate (`ReportProvider.tsx:60` already does). It returns null there, hence the `"dev"` fallback. With a null account outside dev mode, the tab simply does not broadcast.
- A BroadcastChannel post reaches other channel objects in the same tab too. `announceChanged()` still refreshes the calling tab explicitly and does not rely on this.
- Two accounts in one browser on the same org: messages carry `accountId`, so one account's close does not hide the other's banner.
- **Hotspots:** no ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. SIM-181 (PLANNING, same batch, built after this ticket) edits `src/ui/copy/announcements.ts`. SIM-187 (PLANNING) is lounge UI; no overlap is expected with `AppShell.tsx`, `AppShellView.tsx` or `HelpFab.tsx`, but rebase if it lands first.
- Security review trigger: `src/ui/auth/AuthGate.tsx` and `DevGate.tsx` match the `**/auth*` changed-path pattern, so `security-ai-generated-code-auditor` may run. The change there is a single optional-field spread.
- Tests run in Vitest's `node` environment (`vitest.config.ts:16`). Component tests are SSR-markup only (`renderToStaticMarkup`), and interaction logic sits in the pure or factory modules. In SSR markup the apostrophe shows as `&#x27;`.

## Blocking questions
None. Defaults worth a look at approval:
1. **"Nothing new right now" placement:** shown in the dialog; the entry label stays "What's new". The alternative is to change the pill's own label when there is none.
2. **Collapsed view:** the first two non-blank logical lines plus a 2-line clamp guard.
3. **Cross-tab:** BroadcastChannel, scoped by account and org.

## Split proposal
None proposed, but the size is above the guide. Estimate: about 600 changed product lines (formatter 70, state 60, channel 70, sync 80, provider 110, banner 100, body 35, dialog 60, copy 15, wiring about 50) plus about 550 test lines.

Much of it copies existing modules (`authChannel`, `season-sync`, `EntityFormDialog`).

Splitting would leave AC2 unmet and move the SIM-181 entry point. If a split is required, use this fallback:
- **SIM-180** = steps 1–4 and 7–13, with `announceChanged()` doing only a local `refresh()` and no channel.
- **SIM-180.1** = steps 5–6 (channel and visibility sync) plus the AC2 cross-tab criterion. `announceChanged()` keeps the same signature, so SIM-181 is unaffected.
