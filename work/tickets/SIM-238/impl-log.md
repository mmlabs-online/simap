## Attempt 1 — 2026-12-17

### Files touched
| File | Required because |
|---|---|
| src/lib/lottery/picker.ts, match.ts (export digitsOf) | any-order same-set rules, sorted slip, randomFree by rule (AC1, OQ-301/303) |
| src/lib/lottery/ticket-outcome.ts (new) | outcome, sort, matched-digit mask, prize parts (AC2, AC3) |
| src/lib/lottery/kiosk-view.ts, src/lib/chat/bubbles.ts | KIOSK_BUBBLE_CHARS and optional bubble cap (AC4) |
| src/lib/points/history.ts, celebration.ts | prize-row fields, lotteryPrizeParts, celebration parts (AC3c, 5b) |
| src/lib/notifications/build.ts | whitelist twoDigitCount/twoDigitAmount (AC3b) |
| src/server/points/history.ts | own-history lateral count of won / won_2 tickets (org + member scoped) |
| src/ui/copy/{lottery,api,notifications,cookie-rules,points,cookie-celebration}.ts | all new strings (D36) |
| src/ui/gaming/{useLotteryBuy,LotteryBuySheet,lottery-buy-flow,lottery-api,LotteryPanelParts,LotteryParts,LotteryPanel,SiLoteriCard,lottery-fixtures}.ts(x) | buy sheet, panel, card, results, badges |
| src/ui/points/{history-format,celebration-lines,cookie-rules-rows,points-member-api}.ts | labels, celebration line, PTS-13 |
| src/ui/roomlayout/KioskDisplay.tsx | kiosk bubble text with count |
| src/app/dev/siloteri/* (new), src/app/dev/kiosk/* | dev pages for screenshots |
| tests (listed below), work/tickets/SIM-238/screenshots/*.png | R5, UI PR evidence |

### Tests added / changed
- picker.test (any_order same/held/cap/randomFree), ticket-outcome.test (new), winner-moment, kiosk-view, notifications, history (lib), celebration, lottery copy, cookie-copy, cookie-celebration, history-format, celebration-lines, CookieCelebrationDialog, LotteryBuySheet, LotteryPanel, LotteryPanelParts, SiLoteriCard, lottery-api, lottery-buy-flow, KioskDisplay, cookie-rules-rows, points-member-api, dev siloteri page.test
- history.db.test: any_order prize row counts own tickets only; exact prize row twoDigitCount 0; admin lottery null.
- Existing expectations updated where behaviour changed (prize row has jackpotShare/twoDigitCount fields, result digits as balls, copy labels).
- Skipped: cookie-rules.test.ts (covered by cookie-rules-rows.test).

### Checks (actual output summary)
- typecheck + check:layers: exit 0, "check-layers: 2565 files, no violations"
- format:check: "All matched files use the correct format."
- test: Test Files 1011 passed | 1 skipped; Tests 10809 passed | 7 skipped
- build: exit 0
- test:db src/server/lottery src/app/api/lottery src/server/points src/server/notifications: 19 files, 434 tests passed

### Deviations
- KIOSK_BUBBLE_CHARS is 64, not 60: the spec string "Draw #12: 4 7 2 · Any order wins · 8 tickets matched 2 digits" is 61 chars. copy imports the constant. In the screenshot the bubble wraps to 3 lines inside the cloud, no overflow above the art.
- lottery-fixtures defaults unchanged (new `myResult` builder only) to keep existing tests; demo passes matchRule explicitly.
- `buy.issue.same` not added: draftIssues returns held/duplicate on any_order.
- `LotteryRule.twoDigitPrize` and `entryLabel` item.amount are optional (older payloads / callers).
- Screenshots: 13 PNGs in work/tickets/SIM-238/screenshots/ (script kept in scratchpad); dev server stopped. Buy sheet shots use a 1500 px tall viewport so the refusal, slip and sticky Buy are visible; no horizontal overflow at 390 px on any page.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- SiLoteriSection.tsx aria-describedby points at a hint not always rendered; stale "500 per member" comment in buy-plan.ts l.12.

### Scope self-check
- Could the diff be smaller? Mostly tests and copy; no.
- Diff size: see git diff --stat.

## Attempt 2 — 2026-12-17 (REWORK: Issue 1, merge with main after #537)
Merged `origin/main` into the branch (no rebase, no force-push); 4 conflicts resolved.

### Deviations (consolidation)
- One mask helper: main's `matchedDigitMask` (`src/lib/lottery/match.ts`). Removed this ticket's `matchedMask` from `ticket-outcome.ts` and its test; `SettledTicketBalls` now calls `matchedDigitMask(t.number, drawn, rule)`. `digitsOf` is no longer imported by `ticket-outcome.ts`. On `exact` both give all/none by ticket equality.
- One settled-ticket component: this ticket's `SettledTicketBalls` (also used by the panel). Main's `ResultTickets` (and its `outcomeOf`/`OUTCOME_ORDER`/`CHIP`) removed from `SiLoteriCard.tsx`.
- One set of badge copy: `badge.*` / `ticketSr`. Main's `card.ticketTag`, `card.ticketOutcome`, `card.myResultTickets` removed. Kept main's `WinningNumber` balls and `card.winningLabel`; kept this ticket's `card.won(prizeParts(r))`, the "Exact order" label and the rule line.
- One `/dev/siloteri` page: routes `?view=card` without `rule` to main's `SiLoteriCardDemo`, `?n=`/`?held=` (no `view`) to main's `LotteryBuyDemo`, everything else to `SiLoteriDemo`. `LotteryBuyDemo` got `cap: 500, rule: "exact"` to satisfy the extended `LotteryBuy` type. `page.test.tsx` unchanged.
- Tests: main's "winning tickets first, matched digits filled..." test in `SiLoteriCard.test.tsx` asserted main's chip classes and sr text (`404: jackpot ticket`); rewritten to the consolidated component (order by sr text `4 0 4, jackpot`, tags, 5 marked digits). Main's "3 rows" assertion (`Winning number 007` x3) kept.
- Demo nit fixed: `rule=exact` now uses won/lost tickets only (no "2 digits" badge on an exact draw).

### Checks
- format:check: all files correct format
- typecheck + check:layers: exit 0, "check-layers: 2567 files, no violations"
- test: Test Files 1011 passed | 1 skipped; Tests 10811 passed | 7 skipped (one earlier run had 1 failure, the rewritten card test above; the rerun is green)
- build: exit 0
- test:db src/server/lottery src/app/api/lottery src/server/points src/server/notifications: 19 files, 434 tests passed
- Screenshots retaken (390 px, scale 2, no horizontal overflow): buy-sheet-any-order-390, buy-sheet-same-as-390, buy-sheet-exact, panel-any-order, panel-exact, panel-results, card-390, card-badges. Kiosk, history and celebration shots unchanged. Dev server stopped.

### Out-of-plan files
`src/app/dev/siloteri/LotteryBuyDemo.tsx` (from main, type fix only).

### Scope self-check
Only the conflict resolution and consolidation; no new features.
