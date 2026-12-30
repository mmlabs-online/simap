## Attempt 1 — 2026-12-30
Verdict: PASS

### Checks (run by reviewer)
- format:check: `All matched files use the correct format.`, exit 0
- check:layers: `3103 files, no violations`, exit 0
- typecheck: exit 0
- test: 1222 files passed, 1 skipped; 13664 tests passed, 7 skipped; exit 0
- build, test:db: not rerun; the orchestrator reports both green (test:db 2156 passed)
- Browser (Chromium, `next dev`): result at 360, 390, 844x390, 1366x641 and 1440, before and after the second footer button; waiting at 360

### Acceptance criteria
- [x] Won, lost, drawn differ by icon, word and colour — `RevealView.tsx:118-128` (rows, from the server's `h.result`), `Felt.tsx:50-68` (tape), `look.ts:12-17` (from the server's amount); `RevealView.test.tsx` "marks and words", "tapes a loss and a tie"; screenshots
- [x] Own result first, without scrolling — measured: tape and amount inside the sheet at every size above; `390-*`, `1366x641-reveal-7-light.png`
- [x] Phase, "your turn", last seconds stand out, also folded — `look.ts:37`, `Felt.tsx:71-82`; `1440-last-seconds-light.png`, `1440-folded-last-seconds-light.png`
- [x] AA in both themes, no motion — pairs in `tokens.test.ts:163-193`, 12 tokens equal in light and dark (`:226`); no new animation in the diff (the `fadein` line in `HandRow.tsx` is `motion-safe` and existed)
- [x] Draw and Stand visible, focus stays, nothing announced twice — `844x390-play-light.png`, `1366x641-under-16-light.png`; live-region counts and one timer in `XidachHost.test.tsx`; measured: the result `h3` takes the focus in the dialog, the panel takes none, one timer in each sheet. The typing flow (B7) is from impl-log, not rerun. See Issue 1 for reading by hand.

Also checked:
- Other games' dialogs: exact default markup in `LotteryDialog.render.test.tsx`; only `XidachHost` passes `chrome`.
- Privacy: amount and bet of others only for the banker (`RevealView.tsx`, `PlayView.tsx`), the bank only in the banker's branch (`WaitingView.tsx`), no hint of who stood. No server change.
- The spec text (*The look*, *Quick lines*) matches the code after the late change; D276 is in `work/decisions.md`.

### Issues
#### Issue 1 — 🟡 should-fix — accessibility
- **Where**: `src/ui/xidach/XidachHost.tsx`, `chrome()`, the `lead` paragraph
- **Expected**: the title of the waiting dialog is in the reading order once, as before
- **Actual**: the `sr-only` `h2` and the visible `<p>` both say "Waiting for the deal" (confirmed in the browser). It is no live region, so it is not announced twice, but a screen reader going through the dialog reads it twice
- **Fix instruction**: put `aria-hidden` on that `<p>` when `sheet.kind === "waiting"`. In play the two texts differ; leave it

#### Issue 2 — 🟡 should-fix — layout
- **Where**: `src/ui/xidach/RevealView.tsx`, footer
- **Expected**: the footer keeps its height when the second button comes, as its comment says ("so nothing below or above it moves")
- **Actual**: "Open a new round" and Close do not fit beside the spent, invisible timer, so the footer wraps with an empty line on top: 28 px taller in the 360 and 390 px dialogs (Close moves 14 px down) and about 26 px in the panel. Nothing overflows, and the new button does not land on the old place of Close
- **Fix instruction**: do not render the timer once `p.button` is set and the time is up, so the two buttons take the one row; correct the comment and the "invisible" assertion in `RevealView.test.tsx`

### Rules (CLAUDE.md)
No violations found. Out-of-plan files (`XidachDemo.tsx`, `PlayingCard.tsx`) are justified; no High path.

### Blockers from review agents
None.

### Nits (do not block)
- `HandRow.tsx`: the comment line on `compact` is far over the line width of the file.
- `impl-log.md`, "Seen, for the reviewer": still says the result has 65 px own cards; the orchestrator pass changed it to 45 px.
- Bet to waiting (dialog): X is remounted by the new header, so a focus on X goes to the dialog's text.

### Ming verification after merge
- One real round on his laptop and phone.

### Follow-ups (out of scope)
- Screen reader, touch device, Safari and Firefox were not tested (impl-log).
