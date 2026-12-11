## Findings

**Existing What's new pop-up (BUG-023 design A, NTF-02), to reuse**
- `src/ui/announcements/WhatsNewDialog.tsx`:
  - It is a native `<dialog>` with `showModal()` in a `useEffect` keyed on `open`, and `close()` in the cleanup.
  - `aria-labelledby={useId()}` points at the card's `<h2>`.
  - `onCancel` calls `preventDefault()` and then `onClose()`, so Esc goes through our handler.
  - The backdrop closes only through a pointerdown-and-up pair on the scrim, and `closeOnBackdrop={false}` turns that off. The celebration needs it off.
  - Classes: `m-auto max-h-[calc(100dvh_-_2*var(--space-5))] w-[calc(100%_-_2*var(--space-5))] max-w-md overflow-hidden rounded-2xl bg-cream p-0 text-text-primary shadow-dialog backdrop:bg-black/40`. Entry animation is inline `animation: popin var(--duration-ui) ease-out`.
  - The dialog has no `aria-describedby`, and nothing sets initial focus. The browser focuses the first focusable, which is the × button.
- `AnnouncementCard.tsx`:
  - Layout is `aw-card relative flex max-h-[inherit] flex-col`.
  - The × is `<IconButton icon="close" label=… />` in an absolute top-right wrapper with `bg-surface/85`.
  - Below it come `<OfficeScene/>`, a strip, a scrolling body (`overflow-y-auto`, `text-text-pixel`, title `text-subtitle font-semibold`, body `text-label`), and a footer with `<Button variant="pixel">`.
  - Both the × and the pixel button are reusable as they are.
- `OfficeScene.tsx` draws the `.wn-scene` band (132 px, `overflow:hidden`). It uses office atlas props and is `aria-hidden`. It is a sprite-atlas scene, not a cookie scene.
- `globals.css`:
  - `@keyframes popin` (scale .96 to 1) exists.
  - The global `@media (prefers-reduced-motion: reduce)` block (line 307) forces `animation: none !important` on everything.
  - `.wn-scene` is the gradient band: `--px-wall`, `--px-outline`, `--color-room-floor`.
  - Tokens in use: `--space-*`, `--duration-ui`, `--shadow-dialog`, `--shadow-px-scene`, `--color-cream`, `--color-text-pixel`, `--color-pixel-primary`.
  - Dark theme: `--color-text-pixel` is already adjusted for contrast (line 462 note).
- `src/ui/CookieIcon.tsx` is the decorative `/sprites/cookie.png` img (16 px × size 1|2, `alt=""`, `aria-hidden`, pixelated). It accepts only size 1 or 2, so rain at 24 px or a 48 px hero needs a new prop or its own img. Integer scales of the 16 px sprite are 16, 32 and 48 px. The mockup uses 24 px for rain and 56 px for the hero. Neither is an integer scale, and PTS-14 requires integer scale.
- `src/ui/copy/cookies.ts` has the SIM-190 helpers: `cookies(n)` gives "1 cookie" or "5 cookies", `signedCookies(n)` gives "+5 cookies", `cookieNumber` and `cookieWord`. All of them are pure.
- Ordering and gating: `AnnouncementsProvider.tsx` and `AppShell.tsx` / `AppShellView.tsx` host What's new. The celebration should be driven from the same provider area (ticket technical notes).
- History row (`src/lib/points/history.ts`): it has `source`, `reason`, `actor: null | {displayName: string | null}`, `reversed`, and a work date for check-in sources. So the sender and grant author are available and the ticket's open question is answered. `displayName: null` means a person with no member row, so the copy needs a fallback ("Someone"). `actor: null` is the system.
- The early cutoff is in the public settings (`GET /api/points/settings`). Its format must be checked in code. The Configurations copy calls it "Early check-in cutoff (UTC+7)".

## Recommendations

**1. Structure (AC: reuse the NTF-02 style)**
- Add `src/ui/points/CookieCelebrationDialog.tsx`. Copy the `<dialog>` skeleton from `WhatsNewDialog`, with the same classes, `popin`, `onCancel` and no backdrop close.
- Add a `CookieRainScene` next to the `wn-scene` CSS, as a new `.cc-scene` class that reuses the same gradient tokens.
- Reuse `IconButton` and `Button variant="pixel"`.
- Put the selection function in `src/lib/points/celebration.ts` and the marker storage in `src/lib/points/celebration-marker.ts`. Both are pure, with the storage injectable for tests.
- Keep the selection pure by passing the cutoff and today's work date in. Format the cutoff in the copy layer.

**2. Copy (`src/ui/copy/cookie-celebration.ts`, D36). Use `cookies()` and `signedCookies()` for every amount.**
Rules: say cookies and never points. Show no check-in time. Use "browser storage" and never "cookie" for storage.
- Title: `+${cookieNumber(total)} ${cookieWord(total)}!`, so "+1 cookie!" and "+7 cookies!". This is the same as `signedCookies(total)` plus "!".
- Check-in only: line "First check-in +2", amount right-aligned as the signed number. Choose one format for the line amount: the spec writes "+2" for lines and the cookie word for the title. Keep the unit in the title only, as the spec does.
- Check-in plus early: one merged line "First check-in +2 and before 09:00 +5". Title "+7 cookies!".
- Early alone: "Checked in before 09:00 +5". Check-in alone: "First check-in +2".
- Cutoff format: 24-hour `HH:mm` zero-padded, taken from the setting as a plain string ("09:00") and not run through `Date` or locale, so there is no timezone shift. If the setting is missing or unparseable, use "Checked in early" and "First check-in +2 and checked in early +5".
- Non-today work date (UTC+7): append "on 10 Dec" to the check-in text, with a short month name and no year. Never show a time. Compute "today" with `workDateUtc7`, which already exists.
- Kudos, singular: "Lan sent you a cookie". Plural: "Lan sent you 3 cookies". The reason sits below in a muted quote, truncated to wrap, and is omitted if `reason` is null. If the sender name is null, use "Someone sent you …". For a system actor, use "You received …".
- Grant: "Minh gave you 5 cookies", or "Minh gave you a cookie" for 1. The reason is below it. If there is no author, use "You were given 5 cookies".
- Mission: "Mission approved +20", with the PTS-05 history label. The label text comes from the history label helper, so reuse it rather than rewriting it. Amounts follow the line style above.
- Device returned on time and profile complete: their PTS-05 labels plus the amount.
- Mixed: the title is the sum across every qualifying row. Lines are newest first, with at most 4, and the check-in pair counts as one line.
- Overflow: "and N more" with N counting the rows left out. Because check-in pairs merge, N is a count of lines (not rows). State this in the copy, for example "and 2 more", and add a unit test. The link is **See history** to My Portal → Cookies.
- Buttons: "Yay!" and "Close cookie celebration" for the ×. Add the dialog title for assistive tech (see section 3).
- Do not use the word "points" anywhere. Ask for a copy test across 1, 0 and 2 amounts, as PTS-11 requires.

**3. Focus and keyboard**
- Focus starts on **Yay!**. Add `autoFocus` or call `ref.focus()` in the effect after `showModal()`. The default would otherwise land on ×.
- Esc and × close the dialog through the `onCancel` handler. The native focus trap applies.
- On close, return focus to the element that had it before. Store `document.activeElement` before `showModal()` and restore it in the cleanup. `WhatsNewDialog` does not do this, so test it.
- Role: leave it as a dialog, not `alert`. Label it with `aria-labelledby` pointing at the title heading, and set `aria-describedby` on the reason list container so the lines are read.
- Do not add a live region. An extra announcement would duplicate the dialog open announcement.
- Scene images, including the rain, are `aria-hidden`. The "See history" link is a real link in the tab order before Yay!.

**4. Reduced motion and 390 px**
- The global reduce rule already removes all animation. Still render the scene as a still hero cookie and no rain. Do not mount the rain elements at all when `matchMedia("(prefers-reduced-motion: reduce)")` matches, so tests can check for it. Use a `useSyncExternalStore` or `useEffect` check and default to the no-rain render on the server.
- Layout: the dialog is `w-[calc(100%_-_2*var(--space-5))] max-w-md` so it fits 390 px, and 320 px as the spec asks. Put `overflow-y-auto` on the lines list with `min-h-0` inside the flex column, so long reasons scroll within the card. Use `[overflow-wrap:anywhere]` on names and reasons. Keep Yay! and the See history link outside the scrolling part so they never scroll away.
- The scene band should be fixed height (110 to 132 px) with `overflow:hidden` and a percentage-based `left` for the cookies, so it adapts to the card width.

**5. Cookie rain**
- Sprite: `/sprites/cookie.png`, drawn as plain `<img>` elements, decorative, `image-rendering: pixelated`. Use integer scales only: 16 px (1x) for the rain and 48 px (3x) for the hero, instead of the mockup's 24 and 56 px. Tell Ming the sizes differ from the mockup.
- Count and timing: 10 rain cookies (the mockup has 6; fine at 8 to 12), fall 1.6 to 2.2 s each with staggered delays up to about 1.2 s, fixed `left` percentages (no randomness, so renders are stable and tests are deterministic), and `animation-iteration-count: 2` or 1. The whole rain should finish in about 3 s ("a few seconds"). Do not use `infinite`, as the mockup does, and remove the rain from the DOM when it ends (`onAnimationEnd` on the last one or a timer).
- Performance: animate `transform` and `opacity` only (no layout properties). Use `will-change: transform` only on the rain cookies and drop it afterwards. Use pure CSS keyframes with no JS animation loop and no canvas. Put the rain inside the `overflow:hidden` scene so it paints in one layer. Define `@keyframes cc-fall` in `globals.css`, wrapped in `@media (prefers-reduced-motion: no-preference)`, as the existing emote and found-pulse blocks are.
- The hero pops with a one-time scale animation. Use a cubic-bezier overshoot if wanted, once.

## Risks
- The mockup uses non-integer sprite sizes (24 px, 56 px) and an infinite fall loop. Copying it breaks the PTS-14 integer-scale rule and costs CPU. Use the sizes in section 5.
- `WhatsNewDialog` does not restore focus on close and does not set `aria-describedby`. Copying it unchanged would miss the spec's focus-return criterion.
- `cookie.png` is also used by the header. It is cached, so there is no extra load, but a first load after sign-in shows the rain with a late image. Consider preloading it, or just accept the first-use flicker.
- "and N more" counts lines, not rows. A mismatch with the spec reading is possible, so test it.
- A null sender display name and a null reason both happen in real rows (D86 account without a member row). Handle both.
- The total must sum all qualifying rows, including ones that fold into "and N more". A title that sums only the visible lines would be wrong.
- The marker moves when the dialog opens (OQ-215). If localStorage is blocked, the celebration must never open (spec). Test both read and write failure.
- The size is M with two parts. The ticket already suggests splitting into (a) selection, marker, copy, tests and (b) pop-up, triggers, check-in hook. I agree with that split if the PR gets large.

## Open questions
1. Should rain cookies be 16 px or 32 px? I recommend 16 px, with a 48 px hero, both integer scales. Ming should confirm that this differs from the mockup's 24 and 56 px.
2. Is the cutoff string in the public settings already `HH:mm`? I did not read the settings type. If it is minutes or an ISO time, the copy helper needs a formatter. Check `GET /api/points/settings` and its type in `src/lib/points/`.
3. Should the line amounts in the dialog show the unit ("+5 cookies") or the bare number ("+5")? The spec examples use bare numbers in lines and the word in the title. Confirm bare numbers.
4. For a null sender name, is "Someone" acceptable? There is no spec wording for it.
5. The "on 10 Dec" date format needs a final form. I propose "on 10 Dec", English, no year.
