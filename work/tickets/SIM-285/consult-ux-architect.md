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

## SIM-285: open and bet sheets

### Findings
- The API has open, bet and cancel routes; there is no deal route yet (only `rounds`, `rounds/[id]/bets`, `rounds/[id]/cancel`). "Deal now" depends on SIM-284, which this ticket does not list as a dependency.
- `betCap` is optional in the view. Under D259 it is absent when the viewer is not near or is already in a round. 0 means the bank cannot cover even the lowest bet.
- `openRefusal`, `betCap` and `betRefusal` in `/home/user/simap/src/lib/xidach/round.ts` can drive inline validation.

### Recommendations
**Open sheet** (single column, `inputMode="numeric"`):
```
Your balance: 500 cookies
Lowest bet [ 5 ]     Highest bet [ 20 ]
Your bank  [ 120 ]
  Covers 3 bets of 20. At least 40.
YOU CAN LOSE UP TO 120 COOKIES
  The bank is held now. What you do not lose comes back after the round.
Just for fun. Cookies have no cash value.
[Open round]
```
- "Covers N bets" is `floor(bank / (2 × highest))`.
- Inline errors: "Highest bet must be at least the lowest.", "Bank must be at least 40 (twice the highest bet).", "You only have 500 cookies."

**Bet sheet:**
```
Banker: Lan
Bets from 5 to 20
Highest the bank still covers: 20
Your balance: 300
Your bet [ 10 ]
YOU CAN LOSE UP TO 20 COOKIES
  We hold twice your bet. A normal win or loss is 10.
  Ngũ linh, Xì dách and Xì bàng are double: 20.
  A bet is final.
Just for fun. Cookies have no cash value.
[Bet 10]
```
- The "lose up to" number updates with the input and is tied to the submit button with `aria-describedby`. Do not announce it on every keystroke.
- If `betCap` is below `maxBet`, use it as the input maximum. On 422 `bank_limit`, show "The bank can only cover up to 12 now." and keep the typed value.
- `betCap` 0 or six players: "This table is full." or "The bank is used up.", with no form.
- `betCap` absent: "Walk up to the table to bet." Re-read; do not guess a number.

**Waiting:**
- Banker: "Players 2 of 6", a list "Bình · bet 10", "Bank 120 · held", "Dealing in 42 s at the latest", `[Deal now]` and `[Cancel round]`.
- Deal now is `aria-disabled` with "Needs at least one bet."
- Cancel is shown only with no bet. Footer: "Closing this cancels the round."
- After the first bet, Cancel disappears, Close only hides the sheet, and the footer reads "The round goes on if you close this."
- Player: "Your bet 10 · 20 held", "Closing this does not take your bet back."
- The scrim never closes the waiting state (`scrimCloses={false}`).
- Close with a bet arriving at the same moment returns 409 `round_has_bets`. Then keep the sheet, show the new player and say "Bình just bet, so the round goes on."

**Refusals and lost answers:**
- Keep the xì dách overrides of the generic messages in `src/ui/copy/xidach.ts`: "Walk up to the table.", "Check in to this room to play.", "You do not have enough cookies. You need 20."
- Use `submitOutcome` and `nextRequestId` from `/home/user/simap/src/ui/points/request-id.ts`. After an unknown outcome, lock the inputs, offer "Try again" with the same id and the same body, and re-read `/api/xidach/me`. If the member is already in the round, go to waiting.
- On closing after an unknown open outcome, re-read before assuming there is no round to cancel.

**Accessibility:**
- Focus the first field on open. On a view change, move focus to the body wrapper if the focused control has gone, as `PetBattleHost` does.
- Use `aria-disabled` while busy, not `disabled`.
- Errors use `role="alert"` with `aria-invalid` on the field.
- Announce "Bình joined. 2 players." to the banker, politely.

### Risks
- Betting lasts 60 s. A form with three fields is slow on a phone: prefill lowest 1, highest 10, bank 60 (clamped to the balance), and show the betting countdown in the bet sheet.
- Cancel on close cannot run when the tab is closed. That is acceptable: the betting timeout returns the bank.

### Open questions
- Should SIM-285 ship Deal now against a route from SIM-284, or add SIM-284 as a dependency?
