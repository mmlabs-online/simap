# UX consult: xì dách SIM-285, 286, 287

Read-only; nothing changed. This is from code, spec and the SIM-281 screenshots; nothing was run.

**Fix first**
1. Five 65 px own cards (325 px) do not fit the sheet at 390 px. The content width is 302 px: 390 - 2×20 dialog margin - 2×24 padding (`/home/user/simap/src/ui/gaming/LotteryDialog.tsx`).
2. The reveal cannot be read through today's API. `/home/user/simap/src/server/xidach/read.ts` returns only `betting|players|banker` rounds, and `RoundView` in `/home/user/simap/src/lib/xidach/view.ts` has no results. This belongs in the SIM-284 plan (still PLANNING).
3. Three shared error messages are wrong for xì dách (`/home/user/simap/src/ui/copy/api.ts`): `too_far` says "Walk up to the kiosk to buy.", `not_checked_in_here` says "to post a message", `not_enough_points` says "for this item".

---

## Shared: one sheet (SIM-285 builds the shell, SIM-286 fills it)

Use one `XidachSheet` host on `LotteryDialog`, following `/home/user/simap/src/ui/pet-battle/PetBattleHost.tsx`. The state follows the server round, not the button that opened it.

| State | Title | Banker | Player | Primary action |
|---|---|---|---|---|
| open | Open a round | form | - | Open round |
| bet | Join Lan's round | - | form | Bet 20 |
| waiting | Waiting for players / for the deal | players and bets | own bet, others' names | Deal now (banker) |
| play: players | Players are drawing · 32 s | own cards, no buttons, "You draw after the players." | Draw / Stand, or "You stood. Waiting for the others." | Draw, Stand |
| play: banker | Banker is drawing · 21 s | Draw / Stand | waits | Draw, Stand |
| reveal | Results | net and per player | own result | Close; Open a new round |
| ended | Round closed | refusal or cancelled | same | Close |

- A round goes straight from waiting to reveal when the banker has xì bàng or xì dách. Add a line: "Lan had Xì dách, so nobody draws."
- When closed during a round, show a chip "Back to xì dách · 32 s". It must not sit on top of the pet battle chip (same fixed position).
- Reopen automatically once when cards are dealt, and for the banker once when their turn starts. Do not do it if another dialog is open or focus is in a text field; then announce and keep the chip.

## SIM-286: play sheet and reveal

### Findings
- The view lacks: whether **your own** hand has ended, per-hand result and amount, the reveal end time, and a way to read a finished round. No draw or stand route exists.
- `allowedActions` gives Draw and Stand from the cards. It cannot tell that the member already stood.
- `/home/user/simap/src/ui/pet-battle/MatchView.tsx` uses `role="timer"` with announcements in a separate region. Reuse that.

### Recommendations
**Layout, top to bottom at 390 px:**
1. Phase line and countdown: "Players are drawing" / "32 s left".
2. Other people, in a 2-column grid of compact cells: "Lan (banker) · 2 cards", "Bình · 3 cards". The banker's sheet adds "bet 10". Six players plus the banker fit in 4 rows. No card images.
3. Your hand: cards at **width 55** (5×55 + 4×4 = 291 px, height 77), then the total in large type: "19 points".
4. Sticky footer: `[Draw] [Stand]`, two equal 44 px buttons. The order never changes.

**Button reasons** (visible text linked by `aria-describedby`; `aria-disabled` so focus is not lost):

| Case | Disabled | Text |
|---|---|---|
| under 16 | Stand | "Too low to stand. Draw until 16 or more." |
| five cards | Draw | "Ngũ linh: five cards, nothing more to draw. Press Stand." (over 21: the Quắc line) |
| over 21 | Draw | "Quắc (over 21). Press Stand." |
| xì bàng / xì dách | Draw | "Xì dách: nothing to draw. Press Stand." |

- Footnote under the countdown: "If time runs out, simap draws to 16 and stands for you."
- Hand names are exactly "Xì bàng", "Xì dách", "Ngũ linh", "Quắc", each in `<span lang="vi">`. Points read "19 points".
- A draw sends the card count (D168). Disable both buttons while it is in flight. On an unknown outcome, re-read before allowing another press.

**Reveal:**
- Top: "You won 10 cookies" / "You lost 20 cookies" / "Tie. Nothing moves.", then "30 returned to your balance" (omit when nothing returns).
- Banker top: "You won 30 cookies overall" (or lost, or even), with the bank returned.
- Then your own hand at 55 px.
- Then one row per other person, banker first: left, "Bình" / "Ngũ linh · Won" (the banker also sees "+20"); right, cards at `CARD_SHEET_SMALL_W` overlapped with a 20 px step (125 px). Each row is about 70 px, so seven people fit with little or no scroll at 844 px height. On short screens the body scrolls.
- Results are words (Won, Lost, Tie), from the player's side. Players see no other bet or amount.
- The sheet keeps the reveal until the user closes it, although the server's 10 s pass. Footer: "Table free in 6 s", then `[Open a new round]` if near, plus `[Close]`. If someone else opened first, show `[Join]`.
- A member who returns late with no cached round sees "That round has ended. Your cookie history has the result."

**Accessibility:**
- On dealing, focus goes to Draw, or to Stand when Draw is unavailable. It goes to a heading, not a button, when it is not your turn. At reveal, focus the result heading, so a repeated Enter cannot open a new round.
- One polite live region, keyed so each message is read once:
  - "Cards dealt. Ace of spades, seven of hearts. 18 points. 40 seconds."
  - "You drew three of clubs. 21 points."
  - "Your turn as banker. 30 seconds."
  - "10 seconds left." (only if you can still act)
  - "Results. Your Ngũ linh beats Lan's 19 points. You won 20 cookies."
- The countdown is `role="timer"` and is not live.
- Each own card has a `label` on `PlayingCard`; group them in a list "Your cards".
- No keyboard shortcuts: Tab and Enter are enough.
- Reduced motion: no deal or flip. Without it, at most a 150 ms fade on new cards.

### Risks
- The banker must not learn who has ended. The banker sheet shows no "stood" mark, no progress count and no early "everyone is done" hint beyond the phase change.
- Two clocks can differ. Use `serverNow` with the existing `useServerNow`, ticking at 250 ms; poll every 2 s while the stream is down.
- A 40 s turn is short for screen-reader users. The server's auto-play is the safety net, so the footnote matters.

### Open questions / SIM-284 contract
- Add `you.ended`, per-hand `value`, `result` and `multiplier`, the viewer-filtered `delta`, `revealEndsAt`, and the finished round in both reads for `REVEAL_MS` (and/or a read by round id for participants).
- Check whether `xidach_participants` rows are removed at finish; `readMyXidach` depends on them.
