## Attempt 1 — 2026-12-17
Verdict: REWORK

Reviewed commit 908f649 (branch `claude/cool-sagan-8o7f6b`), diff `origin/main...HEAD` (merge base a1c0de0). origin/main is
now c549adca.

### Checks (run by reviewer)
- `pnpm format:check`: "All matched files use the correct format." exit 0
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: "check-layers: 2565 files, no violations", exit 0
- `pnpm test`: Test Files 1011 passed | 1 skipped; Tests 10809 passed | 7 skipped. exit 0
- `pnpm build`: exit 0
- `pnpm test:db src/server/lottery src/app/api/lottery src/server/points src/server/notifications` (local Postgres): Test Files 19 passed; Tests 434 passed. exit 0
- These match impl-log.md.
- `git merge-tree --write-tree HEAD origin/main`: **CONFLICT** in 4 files (Issue 1).

### Acceptance criteria
- [x] 1 Adding 581 when 158 is on the slip or held shows "Same as 1 5 8" and does not add it. Evidence: `picker.test.ts` › "addToSlip any_order: 581 over held 158 / slip 158 refused as same 158; exact keeps 581"; `LotteryBuySheet.test.tsx` › "same-set refusal shows 'Same as 1 5 8' (slip and held) as role=alert"; screenshot `buy-sheet-same-as-390.png` checked.
- [x] 2a Rule line for `any_order`, "This draw: exact order" for `exact` (panel, sheet, card). Evidence: `lottery.test.ts` › "ruleLine: any_order with prize, prize 0, exact"; `LotteryPanelParts.test.tsx` › "PanelHero shows the rule line…"; `SiLoteriCard.test.tsx` › "card shows the same rule line; missing matchRule reads as exact"; screenshots `panel-any-order.png`, `panel-exact.png`, `card-390.png`.
- [x] 2b Results show the 2-digit count. Evidence: `LotteryPanel.test.tsx` › "result row: three digit balls, 2-digit line on any_order with prize > 0; none on exact (labelled) or prize 0"; `panel-results.png`.
- [x] 3a 2-digit badge. Evidence: `ticket-outcome.test.ts` (5 tests); `SiLoteriCard.test.tsx` › "my results: sorted badged tickets, matched digits marked, prize split line"; `LotteryPanel.test.tsx` › "just-settled draw: my tickets with badges…"; `card-badges.png`. **Card part conflicts with main (Issue 1).**
- [x] 3b Notification reads as NTF-01. Evidence: `cookie-copy.test.ts` lottery_result cases (2-digit only, singular, both: "Jackpot +1,234, 2 digits on 3 tickets +300."); `notifications.test.ts` › "toNotificationDto keeps positive safe-integer twoDigitCount / twoDigitAmount, drops bad values".
- [x] 3c History line reads as PTS-05. Evidence: `history.db.test.ts` › "own history: an any_order prize row carries jackpotShare and twoDigitCount from the member's own tickets only" and "an exact prize row has twoDigitCount 0" (pass in my test:db run); `history.test.ts` › toHistoryItem / lotteryPrizeParts; `history-format.test.ts` › "prize rows name their parts…"; `history-prize.png`.
- [x] 4 No 2-digit winner name or map effect. Evidence: `winner-moment.test.ts` › "a result with twoDigitTicketCount > 0 and no jackpot winners gives no seats and no effects"; `lottery.test.ts` › "any_order: 'Any order wins' and a count of 2-digit tickets, never a 2-digit name"; `LotteryPanel.test.tsx` › "result rows never name 2-digit winners"; `KioskDisplay.test.tsx` › "any_order bubble…".
- [x] 5a Reduced motion, kiosk. Evidence: `kiosk-view.test.ts` › "reduced: the bubble is there at t0 with no rolling digits"; `kiosk-bubble-reduced.png`.
- [x] 5b Reduced motion, celebration. Evidence: `celebration.test.ts` › "lottery_prize with 2-digit parts → one lottery line with parts"; `CookieCelebrationDialog.test.tsx` › "a lottery line with both parts renders its text; reducedMotion has no rain and no pop"; `celebration-reduced.png`.
- Ming verification after merge (for the PR body, not verified here): buy reordered sets on a live `any_order` draw and watch a draw with a 2-digit win at the kiosk (bubble count, notification, My Portal badges); afterwards the history prize row and the celebration show both parts; if an `exact` draw is open at deploy, panel / Buy sheet / card read "This draw: exact order" and the limit text says 500.

### Issues
#### Issue 1 — 🔴 blocker — branch does not merge into main; main already has an overlapping implementation
- **Where**: `src/ui/gaming/SiLoteriCard.tsx`, `src/ui/gaming/SiLoteriCard.test.tsx`, `src/ui/copy/lottery.ts`, `src/app/dev/siloteri/page.tsx` (add/add). Cause: solo commit 94825495 "clearer SiLoteri slip chips and winning tickets in My last results (#537)", merged into main after this branch's base.
- **Expected**: the PR merges cleanly into `origin/main`, and the checks and screenshots describe the merged code.
- **Actual**: `git merge-tree` reports 4 conflicts. #537 already added to main the same feature this ticket builds for the card: `matchedDigitMask` in `src/lib/lottery/match.ts` (this branch adds `matchedMask` in `ticket-outcome.ts`), a `ResultTickets` list with "Jackpot" / "2 digits" tags and outcome sorting in `SiLoteriCard.tsx` (this branch adds `SettledTicketBalls`), `WinningNumber` balls, copy `card.ticketTag` / `card.ticketOutcome` / `card.myResultTickets` / `card.winningLabel` (this branch adds `badge.*` / `ticketSr`), and its own `/dev/siloteri` page (`?n=&held=&view=card`, with `LotteryBuyDemo.tsx` / `SiLoteriCardDemo.tsx`). Merging both as they are would leave two mask helpers, two badge components and two sets of badge copy.
- **Fix instruction**:
  1. Rebase `ticket/SIM-238` (this branch) onto the latest `origin/main`.
  2. Keep one implementation of each piece. Use one mask helper: either main's `matchedDigitMask` (then `ticket-outcome.ts` uses it, and the `digitsOf` export is dropped if unused) or `matchedMask` (then remove `matchedDigitMask` and its uses). Use one settled-ticket component for both the card and the panel's just-settled group (extend main's `ResultTickets` or replace it with `SettledTicketBalls`, not both). Use one set of badge / screen-reader copy in `lottery.ts`. Keep this ticket's additions: the prize split line `card.won(prizeParts(r))`, the "Exact order" label on exact rows and the rule line.
  3. Merge the two `/dev/siloteri` pages into one that keeps #537's views (`n`, `held`, `view=card`) next to the new `view=` params. Keep `page.test.tsx` (notFound outside development).
  4. Merge the conflicting tests in `SiLoteriCard.test.tsx` so that #537's assertions and this ticket's still hold, or record in impl-log which ones the consolidation replaces and why.
  5. Re-run every check plus `pnpm test:db src/server/lottery src/app/api/lottery src/server/points src/server/notifications`. Retake `card-390.png`, `card-badges.png`, `panel-results.png`, `panel-exact.png` and `panel-any-order.png` if the card or the badges look different after the merge. List the consolidation in impl-log under *Deviations*.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; new lib files are pure, and the server file keeps `import "server-only"`. R6: the new lateral subquery in `src/server/points/history.ts:52-57` is scoped by `t.org_id = l.org_id` and `t.member_id = l.member_id` (the caller's own row; `l.org_id = $1`, `l.member_id = $2`). It runs on own history only, and the admin views stay `lottery: null` (db test). R2 / R3 / R7: not touched. R4: every changed file is in the plan; `cookie-rules.test.ts` was planned but skipped, and impl-log justifies this (covered by `cookie-rules-rows.test.ts`). D36: all copy is in `src/ui/copy/*`.

### Blockers from review agents
Not run yet. `src/server/points/history.ts` matches the review trigger `src/server/`, so the orchestrator still owes the `security-ai-generated-code-auditor` run (`security-review.md`).

### Nits (do not block)
- `src/app/dev/siloteri/SiLoteriDemo.tsx:70`: with `rule=exact` the demo passes `matchRule: "exact"` to `myResult()` but keeps its `won_2` tickets. As a result, `panel-exact.png` shows "2 digits" badges on an exact draw, which production cannot produce. Override `myTickets` (won / lost only) for exact so the PR screenshot is not misleading.
- `src/ui/gaming/LotteryBuySheet.tsx:161`: after `draw_closed` the slip logic uses `any_order` (the override), but `<RuleLine draw={draw!} />` still shows the old selling draw's rule until the refetch. Assumption 3 accepts this as transient.
- `src/ui/copy/lottery.ts` `kiosk.result`: `full.length` counts UTF-16 units while `bubbleText` caps by code points. Harmless (it only decides whether to drop "Any order wins").
- `src/server/points/history.ts:48`: `(p.won::bigint * prize_per_ticket)::int` would raise on overflow above 2^31 and fail the whole history page. Not reachable with today's amounts.
- `kiosk-bubble-any-order.png` uses 2 hidden winners, so "Any order wins" is dropped (as planned). A shot with 0 jackpot winners would show the full spec string.

### Follow-ups (out of scope)
- `SiLoteriSection.tsx` `aria-describedby` points at a hint that is not always rendered; stale "500 per member" comment in `buy-plan.ts` l.12 (both already in impl-log).

## Attempt 2 — 2026-12-17
Verdict: PASS

Reviewed merge commit d9336bce (HEAD 879ff896 only moves `ticket.md` to REVIEW) on branch `claude/cool-sagan-8o7f6b`, diff
`origin/main...HEAD`. origin/main is c549adca.

### Issue 1 (attempt 1): fixed
- Merges cleanly: `git merge-base --is-ancestor origin/main HEAD` is true (origin/main is in the branch), and `git merge-tree --write-tree HEAD origin/main` exits 0 with no conflicts.
- One mask helper: only `matchedDigitMask` (`src/lib/lottery/match.ts:54`) is left. `matchedMask` and its test are gone, and `ticket-outcome.ts` no longer imports `digitsOf`. `SettledTicketBalls` calls `matchedDigitMask(t.number, drawn, rule)` (`src/ui/gaming/LotteryPanelParts.tsx:121`). Behaviour matches the old helper: on exact, all digits are marked when the ticket equals the number drawn (the same as "won"); any_order uses multiset overlap, covered by `match.test.ts` › "matchedDigitMask".
- One settled-ticket component: `ResultTickets`, `outcomeOf`, `OUTCOME_ORDER` and `CHIP` are gone from `src/`. The card (`SiLoteriCard.tsx:71`) and the panel (`LotteryPanel.tsx:92`) both use `SettledTicketBalls`. Main's `WinningNumber` balls stay.
- One set of badge copy: `card.ticketTag`, `card.ticketOutcome` and `card.myResultTickets` appear nowhere in `src/`. `badge.*` / `ticketSr` are kept, plus main's `card.winningLabel`.
- One `/dev/siloteri` page (`src/app/dev/siloteri/page.tsx`): `?view=card` with no `rule` goes to main's `SiLoteriCardDemo`, `?n=` / `?held=` with no `view` go to `LotteryBuyDemo`, and every other URL goes to `SiLoteriDemo`. `page.test.tsx` is unchanged and passes.
- Tests: main's card test is rewritten for the merged component (order, Jackpot and 2 digits tags, 5 marked digits) and still covers #537's intent. Main's "3 rows" assertion is kept, now counted by `Winning number 007`. Main's slip-chip test in `LotteryBuySheet.test.tsx` is kept and passes. impl-log Attempt 2 › Deviations records all of this.
- Attempt 1 nit fixed: with `rule=exact` the demo shows only won / lost tickets, and `panel-exact.png` no longer shows a "2 digits" badge.

### Checks (run by reviewer)
- `pnpm format:check`: "All matched files use the correct format." exit 0
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: "check-layers: 2567 files, no violations", exit 0
- `pnpm test`: Test Files 1011 passed | 1 skipped; Tests 10811 passed | 7 skipped. exit 0
- `pnpm build`: exit 0
- `pnpm test:db src/server/lottery src/app/api/lottery src/server/points src/server/notifications` (local Postgres): Test Files 19 passed; Tests 434 passed. exit 0
- These match impl-log.md Attempt 2.

### Acceptance criteria
Unchanged from attempt 1 and all still met; the same tests pass on the merged code. 3a (badges on the card) now has evidence from the merged code: `SiLoteriCard.test.tsx` › "my results: winning tickets first, matched digits filled, Jackpot / 2 digits tags, sr outcome text", `LotteryPanelParts.test.tsx` › "SettledTicketBalls", and the retaken `card-badges.png` / `card-390.png`.

### Screenshots (retaken, checked)
- `card-390.png` / `card-badges.png`: main's "Winning number" balls; tickets sorted Jackpot, then 2 digits, then lost; matched digits underlined; the prize split line; no horizontal overflow at 390 px.
- `panel-results.png`: just-settled group with the badges; result row shows "3 tickets matched 2 digits · 100 cookies each".
- `panel-exact.png`: "This draw: exact order", "Exact order" on the result rows, only a Jackpot badge.
- `buy-sheet-same-as-390.png`: main's slip-chip balls together with this ticket's "Same as 1 5 8." refusal and rule line.

### Scope
Every changed file is in the plan or is listed under Out-of-plan files. `LotteryBuyDemo.tsx` (from main) only gets `cap: 500, rule: "exact"` to fit the extended `LotteryBuy` type, which is justified. No High path is changed in `origin/main...HEAD`.

### Rules (CLAUDE.md)
No violations. R1: `check:layers` is clean. R4: the merge only resolves conflicts and merges the duplicate pieces. R5: checks are green and the merged logic has tests. D36: copy stays in `src/ui/copy/lottery.ts`.

### Blockers from review agents
`security-review.md`: no 🔴 and no 🟡 for the merge (section on d9336bce). That file has an uncommitted change in the working tree; the orchestrator should commit it with this review.

### Nits (do not block)
- `SiLoteriCard.tsx` `WinningNumber`: the drawn digits are flat circles (`size-7`), while the ticket balls next to them use the raised pill style, so the card mixes two ball styles. This comes from #537 and is cosmetic.
- `src/app/dev/siloteri/page.tsx`: `?view=card` with no `rule` gives the older #537 demo, but `?view=card&rule=…` gives the D219 demo. The header comment documents this; it is a little surprising, but dev-only.
- Attempt 1 nits that are still open: the `RuleLine` lag after `draw_closed`, the UTF-16 count in `kiosk.result`, the `::int` overflow in `history.ts`, and the 0-winner kiosk shot.

### Follow-ups (out of scope)
- Same as attempt 1: `SiLoteriSection.tsx` `aria-describedby`, and the stale "500 per member" comment in `buy-plan.ts`.

### Ming verification after merge (for the PR body)
- Buy reordered sets on a live `any_order` draw. Watch a draw with a 2-digit win at the kiosk (bubble count, notification, My Portal badges). Afterwards, check that the history prize row and the celebration show both parts. If an `exact` draw is open at deploy, the panel, Buy sheet and card read "This draw: exact order" and the limit text says 500.
