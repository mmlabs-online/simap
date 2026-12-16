# Review — SIM-223

## Attempt 1 — 2026-12-16
Verdict: PASS

Reviewed commit 03efff1e against origin/main (27 files, +1476/-389). Ming's approved defaults (panel tidy split to
SIM-223.1, hundreds/tens/units digit rows, flat balls) are followed. D213 (drop disclaimer/commitment lines) is on
main only and belongs to SIM-223.1, so it is not required here.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2594 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit).
- `pnpm check:layers` — exit 0, "check-layers: 2473 files, no violations".
- `pnpm test` — exit 0, "Test Files 975 passed | 1 skipped (976); Tests 10098 passed | 7 skipped (10105)". Matches impl-log.
- `pnpm vitest run scripts/check-tokens` — exit 0, 16/16 passed (new files use tokens only).

### Acceptance criteria
- [x] AC1 Buy button only for the near, checked-in member while a draw is selling, own screen only; walking away hides it —
  evidence: `CheckinPage.tsx:577-585` sets `kiosk.buy` only when `gateShows` (`buyGate(...).show`, computed from the
  viewer's own `kioskNearFor` tile, `panel.ts:41-48`: closed / no_kiosk / super_admin / check_in / walk all hide it);
  `KioskOverlay.tsx` renders `KioskBuyButton` only when `buy` is given; tests `KioskOverlay.test.tsx` "Buy button only
  with `buy`…", "Buy button calls onBuy, never onOpen", "Buy button follows the kiosk button in DOM order", "a lifted
  Buy button sits higher…"; `RoomMap.test.tsx:208` "kiosk.buy passes through…"; `kiosk.test.ts:12-35`
  `kioskBuyAnchor` cases. It is a native `<button>` (44 px `min-h-control`, `w-16`), so it is keyboard-reachable and
  never starts a walk. Buying pose keys off `buyOpen` (`CheckinPage.tsx:535-539`).
- [x] AC2 Rows of 0–9 balls, Random, slip with several tickets, one request, refusals keep the slip — evidence:
  `picker.ts` `setDigit`/`pickNumber`/`pickFromNumber`/`addToSlip` with `picker.test.ts:72-107` (leading zeros "007",
  round-trip 000–999, held/duplicate refused, no mutation, empty slip blocks); `useLotteryBuy.ts` `random()` uses
  `randomFree([...held, ...slip])` and fills the pick, `add()` refuses via `addToSlip` and keeps the pick, `submit`
  sends `draftNumbers(slip)` in one `lotteryApi.buy` call with the request id, `clearDraft` only on success;
  500 cap and short balance come from `buyBlock` (`picker.ts:30-45`) and show as the Buy reason; sales close →
  `sales_closed` reason while the gate still shows. Tests `LotteryBuySheet.test.tsx` "add refusal is a role=alert",
  "slip: … '007' and '042' … '2 tickets · 10 cookies'; balance", "Buy aria-disabled + aria-describedby reason for
  short, cap(3), sales_closed", "away (gate 'walk') disables Buy", "refusal keeps the slip", "success view: …
  'Bought 042, 117 for 10 cookies.'"; `lottery-buy-flow.test.ts:45`; `lottery.test.ts:30-44`.
- [x] AC3 Panel has no Buy area; everyone can still open it — evidence: `LotteryPanel.tsx` drops `buyArea`,
  `LotteryBuyForm`, `useLotteryBuy` and the api props; `LotteryBuyForm.tsx` deleted; `grep -rn
  "LotteryBuyForm\|buyArea\|BuyArea" src` only hits the SiLoteriCard guard test; `LotteryPanel.test.tsx:50` "no Buy
  controls for a near member…; walk line for a far one"; existing KioskOverlay/RoomMap kiosk-open tests pass.
  `SiLoteriCard.tsx` is untouched; `SiLoteriCard.test.tsx:47` now also forbids `LotteryBuySheet`.
- [x] AC4 Keyboard and screen reader, 390 px, reduced motion — evidence: `BallPicker.tsx` `DigitRow` is
  `fieldset role="radiogroup" aria-labelledby` → visible legend, ten native visually hidden radios sharing one
  `name` (arrow keys/Tab/Space native); `PickBalls` is one `role="img"` labelled "Your number: 0 4 blank"; Add and Buy
  use `aria-disabled` + `aria-describedby` reason; countdown `aria-hidden` with sr-only line (test
  "dialog labelled…"). 390 px: dialog width 390 − 2×20 (`--space-5`) − 48 padding = 302 px; 5×2 grid of 44 px balls =
  5×44 + 4×8 = 252 px fits; from `sm` ten 40 px balls = 436 px fit `max-w-lg` (512 − 48 = 464). Test "390 px
  layout: … grid-cols-5 sm:grid-cols-10, balls size-11". No new keyframes; the Buy button is static.
- Ming verification after merge (not reviewer's): real phone (~390 px) and desktop — walk up, see the Buy button, buy
  two tickets (one by balls, one by Random), see them in "My tickets"; optional VoiceOver/TalkBack reading of the
  digit radio groups.

### Deviations (judged)
- `LotteryDialog` optional `size` (`md` default, `lg` for the sheet): acceptable. The plan already called for
  `sm:max-w-lg` on the sheet; the panel keeps `max-w-md`, so no panel change.
- Sticky sheet header (`LotteryBuySheet.tsx:69`): acceptable; it implements spec GAM-05 "Jackpot, draw no. and
  countdown stay visible at the top" in the scrolling body.
- `LotteryBuySheet` without a `status` prop: acceptable. The sheet opens only from the Buy button, which needs
  `gateShows` (a snapshot exists); without a snapshot it shows the loading line, and the panel keeps the error/Retry.

### Issues
#### Issue 1 — 🟡 should-fix — visual (highlight dot never shows on the large balls)
- **Where**: `src/ui/gaming/BallPicker.tsx:10-11` (`DOT` sets `after:bg-transparent`) and `:75` (`PickBalls` adds
  `after:bg-surface/50`).
- **Expected**: the filled big balls show the flat top-left highlight dot (plan Approach 4).
- **Actual**: both classes are the same variant and property; Tailwind 4.3.5 emits `.after\:bg-transparent::after`
  after `.after\:bg-surface\/50::after` (checked by compiling the two candidates), so the dot is transparent. The
  same applies to `after:top-1`/`after:top-2` (top-2 happens to win). The DigitRow dot works because
  `peer-checked:after:bg-surface/50` is a later variant.
- **Fix instruction**: split `DOT` into position/shape only and pass the colour per use (`bg-transparent` +
  `peer-checked:after:bg-surface/50` in DigitRow, `after:bg-surface/50` in PickBalls), with one position class each.
  Not a blocker (decorative, flat style still holds); fold into SIM-223.1, which reuses these balls.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean; new UI files import only `@/lib/**`, `../copy`, `../Button` and
siblings; `kiosk.ts` (lib) imports lib only. R4: every changed file is in the plan's file list; no server/API/DB
change; no High path touched. R5: checks green, new pure logic tested (picker, anchor, copy, flow) and views tested.
D36: all new copy in `src/ui/copy/lottery.ts` (`kiosk.buy`, `kiosk.buyLabel`, `sheet.*`). Style guide §4: no
gradients (`grep gradient` only hits a comment), flat tones; check-tokens green.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 Success view shows the bought numbers as bordered chips (`LotteryBuySheet.tsx:86-95`), plan said "as balls".
- 💭 Hook behaviours (`random` excluding slip numbers, `add` resetting the pick, `remove`) are only covered through
  the pure helpers; no hook-level test (node SSR test env, as the plan noted).
- 💭 Buy button stays during sales close (gate still shows, Buy disabled with the reason in the sheet) — consistent
  with GAM-05 "disabled … during sales close".

### Follow-ups (out of scope)
- SIM-223.1: panel tidy (and D213 line removal); fix Issue 1 there.
- Remove the now unused `sanitizeDigits` export (impl-log follow-up).
