## SIM-265 UX consult: battle sheet

### Findings
- `src/ui/gaming/LotteryDialog.tsx:12-77` gives a native modal with a scrolling body and pinned footer. Its close label (`:65`) and focus fallback `[data-map-kiosk]` (`:35`) are SiLoteri-only. Escape and scrim close it (`:46-55`).
- `LotteryBuySheet.tsx:166-181` uses `aria-disabled` plus a visible reason. `LotteryPanel.tsx:56` keeps one polite live region.
- `lottery-sync.ts:9` polls every 15 s. The battle needs 2 s and re-reads after `deadlineAt` and `expiresAt` (`SIM-264/plan.md:173`).
- A give-up returns `forfeit` (`src/lib/pet-battle/match.ts:164`), the same as two missed rounds, so the copy must cover both.
- `src/lib/icons.ts:5` lacks heart and move icons. Add `bolt`, `favorite`, `shield`, `swords` (alphabetical).
- `src/ui/copy/api.ts:170,174` word `too_far` and `not_enough_points` for other features. Override both.

### Recommendations

**Shell and entry** (AC1, AC5; D52)
- Generalise the dialog with `closeLabel` and a fallback selector (`[data-map-arena]`). Body text stays in the normal font; action buttons use `variant="pixel"`.
- Arena button: **Battle** (near, free), **Accept** (near, someone's challenge), **Your battle** (fighter, even if no longer near). D86 accounts see none.
- Auto-open once per match id after a reload. If the arena is not on screen, show a "Battle running · Open" chip.

**States**
1. **Challenge** (AC1, AC6): pet, "Balance", "Left today", stake as − / numeric input / + (44 px), prefilled 1. Footer: just-for-fun line, then **Challenge**.
2. **Waiting:** pet, stake, "Expires in 1:45", **Cancel challenge**, "Closing this cancels the challenge." Ignore scrim presses. X and Escape call cancel. A 409 `challenge_gone` on cancel may mean it was accepted: re-read and show the match, don't close. Never cancel from an effect cleanup (Strict Mode, unmount).
3. **Accept** (AC2): both pets' owner names, "Stake 10 cookies? The winner takes 20.", balance, left today, just-for-fun line, **Stake and battle** and **Not now**.
4. **No pet:** text and a link to the picker, replacing the stake controls.
5. **Get ready** (`serverNow < round.opensAt`, `past` empty): fighters, countdown, moves visible but `aria-disabled`.
6. **Choosing:** countdown, "Choosing"/"Ready" for the opponent, moves enabled. After a tap, mark it "Your choice" with a check and border, and disable the others. Show it optimistically and revert on refusal.
7. **Both moves** (`past.at(-1)`, until `opensAt`): two large icon-and-word tiles and a one-line outcome.
8. **Result** (AC4): play the last round for `SHOW_MS` only if `resolvedAt === endedAt` and that is recent. A give-up or late reload goes straight to the result. Show outcome, `cookies`, **Done**.
9. **Give up** (AC3): text button below the moves, at least 16 px gap. Confirm replaces only that button, so moves stay usable while the clock runs. Focus **Keep fighting**.

**Fit at 390 px** (AC5)
- Content width is about 300 px. Keep the height under about 550 px: header 56, fighters 100, round and countdown 40, last round 44, footer about 180.
- Put the moves and Give up in the pinned footer. Only past rounds (newest first) scroll in the body.
- Three move buttons in one row, `grid-cols-3 gap-2`, about 95 × 96 px each: icon, word, "Beats X", damage, key number. Allow the "Beats" line to wrap.
- Fighters are two `min-w-0` columns with truncated names.
- All controls are at least 44 px (`min-h-control`).

**Not colour alone** (AC5)
- Hearts: filled and outline `favorite` plus visible "2/3"; accessible name "Lan's HP: 2 of 3".
- Moves: Attack `swords`, Guard `shield`, Special `bolt`, always with the word. Selected also gets a check and "Your choice".

**Keyboard and announcements** (AC5)
- Handle `keydown` on the dialog; ignore `repeat` and modifier keys. Accept 1, 2, 3 by `key`, with `Digit`/`Numpad` codes as fallback.
- Keys work only if focus stays inside. On each state change, move focus to a `tabIndex={-1}` heading if the focused element vanished. Use `aria-disabled`, not `disabled`.
- One live region, mounted for the dialog's whole life. Key messages by match id, round and type so polls don't repeat them. After a reload, announce only the current state.
- Countdown is `role="timer"`, not live. Don't announce "Ready".

**Reduced motion** (AC5): no shake, flash or draining bar; only the number changes. Gate the dialog `popin` with `motion-safe`.

### Copy (under `petBattleCopy.sheet`; amounts via `cookies()`)
- Titles: "Challenge to a battle", "Waiting for an opponent", "Accept the challenge", "Get ready", "Pet battle", "Battle over"
- "Just for fun. Cookies have no cash value."
- "Your pet: {pet}" · "Balance: {n}" · "Left to stake today: {n}" · "Stake" · "Lower stake" / "Raise stake"
- "Challenge" / "Challenging…" · "Cancel challenge" · "Closing this cancels the challenge." · "Expires in {m:ss}"
- "{name} challenges you with {pet}." · "Stake {n}? The winner takes {2n}." · "Stake and battle" · "Not now"
- "Equip a pet to battle" · "Choose a pet"
- "Round {n} of 10" · "Pot: {2n}" · "{name}: Choosing" / "{name}: Ready" · "Waiting for the result…"
- "Attack · Beats Special · 1 damage", "Guard · Beats Attack · 1 damage", "Special · Beats Guard · 2 damage"
- "Your choice" · "Keys 1, 2, 3"
- "You: {move}. {name}: {move}. You lose {n} heart(s)." / "… {name} loses {n} heart(s)." / "Both chose {move}. Nothing happens."
- "You didn't choose. You lose 1 heart." / "{name} didn't choose. {name} loses 1 heart." / "Nobody chose. Nothing happens."
- "Give up" · "Give up? {name} wins and you lose your {n} stake." · "Yes, give up" · "Keep fighting"
- "You won! You win {2n}." / "You lost. You lose your {n} stake."
- "{name} forfeited. You win {2n}." / "You forfeited. You lose your {n} stake."
- "It's a draw. Your {n} stake was returned." / "Battle called off. Your {n} stake was returned."
- "Your challenge expired. No cookies were taken." / "Your challenge was cancelled. No cookies were taken."
- Announcements: "Round {n}. Choose your move. 8 seconds." and "Round {n}: " plus the outcome line and both HP.
- "Done" · "Close" · "Loading battle…" · "Couldn't load the battle." · "Try again"

`cookies` on the result is net (+stake) while "You win {2n}" is the pot; use the pot wording above and don't also print "+{n}".

**Refusals** (AC2; `role="alert"`, keep the typed stake)

| Code | Message |
|---|---|
| `battles_off` | Pet battles are turned off. |
| `points_off` | Cookies are not turned on for this organization. |
| `no_arena` | This arena is closed. |
| `not_checked_in` | Check in to this room to battle. |
| `not_checked_in_here` | You're checked in to another room. Check in here to battle. |
| `too_far` | Walk up to the arena to battle. |
| `arena_busy` | The arena is busy. Wait for this battle to end. |
| `already_in_battle` | You're already in a challenge or battle. (add **Open it**) |
| `challenge_gone` | That challenge is no longer open. No cookies were taken. |
| `no_pet` | Equip a pet to battle. |
| `own_challenge` | You can't accept your own challenge. |
| `stake_limit` | The highest stake is {cap}. |
| `daily_stake_limit` | You can stake {remaining} more today. At 0: "You've reached today's stake limit." |
| `not_enough_points` | You don't have enough cookies for this stake. |
| `not_allowed` | This account can't join pet battles. |
| `already_picked` | You already chose a move this round. |
| `round_closed` | Too late for this round. |
| `not_found` | This battle is no longer available. |

On a retry after a network error, reuse the same `requestId`.

### Risks
- Choices are final, so a mis-tap cannot be undone. Spacing is the only guard.
- A second Escape in Chrome can close a dialog despite `preventDefault`. Handle `onClose` so React state and cancellation stay in step.
- Short landscape screens or 200% zoom may clip the pinned footer. Let it scroll there.
- A slow network eats into the 8 s. Always count from the server clock.
- Two seconds is short for hearing a result before the next round announcement. Keep the sentences short.

### Open questions (defaults proposed)
1. May closing a running match only hide it? Default: yes, with **Your battle** and the chip to return; never a give-up.
2. Should the scrim be ignored while waiting and during a match? Default: yes.
3. What is the exact pet picker URL (POR-06)? I did not verify it; check the portal tab before using `portalTabHref`.
4. The new codes are not yet in `api.ts` in this checkout; SIM-264 adds them, so confirm it lands first.
