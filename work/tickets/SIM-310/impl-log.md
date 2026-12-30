# Implementation log — SIM-310

## Attempt 1 — 2026-12-30

### Files touched
| File | Required because |
|---|---|
| `src/lib/xidach/look.ts` (new), `look.test.ts` (new) | `outcomeOf`, `feltTone`, `isLastSeconds`, `LAST_SECONDS` |
| `src/lib/xidach/announce.ts` | uses `LAST_SECONDS` |
| `src/lib/xidach/card-art.ts` | `CARD_SHEET_TIGHT_W` 45, `CARD_SHEET_ROW_W` 25; `_OWN_W` and `_SMALL_W` removed |
| `src/app/dev/xidach/XidachDemo.tsx`, `src/ui/xidach/PlayingCard.tsx` | followed the removed `CARD_SHEET_SMALL_W` (same 45 px; comment) |
| `src/styles/tokens.css`, `src/lib/color/tokens.test.ts` | 12 felt tokens in the three blocks, their AA pairs |
| `src/ui/xidach/Felt.tsx` (new), `Felt.test.tsx` (new) | marks, tape, timer pill, felt classes, `XidachParts` |
| `src/ui/xidach/HandRow.tsx` | own hand 65 / 45 px (40 x 56 on short), other hands 25 px |
| `src/ui/xidach/RevealView.tsx`, `PlayView.tsx`, `WaitingView.tsx` (+ tests) | `lead`, `header`, rows and chips |
| `src/ui/xidach/XidachPanel.tsx`, `XidachHost.tsx` (+ tests) | felt in both shells |
| `src/ui/xidach/QuickLines.tsx` (+ test) | compact in the panel with a fine pointer |
| `src/ui/gaming/LotteryDialog.tsx`, `LotteryDialog.render.test.tsx` (new) | optional `chrome`; default markup captured before the change |
| `src/ui/copy/xidach.ts` (+ test) | `tape` words |
| `src/app/dev/xidach/sheets/SheetsDemo.tsx`, `page.tsx` | demo states `last-seconds`, `lose-5`, `banker-even` |
| `docs/spec-v1.md` | GAM-16 *The look*, *Quick lines* phrase, change log row (D276) |
| `work/tickets/SIM-310/screenshots/` | 18 PNGs, the plan's list, deviceScaleFactor 2 |

### Deviations from the plan
| What | Why |
|---|---|
| Spacing uses on-scale steps only; the tape's shadow is the existing `shadow-pixel` | `scripts/check-tokens` (in `pnpm test`) rejects the others |
| Panel title row on the felt: `gap-0`; pill `text-label` | "Players are drawing" wrapped to two lines beside the pill |
| Folded panel heading is `text-body` and shows "YOUR TURN · 18"; " points" is screen-reader only | it wrapped; the mockup shows one line. A hand name (e.g. "Ngũ linh") still wraps to two lines |
| Result header `pt-2`; on short the hand value and "returned" share a line | the tape touched the cards; the rows had 24 px at 1366 x 641 with music |
| Panel footer `short:gap-1 short:py-1` | at 247 px the closing line was cut after a refused cancel |
| Felt has `rounded-t-2xl` | the rim was cut at the top corners |
| `PlayView.test`: "Players are drawing", "Banker is drawing" and the timer are now asserted in `XidachHost.test` | the plan moves them to the shell but does not list these assertions |
| `RevealView.test`: "no signed amount" for a player now checks the body; `WaitingView.test`: `<li>Bình</li>` is now `>Bình</li>` | the own amount is on the felt; the item is a chip |

### Tests added / changed
- `look.test.ts` › outcomeOf, feltTone, isLastSeconds
- `Felt.test.tsx` › marks, timer pill
- `RevealView.test.tsx` › marks and words; own result on the felt; tape of a loss and tie; banker Even; read once; quắc against quắc; long name and large amount
- `PlayView.test.tsx` › header; `WaitingView.test.tsx` › header and one timer
- `XidachPanel.test.tsx` › last seconds pill; lead and folded header
- `XidachHost.test.tsx` › live regions (8 dialog, 5 panel); dialog name; phase and one timer
- `QuickLines.test.tsx` › compact; `LotteryDialog.render.test.tsx` › default and chrome
- `tokens.test.ts` › felt pairs and equality in both themes; `copy/xidach.test.ts` › tapes

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: `check-layers: 3103 files, no violations`, exit 0
- format:check: `All matched files use the correct format.`, exit 0
- test: `Test Files 1222 passed | 1 skipped (1223)`, `Tests 13664 passed | 7 skipped (13671)`, exit 0
- build: exit 0
- test:db: not run (the orchestrator runs it)

### Browser checks (Chromium, `next dev -p 3393`, no sign-in)
"ok" = nothing of tape, amount, own cards, buttons, reason or footer text is clipped or outside the sheet, nothing
over X, no sideways overflow.

| # | Result |
|---|---|
| B1 | 8 states x light, dark: ok at scroll 0; quick lines 44 px (3 rows) |
| B2 | 7 states: ok; quick lines 44 px |
| B3 | 6 states: ok; body scrolls (visible 116-157 px) |
| B4 | 9 states, no music / music / music + 15 px scrollbar: ok. Panel 295 px without music, 247 px with it (plan says 245). Felt: play 112-116, result 136, waiting 100. Visible body with music 24-76 px. A refused draw and a refused cancel (temporary demo hack, removed): nothing clipped |
| B5 | 24 states x light, dark, 3 with scrollbar: ok; quick lines 2 rows of 32 px; no zoom or chat control covered |
| B6 | 6 states at both sizes: ok; 54-123 px high; no quick lines |
| B7 | panel: focus stayed in the chat field through bet, deal, two draws, stand, result; each event said once. Dialog: each said once; the result `h3` took the focus |
| B8 | reduced motion: no animations in the panel; ring on fold and X is white on green, dimmed, grey and blue |
| B9 | 1440, 900, 1440: same cards; chat focus returns to the field; focus from Draw ends on the panel section |

SiLoteri Buy and pet battle Challenge dialogs open with the default header.

### Seen, for the reviewer
- On a panel result, little of the other rows shows without scrolling (at 1440 x 900: 140-168 px of body): two-line rows, as planned (own cards 45 px since the orchestrator pass below). The mockup drew 42 px cards.
- The demo state `banker-win` shows Lan losing 40, so `1440-banker-win-light.png` says "You lost".
- A waiting dialog at 844 x 390 scrolls as a whole, so its buttons are below the fold (as before this ticket).

### Not checked
- Screen reader, real touch device (44 px quick lines on a coarse-pointer wide screen), Safari and Firefox
  (`first-line:` styles the large points number).

### Out-of-plan files
`XidachDemo.tsx`, `PlayingCard.tsx` — followed the removed constant.

### Follow-ups (noticed, not done)
- "Pays double" on the result (already noted in the plan).

### Scope self-check
- Could the diff be smaller? no
- Diff size: +679 / -207 lines in tracked files, plus 279 lines in new files

### Orchestrator pass after looking at the screenshots
- `RevealView.tsx`, `HandRow.tsx`: the result uses 45 px own cards at every size, "points" and "returned" share a line where they fit, and the footer is one wrapping row. Reason: at 1440 x 900 a round of two hid the quick lines; now both show without scrolling (body 196/196). With more players the list still scrolls.
- `card-art.ts`: removed `CARD_SHEET_SMALL_W`, no longer used.
- Screenshots taken again after this change; `1440-banker-win-light` renamed to `1440-banker-lost-light` (the demo's banker loses), `1440-win-light` and `1440-reveal-7-light` added. No clipped element in any of the 20.

### After review
- `XidachHost.tsx`: the visible title of the waiting dialog is `aria-hidden`, the hidden `h2` says it.
- `RevealView.tsx`: the spent timer goes once the next button shows, so both buttons take one row.
