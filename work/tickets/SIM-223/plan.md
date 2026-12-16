Status: READY

# Plan — SIM-223: SiLoteri Buy button on top of the kiosk and a Vietlott-style Buy sheet (GAM-04, GAM-05)

## Scope summary
This plan covers **slice 1**: the Buy button, the Buy sheet, taking the Buy area out of the panel, and moving the buying pose to the sheet. It meets all four acceptance criteria. The panel layout tidy goes to SIM-223.1 (see *Split proposal*).

- Spec GAM-04 *Buy button* (docs/spec-v1.md:3241-3243): "while GAM-03 *Where* holds and a draw is selling, a **Buy**
  button floats on top of the kiosk on the member's own screen only (other viewers never see it); walking away hides
  it. It opens the SiLoteri Buy sheet (GAM-05). Keyboard-reachable like the kiosk itself."
- Spec GAM-04 *Buying pose* (3244-3245): "While the member's own Buy sheet is open their own character faces the kiosk
  in their own browser."
- Spec GAM-05 *Buy sheet* (3260-3267): "opened only from the kiosk's Buy button (GAM-04), never from the panel. A
  Vietlott Max 3D-style picker: the ticket being built shows as three large number balls; below, three rows of ten
  balls 0–9 (hundreds, tens, units) pick each digit; **Random** fills all three; **Add ticket** adds it to a ticket
  slip listing the tickets of this purchase (each removable, leading zeros kept, numbers already held or already on
  the slip refused); the slip shows the total in cookies and the member's balance; **Buy** is disabled with a reason
  when short, over the 500-ticket limit or during sales close. Jackpot, draw no. and countdown stay visible at the
  top. The panel shows no Buy area; while the member is away from the kiosk it shows 'Walk up to the kiosk to buy'."
- Spec GAM-05 (3272-3273): "Keyboard-operable, screen-reader labelled (the countdown is not announced every second
  …), works at 390 px."
- Spec GAM-03 *Where* / *What* / *Pay* / *Idempotent* (3206-3220): refusals `too_far`, `number_taken`, `ticket_cap`,
  `not_enough_points`, `draw_closed` with the next draw, and the request id (D168). The buy API is unchanged.
- work/decisions.md D212 (line 219): "a Buy button floats on top of the kiosk on the near, checked-in member's own
  screen while a draw is selling; it opens a Vietlott Max 3D-style Buy sheet (three large balls for the ticket being
  built, three rows of ten 0–9 balls for hundreds/tens/units, Random, Add ticket to a slip, total and balance, Buy).
  The kiosk panel stays for every viewer as an information panel … without a Buy area."
- Ticket *Out of scope*: server/API changes, the My Portal card, kiosk sprite art, sounds.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The Buy button appears on top of the kiosk only for a checked-in member within reach while a draw is selling, and only on their own screen; walking away hides it. | `KioskOverlay.test.tsx` › "Buy button only with `buy`…", "Buy button calls onBuy, never onOpen", "Buy button follows the kiosk button in DOM order"; `RoomMap.test.tsx` › "kiosk.buy passes through"; `kiosk.test.ts` › `kioskBuyAnchor` cases. The gate is the existing `buyGate(...).show` (`panel.test.ts`, already covers near/far, check-in, super-admin, closed). It is computed from the viewer's own tile (`kioskNearFor`), so other screens never see the button. Code read: `CheckinPage.tsx` sets `kiosk.buy` only when `gateShows`. Local run (`pnpm dev`): walk next to the kiosk and the button shows; walk away and it disappears. |
| 2 | The Buy sheet picks each digit from rows of 0–9 balls, supports Random and several tickets on a slip, and buys them in one request; refusals show clear messages and keep the slip. | `picker.test.ts` (pick and slip rules); `LotteryBuySheet.test.tsx` › radio rows, slip, total and balance, block reasons, "refusal keeps the slip", success view; `lottery-buy-flow.test.ts` › "success carries the bought numbers". Code read: `useLotteryBuy.submit` sends `draftNumbers(slip)` in one `lotteryApi.buy` call with the request id. Local run: add two tickets and press Buy, and one request appears in the network tab. |
| 3 | The kiosk panel has no Buy area; everyone can still open it from the kiosk. | `LotteryPanel.test.tsx` › "no Buy controls for a near member; walk line for a far one". The existing `KioskOverlay`/`RoomMap` kiosk tests still pass (anyone can open it). `grep -n "buyArea\|BuyArea\|LotteryBuyForm" src` returns nothing. |
| 4 | Keyboard and screen-reader accessible (each ball row is a labelled radio group); works at 390 px; reduced motion respected. | `LotteryBuySheet.test.tsx` › "three labelled radiogroups of native radios" (`role="radiogroup"` + `aria-labelledby` → legend; ten `type="radio"` per group with one shared `name`), "big balls are one labelled image", "Add/Buy aria-disabled with described reason". The 390 px layout classes (`grid-cols-5 sm:grid-cols-10`, 44 px balls) are asserted in the view test. Reduced motion: no new keyframes; the global `prefers-reduced-motion: reduce` rule (globals.css:328-336) stops `popin` and transitions. Local run in devtools at 390 × 844: no horizontal scroll, the footer with Buy is visible without scrolling the page, and Tab/arrow keys work. |

## Ming verification after merge
- On a real phone (about 390 px wide) and on desktop: walk up to the kiosk, see the Buy button, open the sheet, buy two tickets (one picked by balls, one by Random), then see them under "My tickets" in the panel.
- Optional: VoiceOver/TalkBack reads "Hundreds, radio group" and the ball digits.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/picker.ts` | Add `Digit`, `Pick`, `EMPTY_PICK`, `setDigit`, `pickNumber`, `pickFromNumber`, `addToSlip` (pure). Keep the existing exports. | The digit-row picking and slip rules are pure logic (rule 6). | no |
| `src/lib/lottery/picker.test.ts` | New cases for the helpers above. | Tests for new logic (R5). | no |
| `src/lib/sprites/kiosk.ts` | Add a pure `kioskBuyAnchor(kiosk, bounds, zoom, o)` that returns the button box: centred above the art top (`kiosk.y - KIOSK_HEADROOM`), lifted by `o.lift`, clamped inside the canvas. | Positions the button above the sprite, including the 16 px headroom (lines 11, 23). | no |
| `src/lib/sprites/kiosk.test.ts` | Cases for `kioskBuyAnchor`. | R5. | no |
| `src/ui/roomlayout/KioskOverlay.tsx` | Add an optional `buy?: { onBuy; lifted }` prop. Return a fragment: the existing kiosk button, then a sibling exported `KioskBuyButton` (`data-map-kiosk-buy`, `aria-haspopup="dialog"`, aria-label from copy, pixel style, 44 px hit box, down-pointing tail). | GAM-04 *Buy button*. | no |
| `src/ui/roomlayout/KioskOverlay.test.tsx` | Adapt test 2 to the fragment (call `KioskBuyButton` and check the kiosk button via the fragment's children). Add the Buy button cases. | R5. | no |
| `src/ui/roomlayout/RoomMap.tsx` | Line 149: type `kiosk?: { onOpen; display?; buy?: { onBuy: () => void; lifted: boolean } }`. Line 711: pass `buy={presenceView.kiosk.buy}`. | Pass-through to the overlay. | no |
| `src/ui/roomlayout/RoomMap.test.tsx` | One case in `describe("RoomMap kiosk")` (around line 197): `buy` renders `data-map-kiosk-buy`; without it nothing is rendered. | R5. | no |
| `src/ui/gaming/LotteryDialog.tsx` (new) | Shared modal shell taken from `LotteryPanelView` (LotteryPanel.tsx:46-63, 75-98): `showModal`, Escape via `onCancel`, scrim close, focus return to the previous element, else `[data-map-kiosk]`; title row with a close IconButton. Props: `title`, `onClose`, `children`, optional `footer`. | The panel and the sheet use the same shell without duplicating it. | no |
| `src/ui/gaming/LotteryPanel.tsx` | Use `LotteryDialog`. Remove `buyArea` (lines 36-37, 141), `BuyArea` (159-183), the `LotteryBuyForm`/`useLotteryBuy`/`LotteryApi`/`PointsMemberApi` imports and props, and `gateShows` (226-245). Keep the gate line (142-144) and everything else as is. | AC3 (D212 "Giữ, bỏ phần mua"). | no |
| `src/ui/gaming/LotteryPanel.test.tsx` | Drop the `buyArea` prop, `buyState` and the `describe("LotteryBuyForm")` block (148-195). Rewrite test "Buy area only when gate shows" (70-79) to "no Buy controls…". Drop the `data-buy-area` asserts in 81-118. | AC3; the form is deleted. | no |
| `src/ui/gaming/LotteryBuyForm.tsx` | **Delete.** Move `blockText` into `LotteryBuySheet.tsx`. | Replaced by the sheet. | no |
| `src/ui/gaming/useLotteryBuy.ts` | Replace the rows model with `pick`, `slip` (starts `[]`), `addIssue`, `bought`, `setDigit`, `random` (fills the pick), `add`, `remove`, `clearBought`. Keep the request id, override, balance and submit logic (lines 51-107) unchanged apart from `rows`→`slip`. | Sheet state. All rules live in `picker.ts`. | no |
| `src/ui/gaming/lottery-buy-flow.ts` | `BuyEffects.bought: string[] \| null` (from `r.value.tickets[].number` on success, else null). Success text uses the numbers. | "Success shows the bought numbers". | no |
| `src/ui/gaming/lottery-buy-flow.test.ts` | Update the success `toEqual` (lines 32-42) and the other `toEqual`s to include `bought`. Add a ">10 numbers" success case. | R5. | no |
| `src/ui/gaming/BallPicker.tsx` (new) | `DigitRow` (one labelled radio group of ten balls) and `PickBalls` (the three large balls). Pure views. | GAM-05 picker; AC4. | no |
| `src/ui/gaming/LotteryBuySheet.tsx` (new) | `LotteryBuySheetView` (pure: header, balls, rows, Random/Add, slip, footer, messages, success view) and the `LotteryBuySheet` container (mounts only while open; calls `useServerNow`, `useLotteryBuy`, `buyGate`). Also `blockText`. | GAM-05 *Buy sheet*. | no |
| `src/ui/gaming/LotteryBuySheet.test.tsx` (new) | View tests (see *Tests to write*). | R5, AC2, AC4. | no |
| `src/ui/gaming/SiLoteriCard.test.tsx` | Line 47: extend the regex to `/LotteryBuyForm\|LotteryBuySheet\|useLotteryBuy/`. | Keeps "No Buy control" on the card. | no |
| `src/ui/checkin/CheckinPage.tsx` | `buyOpen` state next to `lotteryOpen` (521-524, reset on `[roomId, steer]`). `kiosk.buy` set only when `gateShows` (567-575). Pose effect (530-536) uses `buyOpen`. Mount `<LotteryBuySheet open={buyOpen && kioskHere} …/>` next to `LotteryPanel` (915-924), and drop `lotteryApi`/`pointsApi` from `LotteryPanel`. | Wiring for GAM-04 button, pose and sheet. | no |
| `src/ui/copy/lottery.ts` | Add `kiosk.buy`, `kiosk.buyLabel`, and a `sheet` group (below). Edit `buy.success`, `buy.remove`, `buy.block.empty`, `buy.issue.duplicate`. Remove the unused `buy.numberLabel` and `buy.add`. | D36. | no |
| `src/ui/copy/lottery.test.ts` | Cases for `buy.success` (list vs count) and `sheet.yourNumber`. | R5. | no |

No High path is touched (checked against loop.config.md *High paths*).

## Data model / migration
None.

## API contract
None. `POST` buy via `lotteryApi.buy({ requestId, drawId, numbers, expectedPrice })` is reused unchanged.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `picker.test.ts` › "setDigit sets one position, returns a new tuple" | pick rules |
| `picker.test.ts` › "pickNumber: null until all three set; keeps leading zeros (0,0,7 → '007')" | leading zeros |
| `picker.test.ts` › "pickFromNumber('042') → [0,4,2]; round-trips every 000–999" | Random fills the pick |
| `picker.test.ts` › "addToSlip appends; refuses held ('held') and already on slip ('duplicate'); never mutates" | slip rules |
| `picker.test.ts` › "buyBlock with an empty slip ([]) is 'empty'" | the slip starts empty |
| `kiosk.test.ts` › "kioskBuyAnchor centres above the art top (headroom), gap applied" | AC1 position |
| `kiosk.test.ts` › "kioskBuyAnchor clamps to top 0 for a kiosk on the top row and inside left/right edges" | 390 px / small rooms |
| `kiosk.test.ts` › "kioskBuyAnchor lift moves the box up by lift px (still clamped)" | draw-moment overlap |
| `KioskOverlay.test.tsx` › "Buy button only with `buy`; labelled, aria-haspopup dialog, data-map-kiosk-buy" | AC1 |
| `KioskOverlay.test.tsx` › "Buy button calls onBuy, never onOpen" | does not open the panel or walk |
| `KioskOverlay.test.tsx` › "Buy button follows the kiosk button in DOM order" | keyboard order |
| `KioskOverlay.test.tsx` (adapted) › existing two cases | no regression |
| `RoomMap.test.tsx` › "kiosk.buy passes through to data-map-kiosk-buy; absent without it" | AC1 wiring |
| `LotteryBuySheet.test.tsx` › "dialog labelled; jackpot, Draw #12, sr-only draw line, countdown aria-hidden" | header |
| `LotteryBuySheet.test.tsx` › "three labelled radiogroups of native radios" (3× `role="radiogroup"` with `aria-labelledby` → legend text Hundreds/Tens/Units; 10 `type="radio"` per group; one `name` per group, three different names; pick [0,4,null] → value 0 checked in group 1, 4 in group 2, none in group 3) | AC4, AC2 |
| `LotteryBuySheet.test.tsx` › "big balls are one labelled image: 'Your number: 0 4 blank'" | AC4 |
| `LotteryBuySheet.test.tsx` › "Add ticket aria-disabled until the pick is complete; Random present" | AC2 |
| `LotteryBuySheet.test.tsx` › "add refusal is a role=alert (duplicate, held)" | duplicates refused |
| `LotteryBuySheet.test.tsx` › "slip: empty state; '007' and '042' chips with 'Remove ticket 007'; '2 tickets · 10 cookies'; balance" | slip, leading zeros |
| `LotteryBuySheet.test.tsx` › "Buy aria-disabled + aria-describedby reason for short, cap(3), sales_closed; no reason line when empty" | GAM-05 Buy disabled |
| `LotteryBuySheet.test.tsx` › "away (gate 'walk') disables Buy with 'Walk up to the kiosk to buy'" | walked away |
| `LotteryBuySheet.test.tsx` › "refusal keeps the slip: error message role=alert and both chips still rendered" | AC2 refusals |
| `LotteryBuySheet.test.tsx` › "success view: role=status 'Bought 042, 117 for 10 cookies.', Buy more and Done; no radiogroups" | success shows numbers |
| `LotteryBuySheet.test.tsx` › "no draw on sale: closed text, no picker" | edge |
| `LotteryBuySheet.test.tsx` › "390 px layout: digit grid grid-cols-5 sm:grid-cols-10, balls size-11" | AC4 390 px |
| `LotteryPanel.test.tsx` › "no Buy controls for a near member (no radiogroup, no 'Buy' button); walk line for a far one; check-in line elsewhere" | AC3 |
| `lottery-buy-flow.test.ts` › "success carries the bought numbers" (+ updated toEquals) | success |
| `lottery-buy-flow.test.ts` › "success with more than 10 tickets shows the count" | long purchases |
| `lottery.test.ts` › "buy.success lists up to 10 numbers, else the count"; "sheet.yourNumber uses 'blank' for unset digits" | copy |
| `pnpm test` (includes `scripts/check-tokens.test.ts`) | new files use tokens only |

## Approach
1. **Pure picker** (`src/lib/lottery/picker.ts`):
   `type Digit = 0|1|…|9; type Pick = readonly [Digit|null, Digit|null, Digit|null]; EMPTY_PICK`.
   `setDigit(p, pos: 0|1|2, d)`, `pickNumber(p): string | null` (`p.join("")` only when all are set, so no parse is needed and leading zeros stay),
   `pickFromNumber(n: string): Pick`, `addToSlip(slip, n, held): { ok: true; slip: string[] } | { ok: false; reason: "held" | "duplicate" }`.
   `buyBlock`/`draftIssues`/`draftNumbers`/`randomFree` stay as they are and take the slip as `rows`. Add no cap at Add time: `buyBlock` "cap" already disables Buy with its reason (spec: Buy is disabled when over the limit).
2. **Flow**: `settleBuy` success adds `bought: r.value.tickets.map(t => t.number)`. Every other path returns `bought: null`. Copy `buy.success(numbers: string[], charged)` lists the numbers when there are 10 or fewer ("Bought 042, 117 for 20 cookies."), otherwise "Bought 37 tickets for 370 cookies.".
3. **Hook** `useLotteryBuy`: keep the props. The state is `pick`, `slip` (`[]`), `addIssue`, `bought`, plus the existing busy, message, balance, override and requestId. The `issues` and `block` code at lines 80-81 now runs on `slip`.
   - `setDigit` clears `addIssue`, `message` and `bought`.
   - `random()` uses `randomFree([...held, ...slip])` and then `setPick(pickFromNumber(n))`. A null result shows `randomNone`. Random fills the pick; it does not add the number to the slip (spec "Random fills all three").
   - `add()` calls `pickNumber`. If the pick is incomplete it does nothing (the button is aria-disabled). Otherwise it calls `addToSlip`; on ok it updates the slip and resets the pick, on refusal it sets `addIssue` and keeps the pick.
   - `remove(i)`.
   - `submit` sends `draftNumbers(slip)`. On `clearDraft` it sets the slip to `[]` and `bought` to `e.bought`. A refusal keeps the slip (`clearDraft` is false, as today).
4. **Views** (`BallPicker.tsx`):
   - **DigitRow** is a `<fieldset role="radiogroup" aria-labelledby={legendId}>` with a visible `<legend>` ("Hundreds"). Inside is a grid `grid grid-cols-5 gap-2 sm:grid-cols-10 sm:gap-1`.
   - Each ball is a `<label>` holding a visually hidden native `<input type="radio" name={useId()} value checked onChange className="peer sr-only">` and a `<span>` with the digit.
   - Ball size is `size-11 sm:size-10` (44 px touch target on phones; 10×40+9×4 = 436 px fits the `sm:max-w-lg` sheet).
   - Unselected: `bg-surface border-2 border-border-strong`. Selected: `peer-checked:bg-pixel-primary peer-checked:text-on-action peer-checked:shadow-pixel` plus a bold digit and `peer-checked:outline-2 outline-offset-2`, so selection is not shown by colour alone. Focus: `peer-focus-visible:outline-pixel-primary`.
   - The flat top-left highlight is a small `after:` dot (`after:bg-surface/50`). It uses no gradient (style guide §4 "Gradients: none. Use 2–3 flat tones"; light from the top-left).
   - **PickBalls** is `role="img" aria-label={sheet.yourNumber(pick)}`. It shows three `size-14 sm:size-18` balls. An empty slot is `border-dashed` with "–"; a filled slot is pixel green with the highlight dot.
   - Native radios give arrow-key movement and selection, Tab into the group, and Space, all without custom key code.
5. **Sheet** (`LotteryBuySheet.tsx`):
   - `LotteryBuySheetView` props: `{ open, state, serverMs, gate: BuyGate | null, buy: LotteryBuy | null, onClose }`. It renders inside `LotteryDialog` (title "Buy SiLoteri tickets"; the shell is mobile-first, the same width rule as the panel, `sm:max-w-lg`).
   - Body, top to bottom: header row with `JackpotBlock` and `DrawCountdown` for `state.selling` (reused unchanged), then `PickBalls`, the three `DigitRow`s, then the actions row (Random as tonal, Add ticket as pixel, Add `aria-disabled` until the pick is complete), then the `addIssue` alert, then the slip `<ul aria-label={sheet.slipTitle}>` (chips with tabular "042" and `IconButton` "Remove ticket 042"; empty state; per-chip `draftIssues` text).
   - Footer (flex-none, always visible): total, balance, Buy (pixel, `aria-disabled` + `aria-describedby` to `blockText`, or to `copy.gate[reason]` when `gate.show` is false), then `message` (error `role="alert"`, notice/success `role="status"`).
   - When `buy.bought` is set, the body becomes the success view: a `role="status"` line with the numbers as balls, then **Buy more** (`clearBought`) and **Done** (`onClose`).
   - When `state.selling` is null, show `copy.closed` and no picker.
   - The `LotteryBuySheet` container mounts only while open (like `LotteryPanel` lines 252-255), so the pick, slip and request id reset on close. An inner component mounts only while `state.selling` exists, so the hook is never called without a draw.
6. **LotteryDialog**: move the shell code from LotteryPanel.tsx:46-98 without changing what it does. The panel's markup tests (labelled dialog, one polite live region) must still pass.
7. **Panel**: remove the Buy area pieces listed above. Keep the gate line for `!gate.show && reason !== "closed"`.
8. **Map**:
   - `kioskBuyAnchor(kiosk, bounds, zoom, { width, height, gap, lift })`: the art top is `screenRect({…kiosk, y: kiosk.y - KIOSK_HEADROOM}).top`. The function returns `left = clamp(artCentre - width/2, 0, canvas.w - width)` and `top = max(0, artTop - gap - lift - height)`.
   - `KioskBuyButton`: fixed `w-16`, 44 px tall hit box (`min-h-control`) holding a smaller pixel pill "Buy" (`bg-pixel-primary text-on-action shadow-pixel rounded-md text-label`) and a 2-tone CSS triangle tail. It is static, with no bob animation. It does not scale with zoom.
   - `lifted` (a draw moment is playing) passes `lift = max(BUBBLE_H + 2, (KIOSK_BOARD.h + KIOSK_BOARD.gap) * zoom)`. This keeps the button clear of the rolling board and the result bubble from `KioskDisplay` (KioskDisplay.tsx:150-197). The next draw may already be selling while that moment plays.
   - It is a `<button>`, so `RoomMap`'s `insideControl` check (RoomMap.tsx:561) already stops a walk.
9. **CheckinPage**:
   - Add `const [buyOpen, setBuyOpen] = useState(false)` and reset it with `lotteryOpen`.
   - `kiosk.buy = gateShows ? { onBuy: () => { setLotteryOpen(false); setBuyOpen(true); }, lifted: kioskMoment !== null } : undefined`.
   - Pose effect: `if (!buyOpen || !kioskHere || !gateShows) return;` with deps `[buyOpen, …]`.
   - Mount `<LotteryBuySheet open={buyOpen && kioskHere} snapshot status refresh viewer={lotteryViewer} lotteryApi pointsApi onClose={() => setBuyOpen(false)} />`.
   - The sheet does **not** auto-close when `gateShows` turns false. It shows the gate reason and disables Buy, and the slip is kept. The server re-checks `too_far` anyway. A room or steer change closes it, as it does for the panel.
10. **Copy** (`lottery.ts`):
    - `kiosk.buy: "Buy"`, `kiosk.buyLabel: "Buy SiLoteri tickets"`.
    - `sheet: { title: "Buy SiLoteri tickets", digits: { hundreds: "Hundreds", tens: "Tens", units: "Units" }, yourNumber: (pick) => "Your number: 0 4 blank", random: "Random", add: "Add ticket", refused: { held: "You already hold this number.", duplicate: "This number is already on your slip." }, slipTitle: "Your tickets", slipEmpty: "Add a ticket to start your slip.", boughtTitle: "Your tickets are in", buyMore: "Buy more", done: "Done" }`.
    - `buy.remove: (n: string) => \`Remove ticket ${n}\``, `buy.block.empty: "Add at least one ticket."`, `buy.issue.duplicate: "Already on your slip."`.
11. Rules: R1. New UI files import only `@/lib/**`, `../copy`, `../Button` and siblings (`pnpm check:layers`). R3/R6/R7 do not apply (no server change). Token guard: tokens and Tailwind scale only, with no hex, `rgb(` or `[..px]`. R4: the panel layout tidy is deferred (*Split proposal*).

## Specialist input used
Adopted:
- **ux**: `KioskBuyButton` as a sibling, never nested; it follows the kiosk button in DOM order; `aria-haspopup="dialog"`; static unless motion is allowed (I chose static, with no new keyframes).
- **ux**: a separate pick from the slip, with pure helpers in `picker.ts`. This is adopted as helpers plus hook state, not a reducer hook.
- **ux**: the shared `LotteryDialog`; a footer that always shows the total and Buy; three large balls exposed as one labelled element; selection shown by fill plus outline, not colour alone; refusals keep the slip; a success view with Buy more and Done.
- **frontend**: `kiosk.buy` gated by `gateShows` in CheckinPage; `data-map-kiosk-buy`; `buyOpen` reset with `lotteryOpen`; the pose keyed on `buyOpen`; the sheet mounted only while open; `LotteryBuyForm` deleted and `blockText` moved; the test list.

Resolved differences:
- **Row of 10 vs 5×2**: 5×2 per digit below `sm` (44 px balls; a single row at 390 px would force 26–30 px balls inside the dialog padding), one row of 10 from `sm` up. Reading and arrow order stay 0–9.
- **Native radios vs roving tabindex**: native visually hidden `<input type="radio">` with the ball as `<label>`, inside `fieldset role="radiogroup"` + legend. The browser provides arrow keys and selection. Tests run in the `node` environment with SSR markup only (vitest.config.ts:16), so custom key handling could not be unit-tested anyway.
- **Gradient vs flat balls**: flat. docs/art/style-guide.md §4 says "Gradients: none. Use 2–3 flat tones" with light from the top-left. check-tokens forbids `rgb(`/hex and arbitrary px. Both consults' "3D" look becomes a flat top-left highlight dot. The ux radial-gradient proposal is rejected.
- **Random fills the pick or the slip**: the pick. Spec GAM-05 says "**Random** fills all three" and the frontend default agrees. The ux text was ambiguous.
- **Keep `rows` as the slip (frontend) vs a new model (ux)**: the slip is a plain `string[]` passed to the existing `buyBlock`/`draftIssues` (so their tests still hold). The pick is new state. The text-row API (`setRow`, `addRow`) is dropped because its only user is deleted.
- **Bought numbers**: taken from the server response (`tickets[].number`) in `settleBuy`, not from the draft as the frontend consult proposed. The server is the truth.
- **Auto-close when the gate flips**: no (frontend open question 1 default, ux risk on `too_far`). The sheet shows the reason, disables Buy and keeps the slip.

Rejected:
- ux "Fairness" `<details>`, hero card and ball chips in the panel: deferred to SIM-223.1 (size).
- frontend "N of max left" line: not in the spec. The cap reason already appears as the Buy block text.
- ux bobbing arrow: no new animation needed; the static tail meets "floats on top".

## Assumptions
- **"3 cột" vs "three rows"**: Ming's answer was "3 cột bóng 0–9" (three columns). The spec and D212 say "three rows of ten balls (hundreds, tens, units)", and the spec wins (CLAUDE.md). Each digit group is still one labelled group, so turning them into side-by-side columns later is a layout-only change.
- **Overlap with the draw moment**: the Buy button lifts above the roll board and the result bubble while a moment plays, instead of hiding. The spec keeps the button visible while selling.
- **Panel while near**: when the gate shows, the panel adds no Buy hint, because the spec only names the away line.
- **The 500-per-draw cap** is checked at Buy, not at Add, through the existing `buyBlock` "cap".
- `sanitizeDigits` stays exported though it has no caller left. Removing it is follow-up cleanup.
- **Hotspots**: no other ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. GAME-039 (pet picker) is in PLANNING and may touch `CheckinPage.tsx`; a rebase is possible.

## Blocking questions
None.

## Split proposal
Rough size: about 600 product lines (sheet about 250, picker views about 80, hook, flow and copy about 120, map and wiring about 90, panel −60) plus about 350 test lines. That is over one cycle, so the ticket is split:
- **Slice 1, this plan (SIM-223)**: Buy button, Buy sheet, Buy area removed from the panel, buying pose, copy. Covers AC1–AC4.
- **Slice 2 (SIM-223.1, new ticket)**: "Tidy the kiosk info panel layout" (ticket scope: "Tidy its layout (Ming found it plain)"; consult-ux-architect *Info panel*).
  - A hero card with the jackpot (`text-title`) and the draw pill with the countdown.
  - The commitment hash collapsed in `<details>` with `truncate`.
  - "My tickets" as ball chips reusing `BallPicker`'s ball style.
  - Bordered results; the away line as a muted info row with an icon.
  - Token cards (`bg-surface`, `border-border`, `rounded-xl`, `gap-4`).
  - The SiLoteriCard is left untouched (out of scope), so panel-only variants of `LotteryParts` are needed.
