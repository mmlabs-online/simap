Status: READY

# Plan — SIM-201: Cookie celebration pop-up

One ticket and one PR. Ming, 2026-12-11: "làm cả 2 trong 1" (ticket.md Notes). Build part (a) first: the pure
selection, marker, copy, line text, gate and `myHistory` limit, with tests. Then build part (b): the dialog, scene,
flow, provider, triggers and check-in hook.

## Scope summary
`docs/spec-v1.md` PTS-14 (lines 2556-2651):

- **What is celebrated (OQ-212).** "Only positive credits to the member in the token's org: first check-in and early
  check-in (`checkin`, `checkin_early`), device returned on time, profile complete (PTS-04), kudos (PTS-07), grants
  (PTS-03) and mission approvals (PTS-06). Never a debit or a correction: no `purchase`, no music spend, no
  `reversal`, and a credit that is already reversed when it is read is skipped. Music refunds per OQ-212 (default:
  not celebrated)."
- **Marker.** "The browser keeps one marker per (account `sub`, org id) in localStorage: the id of the newest own
  history row already handled. … Every row newer than the marker is handled once: celebrated if it qualifies,
  otherwise just passed over. The marker moves to the newest row read when the pop-up opens (OQ-215), and is moved
  without a pop-up when nothing qualifies. While localStorage cannot be read or written … the celebration never
  opens … Copy and code call it browser storage, never a "cookie"."
- **First use.** "With no marker yet … the marker is set to the newest own history row with no pop-up … With an empty
  history the marker stays empty and the first credit later is celebrated."
- **When it checks (OQ-213).** "Only while points are on … and for a member with a member row … on provider mount
  (page load, sign-in, org switch), one history read; on each page navigation, only when the header balance re-read
  … is higher than the value the tab last saw …; right after the member's own check-in succeeds …, the balance is
  re-read at once and the check runs as soon as the check-in control has closed."
- **When it opens.** "only in the visible tab, only when no modal dialog is open and focus is not in an editable
  field … When it is blocked it waits: it opens when the blocking dialog closes, or on the next navigation. What's
  new goes first … It is not shown on the sign-in, sign-up, password-reset or org-picker screens."
- **Never stacked.** "At most one celebration pop-up at a time, in one tab. Credits that arrive while it is open are
  not added to it and do not open a second one; they join the next celebration."
- **Content.** "Title: the total of the celebrated credits, "+7 cookies!" ("+1 cookie!" for one) …".
  - "an early first check-in pairs with its first check-in of the same work date into one line: "First check-in +2
    and before 09:00 +5" (cutoff from the public settings; "checked in early" when unknown) … When the work date is
    not today (UTC+7) the line names the date ("on 10 Dec"), never a time".
  - "kudos: "Lan sent you 3 cookies" with the kudos reason quoted below in a muted style; grant: "Minh gave you 5
    cookies" with its reason; mission: "Mission approved +20" …; device returned on time and profile complete: their
    PTS-05 history labels with the amount."
  - "More than four lines fold into "and N more" with a **See history** link to My Portal → Cookies (OQ-214). One
    button, **Yay!**, closes it; Esc and the "×" also close it; a backdrop click does nothing (as NTF-02). No
    auto-close timer."
- **Presentation.** "A centred modal `<dialog>` over a dimmed page, cream card in the NTF-02 pixel style (D184): a
  scene band at the top where pixel cookies (… `public/sprites/cookie.png`, integer scale, `image-rendering:
  pixelated`) fall for a few seconds behind a larger cookie that pops in … Scene images are decorative … fits 320 CSS
  px (reason lines scroll inside the card if needed). Tokens only; the dark theme keeps the contrast pairs."
- **Reduced motion and accessibility.** "With `prefers-reduced-motion: reduce` there is no rain and no pop: the scene
  shows a still cookie. The dialog is modal, labelled by its title (a heading) and described by the reason lines;
  it is not an `alert`. The native focus trap applies; focus starts on **Yay!**; the "×" is a real button named
  "Close cookie celebration"; on close focus returns to the element focused before."
- **No effect on other features.** "Opening or closing the celebration marks no NTF-01 notification read … and
  changes no NTF-02 close state. Points off: no check, no pop-up, the marker is kept."
- **Tests.** The pure selection cases and "a small test for the gate (dialog open or editable focus defers; What's
  new first)".

Decision sources:
- OQ-214 (line 3597): one read of up to 50 rows; the title sums every qualifying credit after the marker; at most 4
  lines; a marker missing from the page means the page's credits are celebrated and the marker moves to the newest.
- OQ-215 (line 3603): the marker moves when the pop-up opens.
- D186 (`work/decisions.md:193`) and the ticket Notes (Ming: design B, browser storage, one ticket).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only positive `checkin`, `checkin_early`, `device_return_on_time`, `profile_complete`, `kudos`, `grant` and `mission` rows qualify. `purchase`, music spends, `music_refund`, `reversal`, reversed credits and amount ≤ 0 never qualify (ticket AC 3). | `src/lib/points/celebration.test.ts`: "qualifies only positive celebrated sources" and "skips debits, reversals, music refunds and reversed credits" |
| 2 | Only rows newer than the marker are handled. A marker at the newest row gives nothing. A marker missing from the page celebrates the page and moves to the newest (OQ-214). | `celebration.test.ts`: "rows after the marker only", "marker at newest: nothing" and "marker missing from page" |
| 3 | First use moves the marker silently. Empty history gives nothing. Unavailable storage gives nothing. New rows that do not qualify move the marker silently (ticket AC 3). | `celebration.test.ts`: the first use, empty, unavailable and non-qualifying cases |
| 4 | The check-in pair merges by work date. The total includes folded rows. At most 4 lines are shown, and `more` counts lines. Lines carry no time (ticket AC 1). | `celebration.test.ts`: the pair, total, cap and no-time cases |
| 5 | Line wording follows PTS-14, including the fallbacks, the cutoff text and "on 10 Dec". No `HH:mm` appears except the cutoff. | `src/ui/points/celebration-lines.test.ts` |
| 6 | Title "+0/+1/+2 cookies!" plus static labels. The copy never contains "points". | `src/ui/copy/cookie-celebration.test.ts` |
| 7 | The marker key is per (sub, org) and lowercased. The read reports unavailable, none or an id, using a write probe. The write returns a boolean. | `src/lib/points/celebration-marker.test.ts` |
| 8 | The gate returns open, wait or drop. Hidden tab, modal open, What's new open, editable focus and own celebration open each mean wait. Points off means drop (ticket AC 4). | `src/ui/points/celebration-gate.test.ts` |
| 9 | Checks run on mount, on a balance rise against the last value seen, and on own check-in. A balance that does not rise runs no check. One check runs at a time; a second request re-runs once after it. A result found while a celebration is open waits for it to close (never stacked). Points off drops the pending result. | `src/ui/points/celebration-flow.test.ts` |
| 10 | The history read asks for 50 rows. Other callers still send 20. | `src/ui/points/points-member-api.test.ts`: the limit case |
| 11 | The dialog renders as a modal `<dialog>`. It is labelled by its `<h2>` title and described by the lines list, and it is not `role="alert"`. The × is named "Close cookie celebration". **See history** links to `/portal?tab=points` and comes before **Yay!**. "and N more" shows only when `more > 0`. Reasons are quoted. With reduced motion there are no rain `<img>`s and no pop class. The scene images are `alt=""` and `aria-hidden` (ticket AC 5, static part). | `src/ui/points/CookieCelebrationDialog.test.tsx` (`renderToStaticMarkup`, as in `WhatsNewDialog.test.tsx`) |
| 12 | The What's new context exposes `whatsNewOpen`. It is true while the auto pop-up is open and false when nothing is open. | `src/ui/announcements/AnnouncementsProvider.test.tsx`: the new case |
| 13 | End to end in `pnpm dev`, with points on and both check-in rules on. The first own check-in shows "+N cookies!" with the merged line and no time. Reload: no pop-up again. A colleague's cookie shows after the next navigation with the name and reason. A grant and an approved mission show the same way. A lounge spend shows nothing. Points off: nothing shows (ticket AC 1-4). | Reviewer local run of the manual script in *Approach* step 15. The result is recorded in `impl-log.md` |
| 14 | It never opens over another dialog or a focused field. It opens when that dialog closes or on blur. What's new opens first on a shared load. It is keyboard operable: focus starts on Yay!, Esc and × close, focus returns to the element focused before, and a backdrop click does nothing. Reduced motion shows a still cookie. It fits at 390 px and 320 px (ticket AC 4, AC 5). | Same manual run (DevTools: rendering emulation for reduced motion, device toolbar at 390 and 320 px) |
| 15 | Layers and checks are green (R1, R5). | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test` and `pnpm build` |

## Ming verification after merge
- Look and feel of design B on a real device: the rain, the hero pop, dark theme and season palettes, and the 16/48 px
  sprite sizes (Assumption 1).
- A screen reader on a real device reads the title and lines when the dialog opens.
- Two tabs of the same browser: only one shows the celebration (OQ-215).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| **Part (a)** | | | |
| `src/lib/points/celebration.ts` | **New.** Constants `CELEBRATED_SOURCES`, `CELEBRATION_READ_LIMIT` (= `POINTS_PAGE_MAX`) and `CELEBRATION_LINE_CAP = 4`. Types `CelebrationMarker`, `CelebrationLine` and `CelebrationResult`. Functions `isCelebratedCredit` and `selectCelebration({items, marker, today})`. | Selection, grouping, cap and marker rules | No |
| `src/lib/points/celebration.test.ts` | **New.** | AC 1-4 | No |
| `src/lib/points/celebration-marker.ts` | **New.** `celebrationMarkerKey`, `readCelebrationMarker(getStorage, sub, orgId)` and `writeCelebrationMarker(...)`. Storage is injected, as in `src/lib/push/hint.ts:8-24`. | Marker per (sub, org) | No |
| `src/lib/points/celebration-marker.test.ts` | **New.** | AC 7 | No |
| `src/ui/copy/cookie-celebration.ts` | **New.** `cookieCelebrationCopy`, using the helpers in `src/ui/copy/cookies.ts`. | D36, PTS-11 | No |
| `src/ui/copy/cookie-celebration.test.ts` | **New.** | AC 6 | No |
| `src/ui/points/celebration-lines.ts` | **New.** `celebrationCutoffText(settings)` (via `minutesToTime`, `src/ui/points/points-state.ts:74-78`) and `celebrationLineText(line, cutoff)` → `{text, quote}`. Reuses `sourceLabel` (`history-format.ts:32-34`). | Maps the line data to copy | No |
| `src/ui/points/celebration-lines.test.ts` | **New.** | AC 5 | No |
| `src/ui/points/celebration-gate.ts` | **New.** `celebrationGate(input)` and `isEditableTarget(el)`. | The "When it opens" rule | No |
| `src/ui/points/celebration-gate.test.ts` | **New.** | AC 8 | No |
| `src/ui/points/points-member-api.ts` | Optional `limit` on `query` (lines 114-115) and `myHistory` (lines 166-167). | OQ-214 asks for 50 rows; today the call always sends 20. | No |
| `src/ui/points/points-member-api.test.ts` | Add the limit case next to lines 26-34. | AC 10 | No |
| `src/ui/points/history-format.ts` | Add `formatDayMonth` (reuses `MONTHS`, line 6). | "on 10 Dec" | No |
| `src/ui/points/history-format.test.ts` | Add `formatDayMonth` cases. | R5 | No |
| **Part (b)** | | | |
| `src/ui/points/celebration-flow.ts` | **New.** Pure reducer `flowStep(state, event)` → `{state, check}` for the triggers, the in-flight guard, the pending result and the open state. | Makes the trigger rules testable in the node environment (no jsdom) | No |
| `src/ui/points/celebration-flow.test.ts` | **New.** | AC 9 | No |
| `src/ui/points/CookieCelebrationDialog.tsx` | **New.** The modal `<dialog>` (based on `WhatsNewDialog.tsx:33-58`) plus a `CookieRainScene` component in the same file. Props: `open`, `title`, `lines`, `more`, `reducedMotion`, `onClose`. | Design B, accessibility | No |
| `src/ui/points/CookieCelebrationDialog.test.tsx` | **New.** Static-markup tests. | AC 11 | No |
| `src/ui/points/CookieCelebrationProvider.tsx` | **New.** The provider, the context `{ownCheckedIn}` with a no-op default, `useCookieCelebration()`, effects and listeners, marker read and write, and rendering of the dialog. | Drives the celebration from the shell | No |
| `src/ui/AppShell.tsx` | In `ShellWithBadge` (lines 25-66): add a `useState` refresh tick, pass it to `useOwnBalance(pathname, tick)`, and wrap `AppShellView` in `<CookieCelebrationProvider balance pathname pointsOn onOwnCheckIn>`. | Placement next to the BUG-024 balance. The check-in page is a child, so it can reach the context. | No |
| `src/ui/announcements/AnnouncementsProvider.tsx` | Add `whatsNewOpen: dialogOpen \|\| popupOpen` to the context type, the default (lines 30-47) and `value` (lines 133-136). | What's new first | No |
| `src/ui/announcements/AnnouncementsProvider.test.tsx` | Add the `whatsNewOpen` case. | AC 12 | No |
| `src/ui/points/useOwnBalance.ts` | Optional `refreshKey = 0` parameter, added to the effect deps (line 41). | "the balance is re-read at once" after own check-in | No |
| `src/ui/checkin/useCheckinFlow.ts` | In `checkIn` (lines 76-87): `const { ownCheckedIn } = useCookieCelebration();`, and call it after `dispatch("checkedIn")` when `r.ok`. | The own check-in trigger | No |
| `src/app/globals.css` | `.cc-scene` band next to `.wn-scene` (line 343). `@keyframes cc-fall` and `cc-pop`, and the `.cc-rain` / `.cc-hero-pop` rules, inside `@media (prefers-reduced-motion: no-preference)`. | Scene and motion | No |

That is 26 files (16 new, 10 modified) and no High path.

## Data model / migration
None.

## API contract
None. The feature reads the existing `GET /api/points/me/history?limit=50` (the validator allows up to 50,
`src/lib/validate/points.ts:195-201`), `GET /api/points/me` and `GET /api/points/settings`. It makes no write.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `celebration.test.ts` › storage unavailable: nothing | marker `unavailable` → `none` |
| `celebration.test.ts` › first use: silent move | marker `none` → `move` to `items[0].id` |
| `celebration.test.ts` › empty history: nothing | `[]` → `none` |
| `celebration.test.ts` › marker at newest: nothing | index 0 → `none` |
| `celebration.test.ts` › rows after the marker only | rows at and below the marker are ignored |
| `celebration.test.ts` › marker missing from page | celebrates every page row; `newestId = items[0].id` |
| `celebration.test.ts` › qualifies only positive celebrated sources | all 7 sources |
| `celebration.test.ts` › skips debits, reversals, music refunds, reversed | `purchase`, `music_*`, `music_refund`, `reversal`, `reversed`, amount 0 |
| `celebration.test.ts` › only non-qualifying new rows: silent move | `move` |
| `celebration.test.ts` › merges the check-in pair by work date | both row orders |
| `celebration.test.ts` › different dates; lone first; lone early | no merge |
| `celebration.test.ts` › total includes folded rows | total |
| `celebration.test.ts` › caps at 4 lines, more counts lines | 6 rows including a pair → 4 lines and `more: 1` |
| `celebration.test.ts` › lines newest first | order |
| `celebration.test.ts` › check-in lines carry no time; isToday | no time field; `isToday` follows `today` |
| `celebration.test.ts` › actor shapes | system vs. a person with a null name |
| `celebration-marker.test.ts` › key per sub and org, lowercased | key |
| `celebration-marker.test.ts` › none / id / unavailable | throwing getter, `getItem` or probe `setItem` |
| `celebration-marker.test.ts` › garbage value is none | empty string or more than 64 chars |
| `celebration-marker.test.ts` › write true / false | blocked storage |
| `celebration-marker.test.ts` › isolation | (sub, org) pairs |
| `celebration-lines.test.ts` › check-in lines | "First check-in +2", "First check-in +2 and before 09:00 +5", "Checked in before 09:00 +5" |
| `celebration-lines.test.ts` › unknown cutoff | "Checked in early +5", "First check-in +2 and checked in early +5" |
| `celebration-lines.test.ts` › not today names the date | "First check-in +2 on 10 Dec" |
| `celebration-lines.test.ts` › no time in any check-in line | the only `\d\d:\d\d` is the cutoff |
| `celebration-lines.test.ts` › kudos | "a cookie" / "3 cookies", the quote, no quote when the reason is null, "Someone", a Vietnamese name intact |
| `celebration-lines.test.ts` › grant | "Minh gave you 5 cookies", "An administrator gave you …", "You were given …" |
| `celebration-lines.test.ts` › mission | "Mission approved +20", quote = the mission title |
| `celebration-lines.test.ts` › auto credits | "Device returned on time +5", "Profile complete +10" |
| `celebration-lines.test.ts` › cutoff text | 540 → "09:00", 0 → "00:00", 545 → null, null → null |
| `cookie-celebration.test.ts` › title singular and plural | "+0 cookies!", "+1 cookie!", "+2 cookies!", "+1,250 cookies!" |
| `cookie-celebration.test.ts` › static labels; no "points" | `more(2)`, "See history", "Yay!", "Close cookie celebration" |
| `celebration-gate.test.ts` › opens when clear / waits / points off drops | each blocker on its own |
| `celebration-gate.test.ts` › isEditableTarget | text inputs, textarea, select and contenteditable are true; button, checkbox, radio and null are false |
| `points-member-api.test.ts` › myHistory limit | `?limit=50`; the existing `limit=20` calls are unchanged |
| `history-format.test.ts` › formatDayMonth | "10 Dec", "1 Jan", malformed input unchanged |
| `celebration-flow.test.ts` › mount checks once | `mount` → `check: true`, `inFlight` |
| `celebration-flow.test.ts` › balance rise checks, no rise does not | first non-null value is a baseline only; lower or equal → no check; higher → check |
| `celebration-flow.test.ts` › own check-in checks | `ownCheckIn` → check |
| `celebration-flow.test.ts` › one in flight, re-run once | a second request while in flight sets `again`; `checked` → one more check |
| `celebration-flow.test.ts` › failed check changes nothing | `failed` → no pending result, no marker effect |
| `celebration-flow.test.ts` › celebrate becomes pending; newer replaces it | pending result |
| `celebration-flow.test.ts` › never stacked | while `open` is set, a new result stays pending until `closed` |
| `celebration-flow.test.ts` › points off drops pending | `dropped` |
| `CookieCelebrationDialog.test.tsx` › modal dialog semantics | `<dialog`, `aria-labelledby` → `h2`, `aria-describedby` → the list, no `role="alert"` |
| `CookieCelebrationDialog.test.tsx` › content | title, lines with quotes, "and 2 more" only when `more > 0`, link `href="/portal?tab=points"` before Yay!, × label |
| `CookieCelebrationDialog.test.tsx` › motion | `reducedMotion=false` → 10 rain imgs at 16 px and a 48 px hero; `true` → no rain imgs, no pop class, one still hero; all `alt=""` and `aria-hidden` |
| `CookieCelebrationDialog.test.tsx` › closed renders nothing | `open=false` → "" |
| `AnnouncementsProvider.test.tsx` › exposes whatsNewOpen | a consumer renders `true` with an unclosed announcement and `false` with none |

## Approach
**Part (a): pure logic. Build and test this first.**

1. **`src/lib/points/celebration.ts`.** R1: it imports only lib.
   - `CELEBRATED_SOURCES` is an explicit list. `EARNING_SOURCES` (`src/lib/points/sources.ts:49`) includes
     `reversal`, so do not use it.
   - `isCelebratedCredit = amount > 0 && !reversed && source ∈ list`.
   - Types:
     - `CelebrationMarker = {kind:"unavailable"} | {kind:"none"} | {kind:"id"; id}`.
     - `CelebrationLine` is one of:
       - `{kind:"checkin"; date; isToday; first: number|null; early: number|null}`
       - `{kind:"kudos"|"grant"; amount; from: {kind:"system"} | {kind:"person"; name: string|null}; reason}`
       - `{kind:"mission"; amount; reason}`
       - `{kind:"auto"; source:"device_return_on_time"|"profile_complete"; amount}`
     - `CelebrationResult = {kind:"none"} | {kind:"move"; newestId} | {kind:"celebrate"; newestId; total; lines; more}`.
   - `selectCelebration({items, marker, today})` steps:
     - Marker `unavailable`, or `items` empty → `none`.
     - Marker `none` → `move` to `items[0].id`.
     - Otherwise find the marker **by array position only**. Ids are uuids, and the server orders by
       `created_at desc, id desc` (`src/server/points/history.ts:84`). `createdAt` is null for check-in rows.
       - Index 0 → `none`.
       - Index > 0 → the fresh rows are `slice(0, idx)`.
       - Not found → the fresh rows are all `items`.
     - No qualifying fresh rows → `move`.
     - Otherwise build the lines in one newest-first pass. A check-in row joins an open check-in line with the same
       `date` that still lacks that kind.
     - `total` sums every qualifying row. Show at most 4 lines; `more = lines − 4` (lines, not rows).
2. **`src/lib/points/celebration-marker.ts`.**
   - The key is `simap.cookie-celebrated:${sub.toLowerCase()}:${orgId.toLowerCase()}`.
   - The read runs in one try: `getStorage()`, then a probe `setItem`/`removeItem` on
     `simap.cookie-celebrated:probe`, then `getItem`. A throw → `unavailable`; null → `none`; 1-64 chars → `id`;
     anything else → `none`.
   - The write returns a boolean.
   - The module stores only the opaque id. Comments say "browser storage".
3. **`src/ui/copy/cookie-celebration.ts`.**
   - The title is `` `${signedCookies(total)}!` ``.
   - The check-in templates are `first`, `early(cutoff)`, `pair(first, early, cutoff)` and `onDate(d)`.
   - `kudos(name, n)`: "a cookie" for 1, otherwise `cookies(n)`. Also `grant(...)`, `mission(n)` and `auto(label, n)`.
   - `amount(n)` = `` `+${cookieNumber(n)}` ``.
   - Labels: `more(n)`, `seeHistory`, `yay`, `close: "Close cookie celebration"`, `someone` and `adminName`.
4. **`src/ui/points/celebration-lines.ts`.**
   - The cutoff text comes from **`checkinCutoffMinutes`** (`src/lib/points/settings.ts:13-14`; minutes after 00:00
     UTC+7) via `minutesToTime`, or null.
   - A line whose date is not today appends `onDate(formatDayMonth(date))`.
   - Quotes come from `reason`.
   - Auto lines use `sourceLabel`.
5. **`src/ui/points/celebration-gate.ts`.**
   - `celebrationGate({pointsOn, visible, modalOpen, whatsNewOpen, editableFocused, celebrationOpen})`:
     - points off → `"drop"`;
     - any blocker set → `"wait"`;
     - otherwise `"open"`.
   - `isEditableTarget(el)` uses a minimal shape. It is true for TEXTAREA, SELECT and `isContentEditable`, and for
     INPUT except the types button, submit, reset, checkbox, radio, range, color, file, image and hidden.
6. **`points-member-api.ts`:** `query(before?, extra = "", limit = POINTS_PAGE_DEFAULT)` and
   `myHistory(before?, limit?)`. **`history-format.ts`:** `formatDayMonth`.
7. Run `pnpm test` and `pnpm check:layers` before starting part (b).

**Part (b): UI, flow and wiring.**

8. **`src/ui/points/celebration-flow.ts`** is a pure reducer.
   - State:
     - `lastBalance: number|null`
     - `inFlight`
     - `again`
     - `pending: Celebrate|null`
     - `open: Celebrate|null`
   - Events and their effects:

     | Event | Effect |
     |---|---|
     | `mount`, `ownCheckIn` | request a check |
     | `balance(v)` | request a check only if `v` and `lastBalance` are both non-null and `v > lastBalance`; then store `v` if non-null |
     | `checked(result)` | clear `inFlight`; `celebrate` replaces `pending`; re-run once if `again` was set |
     | `failed` | clear `inFlight`; nothing else |
     | `opened` | `open = pending`, `pending = null` |
     | `closed` | `open = null` |
     | `dropped` | `pending = null` |

   - "Request a check" means: if a check is in flight, set `again`; otherwise return `check: true` and set
     `inFlight`.
   - An org switch remounts the whole shell (`src/ui/auth/AuthGate.tsx:252-255`, keyed Fragment at line 633), so
     `lastBalance` never compares two orgs.
9. **`src/ui/points/CookieCelebrationDialog.tsx`.**
   - Base it on the `WhatsNewDialog` skeleton:
     - `showModal()` in an effect keyed on `open`;
     - the same classes;
     - `popin`;
     - `onCancel` with `preventDefault` → `onClose`;
     - no backdrop handlers.
   - Store `document.activeElement` before `showModal()`. Focus the Yay! ref after it, and restore the stored element
     in the cleanup.
   - Labelling: `aria-labelledby` points at the `<h2>` title and `aria-describedby` at the `<ul>` of lines. Add no
     live region.
   - Layout: `aw-card`-style flex column, with the × `IconButton icon="close"` in an absolute top-right wrapper (as
     `AnnouncementCard`). Then the scene, the title, and a lines list with `min-h-0 overflow-y-auto
     [overflow-wrap:anywhere]`, quotes in a muted style. The footer stays outside the scroll area: "and N more" and
     the **See history** `<a href={portalTabHref("/portal","points")}>` (closes the dialog on click), then
     `<Button variant="pixel">` Yay!.
   - `CookieRainScene`: a `.cc-scene` band, 120 px, `overflow:hidden`.
     - Without reduced motion: 10 `<img src="/sprites/cookie.png" width=16 height=16>` with fixed `left` percentages
       and staggered `animation-delay` (0-1.2 s). They fall 1.6-2.2 s, once. A state flag unmounts them after
       `onAnimationEnd` of the last one, or a 3.5 s timer.
     - The hero cookie is 48 px, with the `cc-hero-pop` class only without reduced motion.
     - All images are `alt=""`, `aria-hidden`, `draggable={false}` and `imageRendering: pixelated`.
   - All text comes from the copy file; the `alt=""` gets the `// copy-ok:` comment used in `CookieIcon.tsx`.
10. **`globals.css`:**
    - `.cc-scene` reuses the `.wn-scene` gradient tokens.
    - Inside `@media (prefers-reduced-motion: no-preference)`: `@keyframes cc-fall` (`transform: translateY` plus
      `opacity` only), `@keyframes cc-pop` (scale with overshoot), `.cc-rain` (absolute, `will-change: transform`) and
      `.cc-hero-pop`.
    - The global reduce block (line 307) is the backstop.
11. **`AnnouncementsProvider.tsx`:** add `whatsNewOpen` to the context, its default (`false`) and `value`.
12. **`CookieCelebrationProvider.tsx`.** Props: `balance`, `pathname`, `pointsOn` and `onOwnCheckIn`.
    - **Inputs.**
      - `sub` = `getAuthRuntime().store.accountId() ?? (session?.devToken ? "dev" : null)` (as
        `AnnouncementsProvider.tsx:67`). `orgId` = `session?.orgId`. If either is missing, or points are off, do
        nothing.
      - `useReducedMotion()` (`src/ui/roomlayout/useReducedMotion.ts:14`).
      - `useAnnouncements().whatsNewOpen`.
      - `createPointsMemberApi(useApiFetch())`.
    - **Dispatching events.**
      - `mount` once `pointsOn` is true.
      - `balance` on every `balance` change.
      - `ownCheckedIn` from the context calls `onOwnCheckIn()` (the shell bumps the balance tick) and dispatches
        `ownCheckIn`.
      - `dropped` when `pointsOn` turns false.
    - **When `check` is true:**
      1. Read the marker with `() => localStorage`. If it is `unavailable`, dispatch `failed` and stop.
      2. In parallel, read `myHistory(undefined, CELEBRATION_READ_LIMIT)` and `settings()`.
      3. If the history read fails, dispatch `failed`. A failure includes the D86 grant account with no member row,
         so it never sees a pop-up.
      4. Otherwise call `selectCelebration` with `today = workDateUtc7(new Date())`.
      5. If the result is `move`, write the marker now.
      6. Dispatch `checked`. The pending result keeps the marker it was based on and the cutoff text.
    - **Trying to open** (on pending change, `visibilitychange`, `focusout` + microtask, a `MutationObserver` on
      `document.body` subtree `attributeFilter:["open"]`, `whatsNewOpen` change and `pathname` change):
      1. Compute `celebrationGate`:
         - `visible`: `document.visibilityState === "visible"`.
         - `modalOpen`: any `dialog[open]` other than its own.
         - `editableFocused`: `isEditableTarget(document.activeElement)`.
         - `celebrationOpen`: whether its own dialog is already open.
      2. On `"drop"`, dispatch `dropped`.
      3. On `"open"`:
         - Re-read the marker. If it changed since the check (another tab), discard the pending result and request
           a new check.
         - Otherwise write `newestId`. If the write fails, dispatch `dropped` (the celebration never opens).
         - Otherwise dispatch `opened`.
    - The dialog `onClose` dispatches `closed`.
    - The provider does not touch NTF-01 or NTF-02 state.
13. **`AppShell.tsx` `ShellWithBadge`:**
    - Add `const [balanceTick, setBalanceTick] = useState(0)` and call `useOwnBalance(pathname, balanceTick)`.
    - Wrap `<AppShellView …>` in `<CookieCelebrationProvider balance={cookieBalance} pathname={pathname}
      pointsOn={pointsOn} onOwnCheckIn={() => setBalanceTick((n) => n + 1)}>`.
    - The `(app)` layout renders `AppShell` only behind `AuthGate` (`src/app/(app)/layout.tsx:5-10`). The sign-in,
      sign-up, reset and org-picker screens never mount it.
    - **`useOwnBalance.ts`:** add the `refreshKey = 0` parameter and put it in the deps.
14. **`useCheckinFlow.ts`:**
    - Read `ownCheckedIn` from `useCookieCelebration()`.
    - In `checkIn`, call it after `if (outcome.close) dispatch("checkedIn")` when `r.ok`.
    - The welcome card (`CheckinWelcome.tsx`) is an in-page section, not a `<dialog>`, so the control is closed
      once it is dispatched. The gate still waits on any open dialog or focused field.
    - The context default is a no-op, so the existing check-in tests and routes without the provider keep working.
15. **Checks and the manual script.** Run the four checks. Then run the manual script in `pnpm dev` with
    `pnpm seed:dev`, points on and both check-in rules on, and record each step in `impl-log.md`:
    1. First load: no pop-up (first use).
    2. Check in → pop-up with the merged line, no time, focus on Yay!.
    3. Reload → no pop-up.
    4. From a second account, send a cookie with a reason, then navigate in the first → "<name> sent you a cookie"
       with the reason.
    5. Grant and approve a mission → the next navigation shows them.
    6. Queue a paid lounge track → nothing.
    7. Focus a text field while a credit is due → it waits and opens on the next navigation or blur.
    8. Open any dialog → it waits.
    9. With a new announcement published, What's new comes first, then the celebration.
    10. Esc, ×, Yay! and backdrop behave as expected, and focus returns.
    11. DevTools reduced motion → a still cookie.
    12. Widths 390 and 320 px.
    13. Points off → nothing.

**Rules.**
- R1: lib imports only lib; ui imports lib through `@/`; nothing imports `src/server/**`. Checked by
  `pnpm check:layers`.
- R3: no env.
- R4: only the files listed.
- R5: tests for all new logic.
- R6: own history and balance in the token's org only; no cross-org read.
- R7: untouched (no route changes).
- D36: all copy in `cookie-celebration.ts`.
- Domain focus: Vietnamese names, UTC+7 `today`, null names and reasons, the 50-row bound.

## Specialist input used
**frontend-developer**
- Adopted:
  - the explicit celebrated list;
  - position-based "newer than marker";
  - the tri-state marker with a probe, and its key;
  - injected storage;
  - lines as raw data in lib;
  - the `myHistory` limit;
  - the pure gate and pure flow;
  - `whatsNewOpen` in the context;
  - the balance passed in from `ShellWithBadge` (no change to `useOwnBalance`'s return type);
  - the in-flight guard and marker re-read before opening;
  - the no-op context default;
  - `useReducedMotion` as a prop;
  - `dialog[open]` + `whatsNewOpen` instead of a registry (its Q5).
- Changed: the marker module lives in `src/lib/points/` (pure, injected storage, like `src/lib/push/hint.ts`).
- Resolved from code:
  - Q1, org switch: `AuthGate` remounts on every switch (see step 8).
  - Q2, cutoff: `checkinCutoffMinutes`.
  - Q4, route: `/portal?tab=points` (`src/ui/portal/portal-state.ts:11,41-43`).
  - Q3, split: Ming chose one ticket.

**ux-architect**
- Adopted:
  - the dialog skeleton;
  - focus on Yay! and focus restore;
  - `aria-describedby`, and no `alert` or live region;
  - no backdrop close;
  - a scrolling lines area with a fixed footer;
  - integer scales of 16 and 48 px;
  - 10 rain cookies at fixed positions with a finite fall;
  - transform and opacity animation only;
  - rain not mounted under reduced motion;
  - the copy rules and "and N more" counting lines.
- Changed:
  - The cutoff comes from minutes via `minutesToTime`.
  - A grant whose author name is null reads "An administrator gave you …", matching `fromAdmin`
    (`src/ui/copy/points.ts:120`).
  - The mission quote is the mission title (`src/server/points/missions.ts:641-647`).

## Assumptions
These are product defaults consistent with PTS-14 and D186; the ticket Notes say Ming accepted them by silence.
1. **Sprite sizes**: 16 px rain cookies (1×) and a 48 px hero (3×), integer scales per PTS-14. The mockup's 24 and
   56 px are not integer scales.
2. **Amounts in lines are a bare "+N"** ("First check-in +2", "Mission approved +20"). The unit appears only in the
   title and in the kudos and grant sentences.
3. **Null sender name**:
   - Kudos: "Someone sent you …".
   - Grant: "An administrator gave you …", matching the history's "From an administrator".
   - System grant: "You were given …".
4. **Date wording**: "on 10 Dec" (English short month, no year) at the end of the check-in line, e.g. "First
   check-in +2 on 10 Dec".
5. **Cutoff**: the current `checkinCutoffMinutes` is shown even for an older early row. "Checked in early" is shown
   when settings are unreadable.
6. **"and N more"** counts lines, and a check-in pair is one line. The title always sums every qualifying row.
7. **Marker values**: a stored value that is not a 1-64 char string counts as "no marker", so it is moved silently.
8. **Editable focus**: button-like inputs (checkbox, radio, button, range, …) are not editable fields.
9. **Mission line**: "Mission approved +20" with the mission title quoted below. The spec says "Mission approved";
   the PTS-05 history label is "Mission".
10. **No dead code**: part (b) wires every part (a) module in this same PR.

Hotspots: no ticket is `IN_PROGRESS` or `REVIEW`. The only `DONE` ticket, SIM-196.1, touches none of these files.

## Blocking questions
None.

## Split proposal
None (Ming: one ticket, "làm cả 2 trong 1").
