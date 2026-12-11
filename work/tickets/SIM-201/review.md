# Review — SIM-201: Cookie celebration pop-up

## Attempt 1 — 2026-12-11
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0 ("Types generated successfully", tsc no errors).
- `pnpm check:layers` — exit 0, "check-layers: 2115 files, no violations".
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm test` — exit 0, "Test Files 828 passed | 1 skipped (829); Tests 8497 passed | 7 skipped (8504)". Matches impl-log.
- `pnpm build` — exit 0.
- Browser harness (reviewer, not committed): the real `CookieCelebrationProvider`, `CookieCelebrationDialog` and
  `AnnouncementsProvider` bundled with Vite against the built CSS, with a fake `apiFetch` (history, settings, `/api/me`)
  and a stubbed `getAuthRuntime`, driven by Playwright Chromium at 390 and 320 px. Screenshots:
  `.cache/sim201-390.png`, `.cache/sim201-390-reduced.png`, `.cache/sim201-320.png` (the × shows the word "close"
  because the icon font is not loaded in the harness). Results are cited below as "harness".

### Acceptance criteria
- [x] 1 Celebrated sources — evidence: `src/lib/points/celebration.ts:5-13,49-53` (explicit list, `amount > 0 && !reversed`);
  `celebration.test.ts` "qualifies only positive celebrated sources", "skips debits, reversals, music refunds and reversed
  credits" (purchase, music_upload/queue/skip, music_refund +5, reversal, reversed kudos, amount 0). Harness: a page with
  `music_refund +4` and `purchase −10` after the marker gave "+35 cookies!" = 5+2+3+5+20, neither counted.
- [x] 2 Rows after the marker by position only — evidence: `celebration.ts:71-73` (`findIndex` on id, `slice(0, idx)`,
  whole page when missing; no uuid or `createdAt` comparison); tests "rows after the marker only", "marker at newest:
  nothing", "marker missing from page".
- [x] 3 First use silent, empty, unavailable, non-qualifying — evidence: `celebration.ts:68-70,75`; tests at
  `celebration.test.ts:26-57`. Harness: no marker → no dialog, marker set to newest `e`; reload with marker set → no
  dialog; `setItem` throwing → no dialog and no history call at all (`CookieCelebrationProvider.tsx:92-96`).
- [x] 4 Pair merge, total, cap, no time — evidence: `celebration.ts:79-109` (merge by `date` into an open line lacking
  that kind; `total` sums every credit; `more = lines − 4`); tests "merges the check-in pair by work date" (both orders),
  "caps at 4 lines, more counts lines" (6 rows incl. a pair → 4 lines, `more: 1`, total 27), "check-in lines carry no
  time". Harness line: "First check-in +2 and before 09:00 +5".
- [x] 5 Line wording — evidence: `celebration-lines.ts:15-51`, `celebration-lines.test.ts` (cutoff, unknown cutoff,
  "on 10 Dec", only `\d\d:\d\d` is the cutoff, fallbacks, Vietnamese name). Harness: "Nguyễn Thị Lan sent you 3 cookies"
  with the quoted Vietnamese reason intact.
- [x] 6 Title and copy — evidence: `src/ui/copy/cookie-celebration.ts:60`, `cookie-celebration.test.ts`.
- [x] 7 Marker storage — evidence: `celebration-marker.ts:122-155` (key lowercased per sub and org, write probe,
  1-64 chars), `celebration-marker.test.ts`.
- [x] 8 Gate — evidence: `celebration-gate.ts:301-307`, `celebration-gate.test.ts` (each blocker waits, points off
  drops, `isEditableTarget` cases).
- [x] 9 Flow — evidence: `celebration-flow.ts:259-290`, `celebration-flow.test.ts` (mount, balance baseline/rise,
  own check-in, one in flight + re-run once, never stacked, points off drops). The marker re-read before opening
  (`CookieCelebrationProvider.tsx:145-150`) also covers a result computed from an older marker.
- [x] 10 `limit=50` — evidence: `points-member-api.ts:166-170`, test "sends the given limit and keeps 20 by default";
  harness calls `/api/points/me/history?limit=50`.
- [x] 11 Dialog semantics — evidence: `CookieCelebrationDialog.tsx:115-165`, `CookieCelebrationDialog.test.tsx`.
- [x] 12 `whatsNewOpen` — evidence: `AnnouncementsProvider.tsx:137-145`, test "is true while the auto popup is open…".
- [~] 13 End to end in `pnpm dev` — not run: no Identity token here (a local Postgres exists, but `pnpm dev` needs
  `pnpm dev:token`). Covered in the harness with the real provider and a fake API: first use silent; own check-in
  button → "+2 cookies!" / "First check-in +2"; reload → nothing; a kudos with sender and reason after a navigation with a
  higher balance; grant and mission lines; purchase and music refund ignored; points off (`pointsOn=false` at mount) →
  no API call and no dialog. The real-backend run is left for Ming (see below).
- [x] 14 Behaviour in a browser (harness) — focused text field + navigation with a higher balance → no dialog; click
  elsewhere (blur) → opens. Another `<dialog>` open → waits; closing it → opens. Unclosed What's new on load → only
  What's new is open; Esc on it → celebration opens. Focus on open is "Yay!"; Yay! closes and focus returns to the
  "own check-in" button; backdrop click leaves it open; Esc closes. The marker moves when it opens (marker = newest id
  while still open). Reduced motion: 0 `.cc-rain`, no `.cc-hero-pop`, still 48 px cookie. 320 px: dialog 280 px wide,
  `scrollWidth` 320 (no horizontal scroll); 390 px screenshot fits. **But** the rain is cut mid-fall (Issue 1).
- [x] 15 Checks green (R1, R5) — see Checks.
- No check-in time shown — `CelebrationLine` has no time field (`celebration.ts:26-36`); test at
  `celebration.test.ts:146-156`; history rows carry `createdAt: null` for check-ins anyway.
- Own check-in trigger — `useCheckinFlow.ts:88` calls `ownCheckedIn()` on `r.ok`; it is the only `presenceApi.checkIn`
  call site in `src/ui`; context default is a no-op (`CookieCelebrationProvider.tsx:33-35`). Harness confirms.

### Issues
#### Issue 1 — 🟡 should-fix — correctness (design B rain)
- **Where**: `src/ui/points/CookieCelebrationDialog.tsx:56` (with `RAIN` at lines 11-22).
- **Expected**: the rain unmounts after the last cookie to *finish* falls (plan step 9: "after `onAnimationEnd` of the
  last one"), so every cookie completes its fall.
- **Actual**: the handler sits on the last array entry (`left 94`, ends at 0.8 + 1.7 = 2.5 s), but entries `left 38`
  (1.0 + 2.2 = 3.2 s), `left 78` (3.0 s) and `left 17` (2.7 s) end later. Harness timeline at ~2.75 s: three cookies
  still at y ≈ 77-108 px inside the 120 px band, then all rain `<img>`s vanish at once.
- **Fix instruction**: attach `onAnimationEnd` to the entry with the largest `delay + dur` (compute the index once from
  `RAIN`, e.g. `const LAST = RAIN.reduce(...)`), or drop the handler and rely on the 3.5 s timer (which already exceeds
  3.2 s). Add a unit test that the index chosen ends last (or that `RAIN_TIMEOUT_MS` > max end time if the handler goes).

#### Issue 2 — 🟡 should-fix — correctness (navigation)
- **Where**: `src/ui/points/CookieCelebrationDialog.tsx:155-161`.
- **Expected**: **See history** goes to My Portal → Cookies with a client navigation, like every other in-app link in
  the signed-in shell (`AppShellView.tsx:204` and `ChatPushHintView.tsx:22-28` use `next/link` `Link`, the latter with
  the same `onClick={onDismiss}` pattern).
- **Actual**: a plain `<a href>` does a full document load: the whole signed-in app re-bootstraps (token restore,
  `/api/me`, every provider remounts, a new celebration mount check). Plain anchors are used only on signed-out auth
  pages.
- **Fix instruction**: import `Link` from `next/link` and render `<Link href={portalTabHref("/portal", "points")}
  onClick={onClose} className=…>`. Keep the static-markup test (`href="/portal?tab=points"` before Yay!) green.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/lib/points/celebration*.ts` import only `@/lib`; ui files import lib via `@/` and ui relatively; no
  `src/server` import; `pnpm check:layers` clean.
- R4: 25 changed source files, all in the plan's file list (the plan's "16 new" is a miscount; 15 new + 10 modified);
  no out-of-plan file.
- R5: new logic has tests (selection, marker, lines, copy, gate, flow, dialog markup, api limit, formatDayMonth,
  whatsNewOpen).
- R6: only own reads (`/api/points/me/history`, `/api/points/settings`) through the token-bearing `apiFetch`; no
  cross-org read; marker keyed per (sub, org); an org switch remounts the shell.
- R3/R7: untouched. D36: all text from `src/ui/copy/cookie-celebration.ts`; `alt=""` carries `copy-ok`.

### Blockers from review agents
None.

### Nits (do not block)
- `CookieCelebrationProvider.tsx:148`: re-requesting a check by dispatching `{ type: "mount" }` works but reads oddly;
  a dedicated `recheck` event (same reducer branch) would be clearer.
- `.cc-rain` gets `position: absolute` only inside the `no-preference` media block; harmless today because the rain is
  not mounted under reduced motion, but moving the positioning out of the media block is more robust.
- Plan "16 new" files count is 15.

### Ming verification after merge
- Look and feel of design B on a real device: rain, hero pop, dark theme and season palettes, 16/48 px sprites.
- A screen reader on a real device reads the title and lines when the dialog opens.
- Two tabs of the same browser: only one shows the celebration (OQ-215).
- End to end against a real backend in `pnpm dev` (plan step 15): own first + early check-in, a colleague's cookie
  after navigation, grant and approved mission, a lounge spend shows nothing, points off shows nothing.

### Follow-ups (out of scope)
- After own check-in the balance bump and `ownCheckIn` can both request a check; the in-flight guard turns that into
  one extra history read (noted in impl-log).

## Attempt 2 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer, commit 061fde6a)
- `pnpm typecheck` — exit 0, no errors.
- `pnpm check:layers` — exit 0, "check-layers: 2115 files, no violations".
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm test` — exit 0, "Test Files 828 passed | 1 skipped (829); Tests 8498 passed | 7 skipped (8505)" (+1: the
  `LAST_RAIN_INDEX` test).
- `pnpm build` — exit 0.
- Browser harness (same as attempt 1, rebuilt on this commit; `next/link` bundled as the App Router variant inside an
  `AppRouterContext` with a stub navigator that records `navigate(href, mode)`), Playwright Chromium at 390 px.

### Acceptance criteria
All criteria from attempt 1 stand; the code they cite is unchanged (attempt 2 touches only
`CookieCelebrationDialog.tsx`, its test and impl-log). Changes re-verified:
- [x] Issue 1 (rain cut mid-fall) — fixed. `CookieCelebrationDialog.tsx:26-29` computes `LAST_RAIN_INDEX` as the
  largest `delay + dur` (index 3, `left 38`, ends at 3.2 s); line 62 puts `onAnimationEnd` on it; test "the rain ends
  with the cookie that lands last". Harness timeline (250 ms steps): every cookie reaches `translateY(124px)` (below the
  120 px band) before the rain unmounts; the last sample before removal shows only index 3 still falling (111 px), then
  0 rain images. The 3.5 s timer remains a backstop.
- [x] Issue 2 (See history full reload) — fixed. `CookieCelebrationDialog.tsx:161-167` uses `Link` from `next/link`
  with `onClick={onClose}`. Harness: click → `navigate("/portal?tab=points", "push")`, the dialog closes, no document
  load (a window flag survives, `location` unchanged, no console errors); keyboard Enter on the focused link behaves the
  same. Static-markup test still asserts `href="/portal?tab=points"` before Yay!. The marker had already moved on open
  (still the newest id after the click).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `next/link` in a ui file, as in `AppShellView.tsx` and `ChatPushHintView.tsx`; check:layers
clean. R4: attempt 2 changes only the two files named in REWORK plus impl-log. R5: the rain fix has a test.

### Blockers from review agents
None.

### Nits (do not block)
- The `LAST_RAIN_INDEX` test pins the literal `3`; asserting that `RAIN[LAST_RAIN_INDEX]` has the maximum end time (or
  that `RAIN_TIMEOUT_MS` exceeds it) would survive a change to `RAIN`.
- Attempt 1 nits (recheck via `mount` event name, `.cc-rain` positioning inside the media block, plan's "16 new" count)
  remain unaddressed, as allowed.

### Ming verification after merge
Unchanged from attempt 1: design B look and feel on a real device (rain, pop, dark theme, season palettes, 16/48 px),
a real screen reader, two tabs of one browser (OQ-215), and the end-to-end run against a real backend in `pnpm dev`
(own check-in, a colleague's cookie, grant and mission, lounge spend shows nothing, points off shows nothing).

### Follow-ups (out of scope)
- Unchanged from attempt 1.
