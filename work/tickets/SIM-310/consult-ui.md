# SIM-310 consult: UI

**Findings**
- Shells: `XidachPanel.tsx:43-66` has its own bar. `LotteryDialog.tsx:100-105` has a fixed one.
- Data is sufficient (`lib/xidach/view.ts`): banker sees `bet`, `bank`, `amount`; "2 of 6" is `players.length`/`MAX_PLAYERS`; own stood is `handEnded`. Others' stood/drawing is absent, and B doesn't need it. B has no progress bar, so no phase total (constants: `round.ts:4-7`).
- `--color-focus` on felt is nearly invisible. `IconButton` and h2 colours also need overriding.
- At 245 px the mock's play header (about 180) plus footer (60-85) overflows, and `overflow-hidden` clips Draw/Stand. `tight` (480 px) does not apply at 641.

**Recommendations**
1. Shells (AC3): local `XidachParts = ViewParts & { header? }`. Panel: render it under the title row in one felt wrapper. Dialog: optional `headerClassName`, `headerExtra`; absent means identical DOM for other games. Result h2 is `sr-only`, not removed.
2. Colours (AC4): opaque `--color-felt*`, `tape-*`, `amount-*` tokens, same values in all three `tokens.css` blocks (`tokens.test.ts:115,231`); add contrast pairs. No `#0005`, raw px type, or `LEGACY` names. `no-literals`: words go in copy. White focus ring on felt.
3. Cards (AC5): own hand moves to `header`, null when folded. Drop the "Your cards" h3 and `tight:order-1` (`PlayView.tsx:119,137`). No new live regions. Keep `data-xidach-first` on an h3 holding the full `xidachResultTitle` (`sr-only`); tape and amount `aria-hidden`. The dialog-wide query (`XidachHost.tsx:128`) still finds it. Body stays non-null, or quick lines vanish (`:297`).
4. Sizes (AC2): card widths multiples of 5 (mock's 42/66/22 aren't): play 65, result 40, rows 20-25. Header hand and amount wrap. Use `short:` for a compact header (40 px cards beside points, tape beside amount).
5. Quick lines: `pointer-fine:min-h-8!` in the panel only; 44 px in dialogs and on touch. Keep the status line for readers.
6. Keep what the mock omits: returned, nobody-drew, timed-out, closing lines, "Needs at least one bet", banker's per-player bet. Close stays 44 px.
7. Last seconds: `turn === "act" && seconds <= 10` (as `announce.ts:58`), fixed red token plus larger/bolder text, no animation. Keep "s left". Dim felt when not acting.

**Sizes**
- 390 px: dialog 350 wide; five cards plus points/amount must wrap. Row names get about 75 px.
- 1366x641 (245 px): compact result header about 100 + footer 61 leaves about 80 (two rows). The mock's 158 leaves about 25.
- Seven at the table: six rows, about 200 px. Fits the 390x844 dialog; the 440 panel scrolls to quick lines, with own result fixed above.

**Tests that will break** (depending on markup)
- `RevealView.test.tsx:38-42,62-64`
- `PlayView.test.tsx:47,190` (chips)
- `WaitingView.test.tsx:30,41-42,52`, if wording or lists change
- `XidachPanel.test.tsx:59-70`: keep one `role="timer"`
- `XidachHost.test.tsx`: should pass

**Risks**
- Fixed header plus footer can starve the body on low windows and landscape phones; check 844x390.
- The dialog's waiting view scrolls its footer on `tight` but the header stays fixed (`LotteryDialog.tsx:98-107`).

**Open questions** (defaults)
- Waiting pill versus "Dealing in N s at the latest": keep the line, no second timer.
- Banker net 0: tape "Even", not "Tie".

**Size:** stays M, at the upper end. Record the look in GAM-16.
