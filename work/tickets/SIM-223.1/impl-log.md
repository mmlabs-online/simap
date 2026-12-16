
## Attempt 1 (implementer)

Plan: plan.md with amendments D213, SIM-223 review 🟡, D213-b.

### Files touched
- `src/ui/gaming/LotteryPanelParts.tsx` (new): `PanelHero`, `TicketBalls`, `InfoRow`. Required because: panel-only pieces; `LotteryParts` stays as the card's source.
- `src/ui/gaming/LotteryPanel.tsx`: uses the new pieces; fun line and open-draw commitment section removed; `openResultId` prop and `orgId`/`openId` ResultsList args dropped (D213, D213-b).
- `src/ui/gaming/LotteryParts.tsx`: `ResultRow` is plain content (no toggle, no salt/hash/how-to-check, no `useState`/`useId`); `ResultsList` is a bordered rounded list and loses `orgId`/`openId`. `JackpotBlock`, `DrawCountdown`, `MyTickets` untouched.
- `src/ui/gaming/BallPicker.tsx`: `DOT` is shape only; colour/position per use (fixes the hidden dot, review Issue 1); new `BALL_CHIP` export for the small chips.
- `src/ui/copy/lottery.ts`: removed `commitment`, `results.saltLabel`, `results.hashLabel`, `results.howToCheck` (grep: no reader left; `lottery.test.ts` had no cases for them). `fun` kept. No `fairness` key (D213).
- Tests: `LotteryPanel.test.tsx` (updated), `LotteryPanelParts.test.tsx` (new), `BallPicker.test.tsx` (new).

### Checks
- format / format:check: clean. typecheck: exit 0. check:layers: 2476 files, no violations.
- pnpm test: first full run 976 files passed, 1 failed (my regex on class order, fixed); re-ran `src/ui/gaming src/ui/copy`: 22 files, 123 tests passed. Logs: $TMPDIR/sim2231-*.log.

### Out-of-plan files
- `src/ui/gaming/BallPicker.test.tsx` (new): the review-amendment render test.

### Deviations
- `bg-surface-variant` does not exist; cards use `bg-surface` with `border-border`.
- `SiLoteriCard.tsx` and its test are unchanged; lottery-api, DTOs, fixtures, server code untouched.

### Follow-ups
- None.

### Scope self-check
Only the listed UI files changed; no gradients, no hex.
