# Review — SIM-199

## Attempt 1 — 2026-12-11
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2124 files, no violations".
- `pnpm format:check` — exit 0.
- `pnpm test` — exit 0, "Test Files 831 passed | 1 skipped (832)", "Tests 8534 passed | 7 skipped (8541)" (matches impl-log).
- `pnpm build` — exit 0, route list shows `ƒ /missions/rules`.
- 390 px render (reviewer harness: `CookieRulesView` via `renderToStaticMarkup` with every auto rule on, 3-4 digit prices, 20+ missions, a hidden 5000 item; both built CSS chunks; Playwright 390x800): `scrollWidth 390 = innerWidth 390`, 0 `<table>`, every amount span is one line (height 20 = line-height 20) with the same right edge (357 px); the hidden 5000 item is not in the range ("1–1,000 cookies"). Off state renders the h1 + off card only. Screenshots `.cache/review-rules-390.png`, `.cache/review-off-390.png` (not committed). The cookie sprite does not load in a static render (empty box), expected.

### Acceptance criteria
- [ ] AC1 Only rules that are on, correct amounts, cutoff (UTC+7), prices (0 = free) — FAILED on the Send a cookie limits, see Issue 1. The rest is met: rules off are not listed (`cookie-rules-rows.ts:78-110`, test `cookie-rules-rows.test.ts:40` "each auto rule on/off", `:74` "no auto rule on"); first and early check-in are independent and early is strictly before the cutoff, matching `src/server/presence/presence.ts:226-232,317-328` and `src/lib/points/auto.ts:32-34` (`beforeCutoff` is strict; label "before HH:MM"); "On top of" only when both are on (`cookie-rules-rows.ts:91`, test `:58`); cutoff formatting test `:67`; price 0 → free test `:111`; view shows "free" without icon (`CookieRulesView.tsx:22-29`).
- [ ] AC2 Refund wording matches the running refund rules — FAILED, see Issue 2. Lines 2-5 match `src/lib/music/lounge.ts:22-24` (`refundAmount`), `:71-93` (`refundsOf`, `exitRefunds`), `:167-175` (`dropRefund`), `src/server/music/lounge.ts:192-199,244-248` and D183 (upload never refunded, restart without refund). Line 1 does not match own skips.
- [x] AC3 Grant limits never render; key set pinned — `src/lib/points/history.test.ts:69-95` is a literal sorted list of the 16 keys plus an explicit absence check of `managerGrantCap`, `managerMonthlyBudget`, `adminGrantCap`; the strict reader copies only the 16 keys (`points-member-api.ts:86-108`), test `points-member-api.test.ts` "publicSettings: valid body → the 16 keys only" (extras `managerGrantCap: 777`, `foo` dropped); `cookie-rules-rows.test.ts:168` "no grant limit in the output". The strict reader rejects missing/bad keys (table test, 11 cases, `code: "internal"`); `settings()` / `readSettings` are untouched (`points-member-api.ts:66-69,213`, test "settings() is unchanged").
- [x] AC4 Points off: page not shown — `CookieRulesView.tsx:96-107` (gate off, or ready with `rules === null`) renders h1 + "Cookies are turned off" only; `buildCookieRules` returns null when `!enabled` (`cookie-rules-rows.ts:76`, test `:36`); container calls `markOff` on `enabled === false` or `points_off` (`CookieRulesPage.tsx:52-56`); test `CookieRulesView.test.tsx:25`; reviewer render confirmed. Same pattern as `/missions/ranking` (plan A6, accepted default).
- [x] AC5 390 px layout and a11y — one column, no table, no horizontal scroll, amounts `shrink-0 whitespace-nowrap text-right` and never wrap (reviewer render above; `CookieRulesView.tsx:61-65`, test `CookieRulesView.test.tsx:64`); one h1 and three h2 with `section aria-labelledby` and labelled lists (`:79-87,133,140,156`, test `:54`); links are `next/link` with descriptive text and `min-h-11` (`:18-19,55-59`, test `:72`); sr-only "Reward:" / "Price:" prefixes, decorative icon. See Nit 1 for the refund list.

Other points checked: hidden wardrobe items are filtered (`cookie-rules-rows.ts:48-50`, test `:137`); singular/plural for missions, priced items, price range, cookies (`cookie-rules.test.ts`); "More than 20 open missions" when truncated (A3).

### Issues
#### Issue 1 — 🔴 blocker — copy does not match behaviour (Send a cookie limits)
- **Where**: `src/ui/copy/cookie-rules.ts:48-49`; tests `src/ui/points/cookie-rules-rows.test.ts:91-98`, `src/ui/copy/cookie-rules.test.ts:16-17`.
- **Expected**: The weekly budget and the pair limit count **sends**, not cookies: `checkKudosLimits` compares `usedThisWeek` and `pairCount` (number of sends) with `kudosWeeklyBudget` / `kudosPairLimit` (`src/lib/points/kudos.ts:43-59`), and each send credits `kudosPoints` cookies. The product already says "sends" (`src/ui/copy/kudos.ts:14,17,23-26`: "Sends left this week: 2 of 3.", "limit of 2 sends"). Spec PTS-13 says "You can send N per week ... at most M per month" with no unit.
- **Actual**: With the defaults (`kudosPoints 5`, budget 3, pair 2) the row reads "+5 cookies" / "You can send 3 cookies per week" / "The same two people can exchange at most 2 cookies per month" (visible in the 390 px screenshot). A member would read 3 cookies a week, while they can make 3 sends worth 15 cookies; the pair line is wrong the same way.
- **Fix instruction**: Count sends with the existing singular/plural pattern, e.g. `budget: (n) => \`You can send a cookie ${n} ${n === 1 ? "time" : "times"} per week (Monday to Sunday).\`` and `pair: (n) => \`The same two people can exchange at most ${n} ${n === 1 ? "send" : "sends"} per month.\`` (or equivalent wording using "send/sends"; no `cookies(n)` there). Update both tests to the new strings, keeping a 1 / many case for each.

#### Issue 2 — 🔴 blocker — refund wording does not match the running rule for own skips (AC2)
- **Where**: `src/ui/copy/cookie-rules.ts:79-80` (`refunds.skipped`); test `src/ui/points/cookie-rules-rows.test.ts:124-131`.
- **Expected**: A skip refunds only when someone else skips the track: `planSkip` returns `refund: 0` for `own` (`src/lib/points/music-charge.ts:53`), else `Math.ceil(paid / 2)` (`:58`). The page also lists "Skip your own track: free".
- **Actual**: "If your track is skipped, you get back half of what you paid to queue it, rounded up." A member who skips their own paid, playing track reads that they get half back, and gets nothing.
- **Fix instruction**: Change the line to "If someone else skips your track, you get back half of what you paid to queue it, rounded up." and update the expected string in the "refund lines match the running rules" test. Mention this wording difference with the other A1 flags in the PR.

### Rules (CLAUDE.md)
- R1: no violations (`page.tsx` imports only `@/ui`; ui files import `@/lib` and `../` ui; `pnpm check:layers` clean).
- R4: every changed file is in the plan's file table; no out-of-plan change; no API, server, schema or board change.
- R5: checks green; new logic has tests (row builder, reader, copy, view, pinned keys). The two tests above pin the wrong strings and must change with the fix.
- R6: only member reads (`/api/points/settings`, `/api/missions`, `/api/wardrobe-items`), all token-scoped server routes, no server change; grant limits are dropped by the reader and never shown.
- D36: all page strings in `src/ui/copy/cookie-rules.ts`; fair-play lines reuse `pointsCopy.tab.*`.
- No other violations found.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 The refund `<ul>` (`src/ui/points/CookieRulesView.tsx:146`) has no label of its own (the other three lists use `aria-labelledby`). It sits inside the labelled "What costs cookies" section, so it is understandable; an `aria-label` from copy (e.g. "Refunds") would make it consistent with the brief "lists are labelled".
- 💭 The publicSettings "missing key" case sets the key to `undefined` instead of deleting it; works (JSON drops it, and the reader rejects `undefined`), but a `delete` would state the intent better.

### Follow-ups (out of scope)
- Missions nav highlight on `/missions/rules` was not checked in a running app (impl-log follow-up); check in SIM-200.
- Pre-existing `pointsCopy.tab.notEvaluated` has no final period ("... evaluate your work"), unlike the other fair-play lines; fix in a copy pass if wanted.

## Attempt 2 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer, at 1831db9d)
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2124 files, no violations".
- `pnpm format:check` — exit 0.
- `pnpm test` — exit 0, "Test Files 831 passed | 1 skipped (832)", "Tests 8534 passed | 7 skipped (8541)".
- `pnpm build` — exit 0, `ƒ /missions/rules` listed.
- 390 px re-render (same reviewer harness, new build CSS): `scrollWidth 390 = innerWidth 390`, 0 `<table>`, every amount one line with the same right edge; off state h1 + off card only. Screenshots `.cache/review2-rules-390.png`, `.cache/review2-off-390.png` (not committed).

### Acceptance criteria
- [x] AC1 — Issue 1 fixed: `src/ui/copy/cookie-rules.ts:48-51` now counts sends ("You can send a cookie 3 times per week (Monday to Sunday).", "The same two people can exchange at most 2 sends per month."), matching `src/lib/points/kudos.ts:43-59` and `src/ui/copy/kudos.ts`; singular/plural pinned in `cookie-rules.test.ts:16-22` (1 time / 3 times, 1 send / 2 sends) and `cookie-rules-rows.test.ts:91-98`. Rest of AC1 evidence unchanged from attempt 1.
- [x] AC2 — Issue 2 fixed: `cookie-rules.ts:82-83` "If someone else skips your track, you get back half of what you paid to queue it, rounded up." matches `planSkip` (`src/lib/points/music-charge.ts:53,58`); exact list pinned in `cookie-rules-rows.test.ts:124-131`. The other four lines unchanged and still match `src/lib/music/lounge.ts` and D183.
- [x] AC3 — unchanged from attempt 1 (literal pinned list `history.test.ts:69-95`; strict reader drops extras; `settings()` untouched).
- [x] AC4 — unchanged from attempt 1; re-render confirms the off state.
- [x] AC5 — unchanged from attempt 1, plus the refund list now has `aria-label="Refunds"` (`CookieRulesView.tsx:146`, copy `cookie-rules.ts:81`); all four lists in the page are labelled.

### Issues
None blocking.

### Rules (CLAUDE.md)
No violations found (R1, R4, R5, R6, D36 as in attempt 1; the fix touches only `src/ui/copy/cookie-rules.ts`, its test, `cookie-rules-rows.test.ts` and `CookieRulesView.tsx`, all plan files).

### Blockers from review agents
None.

### Nits (do not block)
- 💭 impl-log Attempt 2 is inaccurate in two places (not a check-result mismatch, so not a blocker): it quotes the kudos wording as "You can send 3 sends per week", but the code says "You can send a cookie 3 times per week"; and it says the missing-key test now removes the key, but `src/ui/points/points-member-api.test.ts:228` still reads `{ ...PUBLIC, kudosPoints: undefined }` (no change to that file since attempt 1). The test still proves the rejection, so this stays a nit; fix the log line or the test if convenient. It also records no check results for attempt 2 (the reviewer's run above is green).

### Follow-ups (out of scope)
- As in attempt 1: Missions nav highlight on `/missions/rules` (SIM-200); missing period in `pointsCopy.tab.notEvaluated`.
- PR should flag the plan's spec-vs-code wording choices (A1 refund lines incl. "someone else skips", A2 budget 0 hides Send a cookie, A6 in-page off card, kudos limits in sends).
