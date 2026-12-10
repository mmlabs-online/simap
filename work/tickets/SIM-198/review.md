## Attempt 1 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer)
Run in `/home/user/wt-SIM-198` at 55921b62.
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck`: exit 0. Types generated, tsc reported no errors.
- `pnpm check:layers`: exit 0. "check-layers: 2097 files, no violations".
- `pnpm test`: exit 0. Test Files 820 passed | 1 skipped (821); Tests 8433 passed | 7 skipped (8440). This matches impl-log.
- `pnpm build`: exit 0. "Compiled successfully", 37/37 static pages.
- `pnpm test:db`: not run. The diff touches no `src/server/**`, `src/app/api/**`, `db/**` or `src/lib/validate/**`. It changes one lib file, `src/lib/music/lounge-view.ts`, which is pure display code. The claim holds.

### Acceptance criteria
- [x] AC1: prices and balance show on Add, Upload and Skip while points are on, and nowhere while points are off. Evidence:
  - `LoungePanel.test.tsx` "points on: balance line, restart note and priced tabs" and "points off: no cookie, no balance, no restart note, plain tab labels".
  - `LoungePanel.test.tsx` "zero prices read free".
  - `LoungeUploadForm.test.tsx:94`.
  - `lounge-cost.test.ts:92` and `:101`.
  - `cookie-copy.test.ts:36`.
- [x] AC2: a paid skip needs a confirm and a free own skip does not. Evidence:
  - `LoungePanel.test.tsx` "an open confirm is a labelled group…" and "own head with points on reads Skip (free) with no confirm…".
  - `lounge-cost.test.ts:101`.
  - `lounge-actions.test.ts:267`.
- [ ] AC3: a short balance disables the action with a reason, and `price_changed` refreshes the prices. The disabled states are met:
  - `lounge-cost.test.ts:65`, `:79`;
  - `LoungePanel.test.tsx` "a short balance blocks Add rows…" and "a short balance disables the paid Skip…";
  - `LoungeUploadForm.test.tsx:104`;
  - `lounge-actions.test.ts:249`, `:292`;
  - `lounge-upload.test.ts:171`.

  The price contract fails for one path, see Issue 1: a free skip of another member's item sends no `expectedPrice`, so the server cannot answer `price_changed` for it.
- [x] AC4: no screen names the skipper, and history shows the refund row anonymously. Evidence:
  - The copy functions `skipped(title)`, `skipConfirm(title, price, spend)` and `skipAria(visible, title)` take no name (`src/ui/copy/music.ts:100-117`).
  - The skip result is reduced to `skipped: boolean` (`lounge-actions.ts:110-117`).
  - `LoungePanel.test.tsx` checks that the confirm question has no member name.
  - `HistoryList.test.tsx:50` shows the music rows with the title, no granter line and no Reverse.
- [x] AC5 (automated part): keyboard and screen-reader support. Evidence:
  - The Skip `aria-label` starts with its visible text and names the track.
  - The confirm is a `role="group"` with `aria-labelledby`.
  - Every new button has `min-h-11` (`LoungePanel.tsx:505,514,523`, `LoungePrice.tsx:33`).
  - The balance line is plain text, not a live region.
  - The priced tabs have no truncating class.
  - `cancelOnEscape` is on the confirm group.
  - The focus effect is at `LoungePanel.tsx` SkipControl: Keep on open, Skip on cancel.

  The 390 px and real-keyboard run is manual and moves to Ming's after-merge steps. I found no code reason it would fail: the tabs use `break-words`, the head `<li>` gets `flex-wrap`, the confirm takes `basis-full` and the buttons wrap.
- [x] AC6: the stale skip (200 with `skipped:false`) is handled. Evidence: `lounge-actions.test.ts:282`, `lounge-api.test.ts:50`, `:66`.
- [x] AC7: request ids follow D168. Evidence:
  - `lounge-cost.test.ts:121`, `:139`, `:146`.
  - `lounge-actions.test.ts:227`: after `unavailable` the id is reused; after a refusal, a success or another track a new id is minted.
  - `lounge-api.test.ts:40`, `:130`.
  - Upload keeps `reqRef` on an unknown outcome and clears it on a definite answer and on `reset()` (`useLoungeUpload.ts:52-60,81`).

### Issues
#### Issue 1 — 🔴 blocker — correctness / unconsented charge (OQ-200, D183)
- **Where**: `src/ui/music/LoungePanel.tsx:533` (`else p.onSkip(null);`) together with `src/ui/music/lounge-actions.ts:115`.
- **Expected**: OQ-200 says every add, upload and skip request carries the price the member saw. The plan (Approach 5, Q6) shows another member's item at skip price 0 as "Skip (free)" with no confirm. That request must still send `{ expectedPrice: 0 }`. Then, if the price rose to N in the meantime, the server answers 409 `price_changed` and charges nothing.
- **Actual**: the non-confirm branch calls `onSkip(null)` for another member's free skip, so the action sends `{}`. `planSkip` (`src/lib/points/music-charge.ts:55`) checks the price only when `expectedPrice !== null`. If the skip price changes from 0 to N after the panel loaded the prices, the member pays N cookies after seeing "Skip (free)", with no confirm.
- **Fix instruction**:
  1. In `SkipControl`'s non-confirm branch, call `p.onSkip(p.own ? null : 0)`. A cleaner option is to have `skipControl` return the price to send (`expectedPrice: number | null`; null for one's own item, otherwise `skipPrice(prices)`) and use that.
  2. Add a test in `lounge-actions.test.ts`: `skip(..., { own: false, expectedPrice: 0 })` sends `{ expectedPrice: 0 }`. This works today; the test pins the action contract.
  3. Add a view test: clicking or rendering the free Skip on another's item at price 0 passes `0` to `skip.onSkip`. The view uses `renderToStaticMarkup`, so assert through `skipControl`'s returned price, or extract the click handler's argument into the pure `skipControl` result and test it in `lounge-cost.test.ts`.

### Implementer deviations, judged
1. Skip is hidden on another member's item while points are off. This is not a deviation: the ticket scope, OQ-203 and the plan (`lounge-view.ts` gate) require it. Accepted.
2. The "no name in actions" test was dropped as vacuous. Accepted. The actions take only `{ id, title }`, and the copy functions take no name parameter (verified). The panel test covers the confirm text.
3. Signature changes: `requestIdFor` has no `same` argument, `costCheck` returns a discriminated result, and `skipControl` returns `text` plus `priceShown`. All are internal, behaviour matches the plan, and all are tested. Accepted.
4. There is no `useLoungeCost` hook test. Accepted for this ticket, because the repo has no hook-test pattern and the transitions are tested in `lounge-cost.ts`. The hook does hold one untested rule: it keeps the last balance while reloading. See the nit.
5. The 390 px and keyboard check is manual. Accepted as Ming's after-merge verification (below). The code review found no reason it would fail.

### Rules (CLAUDE.md)
No violations found.
- R1: the new files sit in `src/ui/music/**` and import only ui and `@/lib`. `lounge-view.ts` stays pure lib. `check:layers` is clean.
- R3: no config or secrets.
- R4: every changed source file is in the plan's file list, there are no out-of-plan files, and no High path is touched.
- R5: the checks are green and the new logic is tested; Issue 1 adds a missing case.
- R6, R7, R2: not touched. The change is client only and the balance is read from the current org's `/api/points/me`.
- D36: all words are in `src/ui/copy/music.ts`. The no-literals test passes.

### Blockers from review agents
None.

### Nits (do not block)
- `musicCopy.lounge.priceFree` (`src/ui/copy/music.ts:90`) is unused. `priced` and `addLabelPriced` hard-code `"free"` instead of using it.
- `LoungePrice.tsx:16-18` and `:46-47` rebuild "N cookie(s)" from `cookieNumber` and `cookieWord` instead of `cookies()`. The output is the same; this is fine because the icon must sit between the separator and the amount.
- Inside the open confirm, the "Skip for N cookies" button can become `aria-disabled` (for example after a balance reload) with no linked reason. The question would then read "…; -1 cookies left after." In today's flows this is practically unreachable, because opening Add or Upload closes the confirm.
- `useLoungeCost.ts:39` calls `gate.refresh()` whenever the gate is still `unknown` and the lounge read says on (`gate.on` is false while unknown), which sends a redundant settings request. This is harmless.
- `useLoungeCost.ts:33-37` merges the last ready balance into the reloaded cost. That is a small pure rule; it could move into `lounge-cost.ts` with a test.
- In a points-off org whose settings read fails, Add and Upload are blocked with "Prices or your cookies could not be loaded." This is the approved fail-closed behaviour (Q9, A6), but it puts cookie wording on screen in a points-off org.

### Follow-ups (out of scope)
- A hook test pattern (`renderHook`) for `useLoungeCost` and other `use*` hooks.
- Server hardening, if Ming wants it: require `expectedPrice` on a skip of another member's item while points are on. That would make the client bug in Issue 1 impossible. It is SIM-196's contract, so it needs a new ticket.

### Ming verification after merge
Release SIM-194..SIM-198 together. Use a window 390 px wide.
- In an org with points on, with two members A and B checked in to one lounge:
  - A adds a track. A's balance line drops by 1, and A's history shows "Track queued".
  - B skips it through "Skip · 2 cookies" and the confirm. B's balance drops by 2. A's panel shows the next track and never B's name. A's history shows "Track refund" with the title and no name.
  - A skips their own playing track with "Skip (free)". No confirm opens and the balance is unchanged.
- In an org with points off: no prices, no balance line and no restart note show. Skip appears only on one's own playing track and reads "Skip".
- Keyboard at 390 px:
  - The three tabs ("Add · 1 cookie", "Upload MP3 · 2 cookies", "My uploads") show their full text, wrapped and with no ellipsis.
  - Tab reaches Skip. Enter opens the confirm and focus lands on "Keep playing". Esc closes it and focus returns to Skip.
  - The confirm wraps under the title, and the balance line wraps.

## Attempt 2 — 2026-12-10
Verdict: REWORK

### Checks (run by reviewer)
Run in `/home/user/wt-SIM-198` at 384ba363.
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck`: exit 0. Types generated, tsc reported no errors.
- `pnpm check:layers`: exit 0. "check-layers: 2097 files, no violations".
- `pnpm test`: exit 0. Test Files 820 passed | 1 skipped (821); Tests 8434 passed | 7 skipped (8441). This matches impl-log (one test more than attempt 1).
- `pnpm build`: exit 0. "Compiled successfully", 37/37 static pages.
- `pnpm test:db`: not run. The rework touches no `src/server/**`, `src/app/api/**`, `db/**` or `src/lib/validate/**`.

### Scope of the rework
`git diff 58f62ceb..384ba363` changes only `src/ui/copy/music.ts` (unused `priceFree` removed, verified no other use in `src/`), `src/ui/music/LoungePanel.tsx:533`, `src/ui/music/lounge-actions.ts:104,115`, `src/ui/music/lounge-actions.test.ts`, and the ticket's `impl-log.md` / `ticket.md`. `git diff 55921b62..HEAD` adds only those plus the attempt-1 `review.md` and `security-review.md`. Nothing else changed since attempt 1. No High path, no out-of-plan file.

### Issue 1 (attempt 1) — code fixed, panel test missing
- Code: fixed. `LoungePanel.tsx:533` now calls `p.onSkip(expectedPriceOf(p.cost, skipPrice))`, and `lounge-actions.ts:115` sends `{ expectedPrice }` whenever it is not null. So another member's item at price 0 with points on sends `{ expectedPrice: 0 }`, and points off sends `{}` (`expectedPriceOf` returns null unless on, `lounge-cost.test.ts:55-62`). The paid confirm path is unchanged (`p.onSkip(p.confirm!.price)`).
- Own skip with points on now also sends the price. The server ignores it for one's own item (`src/lib/points/music-charge.ts:55`, `planSkip` returns early on `own`; `validateLoungeSkipBody` accepts `{ expectedPrice: n }`). This is safe and also narrows the security review's stale-`own` case. Accepted.
- Action tests: `lounge-actions.test.ts` "skip: own with points off sends {}…" and "skip: another's free item sends expectedPrice 0; own with points on sends its price" pin the action contract (both cases pass in my run).
- Missing: step 3 of the attempt-1 fix instruction (a view-level test that the free Skip on another's item passes `0`) was not done, and impl-log does not say why. The bug lived at `LoungePanel.tsx:533`, and no test covers that line: `LoungePanel.test.tsx` only renders with `renderToStaticMarkup` and passes `onSkip: noop` (line 62). Reverting line 533 to `p.onSkip(null)` would leave every test green, so the blocker can come back silently.

### Issues
#### Issue 2 — 🔴 blocker — R5, regression evidence for Issue 1
- **Where**: `src/ui/music/LoungePanel.tsx:533` (untested click argument); `src/ui/music/lounge-cost.ts:99-120` (`skipControl`).
- **Expected**: a test fails if the non-confirm Skip click on another member's free item sends anything but `0`, or if points off sends anything but `null`.
- **Actual**: only the action layer and `expectedPriceOf` are tested; the panel's choice of argument is not.
- **Fix instruction** (pick one, the first is smaller):
  1. Add `send: number | null` to the `SkipControl` result in `lounge-cost.ts` (`expectedPriceOf(o.cost, skipPrice)` for the non-confirm cases: null when off, the skip price when on, own or not). In `LoungePanel.tsx:533` call `p.onSkip(ctl.send)`. In `lounge-cost.test.ts` assert `send` is `0` for another's item at skip price 0 (points on), `null` for own with points off, and the skip price for own with points on.
  2. Or add a clicking test for `LoungePanelView` using the repo's existing click pattern (see `src/ui/kudos/ThanksButton.test.tsx`): another's head at skip price 0 with points on, click "Skip (free)", expect `skip.onSkip` called with `0`; points off own head, expect `null`.
- Do not change any other behaviour.

### Acceptance criteria
- [x] AC1, AC2, AC4, AC5 (automated part), AC6, AC7: unchanged since attempt 1; the rework does not touch their code paths, and their tests still pass.
- [ ] AC3: code now meets the price contract for every skip path; the panel-level evidence is missing (Issue 2).

### Rules (CLAUDE.md)
No violations in the rework. R1 clean (`check:layers`), R3/R6/R7/R2 not touched, R4 in scope, D36 copy test passes. R5: see Issue 2.

### Blockers from review agents
None new. The security review's 🟡 (same as attempt-1 Issue 1) is fixed in code as it suggested (drop the `!s.own` condition, send the shown price).

### Nits (do not block)
- The attempt-1 nits other than `priceFree` remain (LoungePrice rebuilding "N cookie(s)", negative "left after" in an open confirm, redundant `gate.refresh()`, untested balance merge in `useLoungeCost.ts:33-37`, cookie wording in a points-off org on settings failure).
- `lounge-actions.ts:104` doc comment exceeds the usual line width; oxfmt accepts it.

### Follow-ups (out of scope)
- As attempt 1: a `renderHook` pattern for `use*` hooks; server hardening to require `expectedPrice` on a skip of another member's item while points are on (new ticket, SIM-196 contract).
- Security review note: Add and Upload could send `expectedPrice: 0` while points are off to close the off-to-on window.

### Ming verification after merge
Release SIM-194..SIM-198 together. Use a window 390 px wide.
- In an org with points on, with two members A and B checked in to one lounge:
  - A adds a track. A's balance line drops by 1, and A's history shows "Track queued".
  - B skips it through "Skip · 2 cookies" and the confirm. B's balance drops by 2. A's panel shows the next track and never B's name. A's history shows "Track refund" with the title and no name.
  - A skips their own playing track with "Skip (free)". No confirm opens and the balance is unchanged.
- In an org with points off: no prices, no balance line and no restart note show. Skip appears only on one's own playing track and reads "Skip".
- Keyboard at 390 px:
  - The three tabs ("Add · 1 cookie", "Upload MP3 · 2 cookies", "My uploads") show their full text, wrapped and with no ellipsis.
  - Tab reaches Skip. Enter opens the confirm and focus lands on "Keep playing". Esc closes it and focus returns to Skip.
  - The confirm wraps under the title, and the balance line wraps.

## Attempt 3 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
Run in `/home/user/wt-SIM-198` at 3240b461, clean working tree.
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck`: exit 0. Types generated, tsc reported no errors.
- `pnpm check:layers`: exit 0. "check-layers: 2097 files, no violations".
- `pnpm test`: exit 0. Test Files 820 passed | 1 skipped (821); Tests 8434 passed | 7 skipped (8441). The count is the same as attempt 2 because the new assertions sit inside existing `skipControl` tests; `lounge-cost.test.ts` alone: 10 passed.
- `pnpm build`: exit 0. "Compiled successfully", 37/37 static pages.
- `pnpm test:db`: not run. The rework touches no `src/server/**`, `src/app/api/**`, `db/**` or `src/lib/validate/**`.

### Scope of the rework
`git diff f07a6758..3240b461` changes only `src/ui/music/lounge-cost.ts` (+3), `src/ui/music/LoungePanel.tsx` (1 line), `src/ui/music/lounge-cost.test.ts` (+4), and the ticket's `impl-log.md` / `ticket.md` (state REWORK to REVIEW). All three code files are in the plan. No High path, no out-of-plan file.

### Issue 2 (attempt 2) — resolved
- `lounge-cost.ts:96-97,111`: `SkipControl.send` is `expectedPriceOf(o.cost, skipPrice)`, so it is null unless points are on, else the skip price. This is the same value the panel computed in attempt 2, so behaviour is unchanged.
- `LoungePanel.tsx:533`: the non-confirm click now calls `p.onSkip(ctl.send)`.
- `lounge-cost.test.ts:97,100,109,116` assert `send` 2 for own with points on, null for own with points off, 2 for another's paid item, and 0 for another's free item. A regression of `send` (for example to null) fails these `toMatchObject` / `toBeNull` assertions. impl-log Attempt 3 records the same mutation: 2 tests failed. That matches the two `it` blocks that hold the assertions.
- Confirm branch: unchanged and correct. `LoungePanel.tsx:503` still sends `p.confirm!.price`, the price captured by `p.onAsk(ctl.priceShown)` at line 532 when the confirm opened. It does not send the live price, as intended.

### Acceptance criteria
- [x] AC1, AC2, AC4, AC5 (automated part), AC6, AC7: unchanged since attempt 1; their tests still pass.
- [x] AC3: the price contract holds on every skip path. The action layer is pinned by `lounge-actions.test.ts` and the panel's sent value by `skipControl.send` in `lounge-cost.test.ts`.

### Rules (CLAUDE.md)
No violations. R1 clean (`check:layers`), R2/R3/R6/R7 not touched, R4 in scope, R5 met (checks green, new field tested).

### Blockers from review agents
None.

### Nits (do not block)
- `LoungePanel.tsx:533` itself is still not exercised by a click test; a direct edit to that line (e.g. back to `p.onSkip(null)`) would stay green. Option 1 accepted this residual: the line now only forwards a tested value.
- The attempt-1 and attempt-2 nits remain as listed there.

### Follow-ups (out of scope)
- As attempt 2: a `renderHook` / click-test pattern for the lounge panel and hooks; server hardening to require `expectedPrice` on a skip of another member's item while points are on (new ticket, SIM-196 contract); Add and Upload sending `expectedPrice: 0` while points are off.

### Ming verification after merge
Release SIM-194..SIM-198 together. Use a window 390 px wide.
- In an org with points on, with two members A and B checked in to one lounge:
  - A adds a track. A's balance line drops by 1, and A's history shows "Track queued".
  - B skips it through "Skip · 2 cookies" and the confirm. B's balance drops by 2. A's panel shows the next track and never B's name. A's history shows "Track refund" with the title and no name.
  - A skips their own playing track with "Skip (free)". No confirm opens and the balance is unchanged.
- In an org with points off: no prices, no balance line and no restart note show. Skip appears only on one's own playing track and reads "Skip".
- Keyboard at 390 px:
  - The three tabs ("Add · 1 cookie", "Upload MP3 · 2 cookies", "My uploads") show their full text, wrapped and with no ellipsis.
  - Tab reaches Skip. Enter opens the confirm and focus lands on "Keep playing". Esc closes it and focus returns to Skip.
  - The confirm wraps under the title, and the balance line wraps.
