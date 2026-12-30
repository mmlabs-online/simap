# SIM-310 consult: UX

**Findings** (contrast computed, both themes; felts and stamps do not change with theme)
- White on felt: green 5.24, idle 8.35, lost 8.36, tie 6.05.
- Amounts: win 4.06 (large text only), loss 6.03, tie 6.05.
- Stamps: win 8.9, lost 8.1, tie 11.7. Timer pill 9.2/12.5; red pill text 5.17.
- Rows, light/dark: Won 6.7/9.2, Lost 5.2/6.8, secondary 7.6/~7.7. Marks pass.
- FAIL: red pill against green felt 1.01. Use a white pill, `#8f2f2a` text (8.05; 5.24 against felt), plus clock icon.
- FAIL: focus ring on felt 1.5 light, 2.7 dark. Use a white outline there.
- Mockup gaps: one-line rows cannot hold large amounts or long names; bet, "returned", nobody-drew, timed-out and quick-line status are missing.

**Recommendations**
- Order (AC2): phase/stamp, timer, X; own cards, points, amount; then fixed Draw/Stand or Close. Only others, hints and quick lines scroll.
- 245 px panel and 390 dialog: the felt is one non-scrolling band including header/X. On `short`, put the stamp beside 32 px cards. Give the dialog's title row an sr-only option.
- Four or five cards: 44 px in play, overlapped at result; points/amount wrap (amounts can exceed 6 digits).
- Rows: two lines (name, mark, word, amount; hand, bet, cards). Names wrap; six others scroll.
- Specials: doubles add "Pays double" (amount is twice bet); quắc is a word, not a result colour; keep nobody-drew, "Time was up." and returned on felt; banker adds "overall", net 0 is "Even".
- Last seconds: at most 10 s (matches announcement), only while you act, "8 s left", no motion.
- SR (AC5): `h3` keeps `xidachResultTitle` sr-only; stamp, big amount, marks, cookie are `aria-hidden`. Timer stays `role="timer"`, no new live regions.
- Copy, CSS uppercase: "You won", "You lost", "Tie", "Even", "Your turn", "Your turn · 18", "Players are drawing", "Banker is drawing", "Won/Lost/Tie". Keep other strings, including "Waiting for the others."

**Risks**
- `LotteryDialog` is shared; make changes opt-in.
- The 245 px budget is estimated from the mockup; alerts plus reason leave almost no body. Verify in browser.

**Open questions** (Ming)
1. Last-seconds pill: white with icon (default), or red with a white border.
2. Result rows: two lines (default), or mockup's one line with truncated names and no bet/amount overflow guarantee.
