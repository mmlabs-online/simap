Status: READY

# Plan — SIM-310: Make win, loss and the state of a xì dách round stand out (GAM-16)

Predicted risk tier: **medium** (no High path). Ticket gate: none. Size: upper M, one PR.

## Scope summary
Ming, 2026-12-30: "chọn B" (green table, `mockups/B-final-light.jpg`, `B-final-dark.jpg`). A and C were not chosen.

`docs/spec-v1.md` GAM-16:
- *Play sheet*: "Own cards and total, each other person's name and number of cards, whose phase it is, the countdown, **Draw** and **Stand** (disabled under 16, with the reason). The banker's sheet is the same and also shows each player's bet. The reveal shows all hands, each result by name ("Xì dách", "Ngũ linh", "Quắc") and the viewer's own cookies won, lost or returned."
- "Each bet is shown only to its player and the banker, the bank only to the banker."
- "Reduced motion: cards appear without dealing or flipping. Suits differ by shape, not colour alone. The sheet is keyboard-operable, reads each new own card and the result once, and works at 390 px."
- *Chatting while playing* (D273): "When it opens or changes by itself […] the focus stays where it is"; "It can be folded to one line with the phase, the countdown and, while the viewer acts, **Draw** and **Stand**"; "at most 360 px wide".

The spec does not say how strongly any of this is shown. This ticket adds that (wording in step 9).

## Acceptance criteria → verification
| # | Criterion (ticket) | How the reviewer verifies it |
|---|---|---|
| 1 | Won, lost and drawn differ for the viewer and in every other person's row, by icon and word as well as colour | `look.test.ts`; `RevealView.test.tsx` "marks and words"; screenshots 1-4 |
| 2 | Own result and cookies are seen first, without scrolling, also at 390 px and 1366 x 641 | `RevealView.test.tsx` "own result is in the header, not the body"; browser rows B1, B3, B4: `getBoundingClientRect()` of tape and amount inside the shell with body `scrollTop` 0 |
| 3 | In play the phase, "Your turn" and the last seconds stand out, also folded | `look.test.ts` "last seconds"; `XidachPanel.test.tsx` "last seconds pill"; browser rows B5, B6 |
| 4 | WCAG AA in both themes; nothing moves with reduced motion | New pairs in `tokens.test.ts` (both themes, both seasons); no `animate-`, `transition` or `@keyframes` added in the diff; browser row B8 |
| 5 | Draw and Stand stay visible, focus never moves by itself, nothing is read twice | Browser rows B3, B4, B7; `XidachHost.test.tsx` live-region count; `XidachPanel.test.tsx` one `role="timer"` |
| 6 | Other games' dialogs are unchanged | `LotteryDialog.render.test.tsx`: markup without the new prop equals the string captured before the change |
| 7 | Nothing the mockup omits is lost | `RevealView.test.tsx`, `PlayView.test.tsx`, `WaitingView.test.tsx`: existing text assertions stay (see *Tests to write*) |

## Ming verification after merge
- A look at one real round on his own laptop and phone. Nothing else needs him.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/look.ts` (new) | Pure: `LAST_SECONDS = 10`, `outcomeOf`, `feltTone`, `isLastSeconds` | Rules in a plain tested module | no |
| `src/lib/xidach/look.test.ts` (new) | Unit tests | R5 | no |
| `src/lib/xidach/announce.ts` (58) | Use `LAST_SECONDS` instead of `10` | Pill and spoken "10 seconds left" cannot drift apart | no |
| `src/lib/xidach/card-art.ts` (12-17) | Add `CARD_SHEET_ROW_W = 25`, `CARD_SHEET_TIGHT_W = 45`; own hand uses `CARD_SHEET_W` (65) | Card sizes of B, multiples of 5; remove `CARD_SHEET_OWN_W` if unused | no |
| `src/styles/tokens.css` | New colour tokens in all three blocks | No raw colours in components | no |
| `src/lib/color/tokens.test.ts` (135-179) | New pairs | AC 4 | no |
| `src/ui/xidach/Felt.tsx` (new) | `ResultMark`, `Tape`, `TimerPill`, `FELT_CLASS`, type `XidachParts` | Shared by panel, dialog and views | no |
| `src/ui/xidach/Felt.test.tsx` (new) | Unit tests | R5 | no |
| `src/ui/xidach/HandRow.tsx` | `OwnHand` sizes and overlap; `SmallHand` 25 px, step 15 | Header and two-line rows | no |
| `src/ui/xidach/RevealView.tsx` | `lead`, `header`, two-line rows | AC 1, 2 | no |
| `src/ui/xidach/PlayView.tsx` | Own hand to `header`, chips | AC 3, 5 | no |
| `src/ui/xidach/WaitingView.tsx` | Count, bank, own bet and time line to `header` | AC 3 | no |
| `src/ui/xidach/XidachPanel.tsx` (30-66) | `tone`, `lead`, `header`, `last`; felt wrapper; replaces `turn` | AC 3 | no |
| `src/ui/xidach/XidachHost.tsx` (176-279, 318-338, 380-428) | Passes the new parts to both shells | Both shells show B | no |
| `src/ui/xidach/QuickLines.tsx` | Compact in the panel with a fine pointer | Six lines in two rows at 360 px | no |
| `src/ui/gaming/LotteryDialog.tsx` (30-53, 100-105) | One optional prop `chrome` | The dialog's header must be felt; opt-in | no |
| `src/ui/gaming/LotteryDialog.render.test.tsx` (new) | Default markup unchanged | AC 6 | no |
| `src/ui/copy/xidach.ts` (375-416) | `tape` words | D36 | no |
| `src/ui/copy/xidach.test.ts` | The four tape words | R5 | no |
| `src/ui/xidach/{RevealView,PlayView,WaitingView,XidachPanel,XidachHost,QuickLines}.test.tsx` | Updated and new tests | R5 | no |
| `src/app/dev/xidach/sheets/SheetsDemo.tsx` (27-60), `sheets/page.tsx` (comment) | States `last-seconds`, `banker-even`, `lose-5` | Screenshots and checks | no |
| `docs/spec-v1.md` | GAM-16 *The look*, one *Quick lines* phrase, change log row | The ticket says the look goes into GAM-16 | no |
| `work/tickets/SIM-310/screenshots/*` | See *Browser checks* | UI PR rule | no |

`work/decisions.md` (**D276**) is written by the orchestrator on `main`, not in this branch.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `look.test.ts` › outcomeOf | Player win, lose, tie; banker net > 0, < 0; banker 0 = `even`; not finished, or no amount = null |
| `look.test.ts` › feltTone | waiting and act = `table`; stood, banker_later, banker_drawing = `idle`; win/lose/tie/even = `table`/`lost`/`tie`/`tie`; null outcome = `idle` |
| `look.test.ts` › last seconds | 11 no, 10 yes, 1 yes, 0 yes; null no; never when stood, banker_later, banker_drawing or waiting |
| `tokens.test.ts` › pairs | The pairs of step 1 in light, dark and each season; the felt tokens are equal in light and dark |
| `Felt.test.tsx` › marks | Three different paths; `aria-hidden`; the pill has `role="timer"`, a clock icon only when `last` |
| `RevealView.test.tsx` › marks and words | Rows have mark and word for win, lose, tie; the banker's row has neither, also with "Quắc" |
| `RevealView.test.tsx` › own result is in the header, not the body | Tape, amount, own cards in `lead`/`header`; `body` holds only the others and the explanations |
| `RevealView.test.tsx` › read once | The `h3` has `data-xidach-first` and the full `xidachResultTitle`; tape and big amount are `aria-hidden` |
| `RevealView.test.tsx` › quắc against quắc is a tie | `mine` and `banker` both over 21: tape "Tie" (the mockup shows this wrongly) |
| `RevealView.test.tsx` › long name, large amount | "Đặng Thị Phương Thảo" is not truncated; an amount of 1,000,000 is whole and `shrink-0` |
| `PlayView.test.tsx` › header | Own cards and value in `header`; folded `header` is null; Draw/Stand in `footer` |
| `WaitingView.test.tsx` › header | Timer line in `header`, exactly one timer; folded none |
| `XidachPanel.test.tsx` › last seconds pill | `last` gives the light pill and icon; else the dark pill; no `tone` gives today's plain header |
| `XidachHost.test.tsx` › live regions | Same number of `aria-live` as before in each sheet, dialog and panel |
| `XidachHost.test.tsx` › dialog | The dialog keeps the accessible name "Your round" / "Results"; one `role="timer"` in play |
| `QuickLines.test.tsx` › compact | Panel buttons carry the `pointer-fine:` classes; both dialog places do not |
| `LotteryDialog.render.test.tsx` › default | Exact header markup, captured from the code before the change |

Existing assertions that change with the markup, and only these:
- `RevealView.test.tsx:38-42, 62-64` ("· Won", "Won · +40", exact name span): the same facts in the new markup.
- `RevealView.test.tsx:35-36`: the card count stays 21.
- `PlayView.test.tsx:47` ("2 cards · bet 20") and `:190` (`sm:grid-cols-3`), `XidachPanel.test.tsx:63`: the list becomes chips.
- The `render` helpers of the three view tests must print `lead`, `header`, `body`, `footer`.
- Must stay green unedited: hidden-card tests (`PlayView.test.tsx:158-184`), "no hint who has stood", reason text, held keys, refusal text, `XidachHost.test.tsx`.

## Approach
Rules met: R1 (ui imports lib only), R4, R5, D36 (words in copy). No server, API or schema change.

1. **Tokens.** Opaque hex, same value in `@theme`, dark and `:where(light)` (`tokens.test.ts:115, 231`):

   | Token (`--color-…`) | Value | Use |
   |---|---|---|
   | `felt` | `#2f7a4b` | Waiting, the viewer acts, won |
   | `felt-idle` | `#3b5347` | The viewer does not act |
   | `felt-lost` | `#4a4f4b` | Lost |
   | `felt-tie` | `#45648f` | Tie, even |
   | `felt-rim` | `#a9713c` | 5 px inner rim |
   | `felt-pill` | `#1c3527` | Dark timer pill |
   | `felt-ink` | `#272931` | Tape border and dark tape text |
   | `felt-alert` | `#8f2f2a` | Text of the last-seconds pill; "You lost" tape |
   | `tape-win`, `tape-tie` | `#f6c445`, `#e4e7ec` | Tapes |
   | `amount-win`, `amount-lost` | `#ffe08a`, `#ffd0cc` | Big amounts |

   White is the existing `on-action` (`#ffffff` in both themes, not a season token).
   `TEXT_PAIRS`: on-action on the four felts, `felt-pill` and `felt-alert`; `felt-alert` on on-action; `felt-ink` on both tapes; `amount-lost` on `felt-lost`.
   `LARGE_TEXT_PAIRS`: `amount-win` on `felt` (consult: 4.06), so that amount is never under 24 px.
   `NON_TEXT_PAIRS`: on-action on the four felts and on `felt-rim` (focus ring).
2. **`look.ts`.** `outcomeOf(round)` reads `moneyOf`; `feltTone(round)` uses `turnOf` and `outcomeOf`; `isLastSeconds(round, seconds)` = `turnOf(round) === "act" && seconds !== null && seconds <= LAST_SECONDS`.
3. **`Felt.tsx`.** `XidachParts = ViewParts & { lead?: ReactNode; header?: ReactNode }`. `lead` is the visible content of the first row, beside the pill, fold and X; `header` is what follows on the felt.
   - `ResultMark`: disc plus the lines of `MARK_LINES` (`src/lib/xidach/table-art.ts:193`), so map and sheet share the marks. Disc `success` / `danger` / `text-secondary`, lines `surface`.
   - `Tape`: `-rotate-3`, 2 px `felt-ink` border, hard shadow, `uppercase` by CSS, static, `aria-hidden`.
   - `TimerPill`: `role="timer"`, "32 s left" (existing copy). `last`: white, `felt-alert` text, `schedule` icon, bolder. Else `felt-pill` with white text. No animation.
   - The felt wrapper is `relative`, with `inset-ring` in `felt-rim` and `[--color-focus:var(--color-on-action)]`. The global ring rule is unlayered and reads that variable, so an `outline-*` utility would lose without `!`; the scoped variable does not.
   - Icon buttons on felt: `text-on-action!` with a `felt-pill` hover background.
4. **Shells.**
   - *Panel*: `tone: FeltTone | null` replaces `turn`. With a tone, the title row and `header` sit in one felt wrapper; null (ended, loading) keeps today's plain row. With `lead`, the `h2` is `sr-only`; without it the `h2` is the visible heading, as now. Folded: no `header`, the felt row, then the footer.
   - *Dialog*: `chrome?: { className: string; closeClassName: string; lead?: ReactNode; aside?: ReactNode; below?: ReactNode }`. Absent: the same JSX as today. Present: `lead` shows in the first row and the `h2` stays as `sr-only`, so the dialog keeps its name ("Your round", "Results") and a change of phase does not rename it. The host passes `chrome` only for waiting, play and result.
5. **Play.** `lead` in the dialog is the existing `heading()` (phase or "Your turn") as a `<p>`; in the panel it stays the `h2`. The pill is in the first row of both shells, so `PlayView` draws no timer. `header`: own cards beside the value (`text-display`; hand names `text-title`), wrapping. Drop the "Your cards" `h3` (the list has that label) and `tight:order-1`.
   Body: the auto-play line, then the others as wrapping chips: name, "(banker)", card count, and the bet for the banker only. Names wrap.
   Footer unchanged, but while an alert shows, the reason is `short:sr-only` (it stays linked).
   The mockup's "You stood. Waiting for the banker." is not a string of the app: keep `copy.stood`, `bankerLater`, `drawingNow`.
6. **Result.** `lead` = tape; X stays at the right, the tape is centred as in B. `header`: the `sr-only` `h3` (`data-xidach-first`, `tabIndex={-1}`, full `xidachResultTitle`), own cards, the amount (`signed(net)`, `aria-hidden`, at least `text-title`) with `CookieIcon`, the hand value with "(banker)" for the banker, and "N returned to your balance".
   Body, in this order: "Lan had …, so nobody drew.", "Time was up.", the rows, the quick lines.
   Row line 1: name (wraps, `break-words`), "(banker)", then at the right mark, word and, for the banker only, the amount (`shrink-0`, never cut). Line 2: hand name or points, "bet N" for the banker only, then the 25 px cards at the right. A player never receives others' amounts; do not derive them.
   No outcome (amount unknown): no tape or amount, the `h3` is visible, tone `idle`.
   Footer: same content; one row also on `short`, to save height.
7. **Waiting.** Title visible in the first row. `header`: for the banker "Players N of 6" (`h3`) and "Bank N · held"; for a player "Your bet N · M held"; then the existing time line ("Dealing in N s at the latest" / "Closes in N s if nobody bets") as the only timer. The folded panel shows the pill instead, as now. Body: bets per player as chips (banker) or banker and others (player), and "Nobody has bet yet.". Footer unchanged, but while an alert shows, "Needs at least one bet." is `short:sr-only` (it stays linked).
8. **Sizes.**
   - Own hand: 65 px for two or three cards; 45 px with a 35 px step for four or five. On `short`: 40 x 56 by CSS (a class beats the SVG's `width` attribute), step 30 for four or five.
   - Panel budget at 1366 x 641 (245 px, estimates to confirm): play header about 118, footer 61 plus reason 28-48; result header about 130, footer 61. The rest is the scrolling body. If a measurement fails, shrink in this order: felt padding, card size, "returned" to `text-caption`. Never hide the buttons, tape or amount.
   - Quick lines, `place === "panel"` only: `pointer-fine:min-h-8! pointer-fine:px-1.5! pointer-fine:text-caption`, gap 4 px. Touch and dialogs keep 44 px. The status line stays. Check it with a classic 15 px scrollbar too.
9. **Spec** (this branch). After the *Play sheet* bullet of GAM-16:
   > - [ ] **The look** (D276). The top of the waiting, play and result sheets, as panel and as dialog, is a card table: green while betting is open, on the viewer's turn and when they won; dimmed while others play; grey when they lost; blue for a tie. It holds the phase, the time left and the viewer's own cards; at the result a tape ("You won", "You lost", "Tie", or "Even" for a banker whose net is 0), their cookies and their hand. It does not scroll away on the panel, and the viewer's result, **Draw** and **Stand** are always in view. In the last 10 s of the viewer's own turn the countdown is white with dark red text and a clock. Each other player has two lines at the result: name, a tick, cross or equals sign with the word (and the amount, for the banker), then the hand, the bet (for the banker) and the cards. A banker over 21 is a hand, not a result. The colours are the same in both themes; nothing moves.

   *Quick lines*: "(about three, no sideways scroll)" becomes "(two in the panel with a mouse, about three otherwise; no sideways scroll)". Add a §12 change log row.
10. **Demo states** in `DEALT`: `last-seconds` `{ left: 10 }`; `lose-5` finished with `mine: ["2S","3H","4D","5C","KS"]`; `banker-even` finished with `mine: ["10S","8H"]`, seen by Lan (add to `BANKER_STATES`).

### Mockup claims checked against the code
- "Won" picture: banker "Quắc" and a player "Quắc" shown as **Lost**. Wrong: `compareHands` makes it a **tie**. Follow `round.players[].result`.
- "2 of 6 bets in · your bank 200": the code says "Players 2 of 6" and "Bank 200 · held". Keep the code's words.
- "6 s", "42 s": the code says "6 s left". Keep it.
- "You stood. Waiting for the banker.": see step 5.
- Consult-ui says the waiting dialog's header stays fixed on `tight`. In `LotteryDialog.tsx:95-105` it is inside the element that scrolls, so it scrolls too, as today. Play and result do not take that path.

### Browser checks
`pnpm dev`, Playwright with Chromium. Dialog: `/dev/xidach/sheets?state=…`; panel: `/dev/xidach/map?panel=1&state=…`. Theme by `data-theme` on `<html>`. Record measurements in `impl-log.md`.

| # | Viewport | States | Check |
|---|---|---|---|
| B1 | 390 x 844 dialog, light and dark | win, lose, tie, banker-win, banker-even, reveal-7, lose-5, nobody-drew | Tape, amount, own cards in view at scroll 0; long names wrap; no sideways scroll |
| B2 | 390 x 844 dialog | play, play-7, ngu-linh, last-seconds, waiting, waiting-bets, waiting-player | Five cards fit; Draw/Stand in view; quick lines 44 px |
| B3 | 844 x 390 dialog | play, under-16, play-7, last-seconds, win, reveal-7 | Draw/Stand and own result fully in view; the body scrolls |
| B4 | 1366 x 641 panel, also `music=1` | play, under-16, ngu-linh, play-7, banker-turn, win, reveal-7, waiting, waiting-bets | Panel at most 245 px; buttons, tape and amount not clipped; footer text not clipped; also with a failed press |
| B5 | 1440 x 900 panel, light and dark | every state above, seven players | Six quick lines in two rows; the panel covers no zoom or chat control |
| B6 | 1366 x 641 and 1440 x 900, folded | play, last-seconds, stood, waiting | Phase, points, pill; Draw/Stand only on the turn; no quick lines |
| B7 | 1440 x 900 panel and 390 x 844 | `flow`: bet, deal, draw, stand, result | Typing in the chat keeps the focus throughout; each live region changes once per event; in the dialog the result `h3` takes the focus |
| B8 | 1440 x 900 | play, reduced motion, keyboard | `getAnimations()` is empty; the ring on fold and X is white on every felt |
| B9 | 1440 to 900 px wide and back | play | Panel to dialog and back: same round, focus as in SIM-306 |

Also open one SiLoteri dialog and one pet battle dialog: no visual change.

Screenshots to commit (`work/tickets/SIM-310/screenshots/`):
1. `390-win-light.png`, `390-win-dark.png`
2. `390-lose-light.png`, `390-tie-dark.png`
3. `390-reveal-7-light.png`
4. `1440-banker-win-light.png`, `1440-banker-even-dark.png`
5. `1440-play-light.png`, `1440-play-dark.png`, `1440-stood-light.png`, `1440-waiting-bets-light.png`
6. `1440-last-seconds-light.png`, `1440-folded-last-seconds-light.png`, `1440-folded-stood-dark.png`
7. `1366x641-under-16-light.png`, `1366x641-reveal-7-light.png`
8. `844x390-play-light.png`, `844x390-win-light.png`

### Order of work
Capture the default `LotteryDialog` markup first; then tokens and `look.ts` with tests, `Felt.tsx`, both shells, Result, Play, Waiting, quick lines, demo states, spec, browser checks. Run all Checks of `loop.config.md` (`pnpm test:db` is CI-only).

## Specialist input used
Both consults are present. They are short, but cover contrast, sizes, screen reader and breaking tests; neither is too thin to plan from. Their heights are estimates, so B3 and B4 are mandatory.
- Adopted (ux): white last-seconds pill, white focus ring, felt band that does not scroll, two-line rows, "Even", `sr-only` `h3`, quắc is a hand and not a result.
- Adopted (ui): `header` part, opt-in dialog prop, opaque tokens in three blocks, card widths in multiples of 5, `pointer-fine` quick lines, one timer.
- Changed: "nobody drew" and "Time was up." go to the top of the body, not the felt, because the 245 px panel has no room. Four or five cards overlap in play too, so the total stays beside them.
- Rejected: "Pays double" (ux). No source asks for it; follow-up if Ming wants it.

## Assumptions
- **Decision number.** The last entry in this checkout's `work/decisions.md` is D274, and `work/tickets/SIM-309/plan.md` reserves D275, so this plan uses **D276**. I had no shell to read `origin/main`: the orchestrator confirms the number there and corrects the spec text if it moved.
- Hotspots: SIM-309 also edits `docs/spec-v1.md` (§12 and PRE-08); expect a small rebase. No other open ticket on the board edits the xì dách sheets.
- The felt colours are the same in both themes, as in the two mockups.
- At 0 s on the viewer's turn the last-seconds pill stays, beside "Time is up.".

## Blocking questions
None.

## Split proposal
None. The diff may pass 400 changed lines, mostly tests and moved markup, but panel, dialog and views share one contract, and a half would ship mixed looks. If the implementer runs over, the quick-line compaction (`QuickLines.tsx`, its test and the *Quick lines* phrase) can move to SIM-310.1 without touching the rest.
