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

## SIM-287: table on the map

### Findings
- The footprint is 96×64 room px (art 96×80). Seven five-card hands at 14×20 with step 8 cover it completely (`/home/user/simap/work/tickets/SIM-281/screenshots/xidach-map-reveal-2x.png`).
- Zoom can go below 1 on check-in (`CHECKIN_ZOOM_MIN = 0.1`). Seven names and card faces on the table cannot stay readable.
- `/home/user/simap/src/lib/sprites/arena-board.ts` and `ArenaBoard.tsx` give the pattern: DOM board above or below the item, a button lifted over it, a hidden state line and an announcer.

### Recommendations
Three layers: small marks on the table, a two-line label above it, and a list away from it.

**1. Canvas, strictly inside the sprite box** (so neighbours are never covered):
```
          [B]            banker, top centre, with a chip-colour marker
     [1]  [2]  [3]       players, seat order left to right
     [4]  [5]  [6]
```
- Each place is a stack of backs with a 3 px step per extra card (at most 26×20), so the count shows by edges. There are no faces.
- A digit 1-6 under or on each place matches the list.
- At reveal, each player place gets an 8 px shape mark: tick (won), cross (lost), equals (tie). The banker place keeps its marker.

**2. Label above the table** (DOM, `pointer-events-none`, at most 200 px wide, 2 lines; below the table when there is no room above):

| Phase | Line 1 | Line 2 |
|---|---|---|
| betting | Lan is banker · bets 5-20 | 3 of 6 joined · 42 s |
| players | Lan is banker | Players drawing · 32 s |
| banker | Lan is banker | Banker drawing · 21 s |
| reveal | Lan · Ngũ linh | Won: Bình, Chi (+1) |

With no round there is no label. If nobody won, line 2 reads "Banker beats everyone" or "All tied".

**3. "Table" list** (who is who, and all hands):
- A disclosure button "Xì dách table" that opens rows: "Banker · Lan · 2 cards", "1 · Bình · 3 cards".
- At reveal each row shows hand name, Won/Lost/Tie and small cards. No bets, bank or amounts for anyone, including in the banker's own map list: their sheet has these.
- Desktop (`lg`): a panel in a map corner (the `topRight` slot), about 260 px, opening by itself at reveal.
- Phone: one line above the map, of fixed height so the map does not jump, expanding only on tap.
- `topRight` already holds other controls in `CheckinPage.tsx` (volume and more), so stack with them.

**Button** (copy `ArenaOverlay.tsx`; 44 px high, about 104 px wide, because 72 px does not fit "Open a round"):
- near and free: "Open a round"
- near, betting, seat free, not in a round: "Join"
- in this round: "View round"
- full, far, off or event running: none

It sits above the label, with `aria-haspopup="dialog"`. Add it to the dialog's `fallbackFocus`.

**Accessibility and performance:**
- A hidden state line says everything in words, including the card counts and results.
- A `role="status"` announcer for spectators: "Lan opened a xì dách round, bets 5 to 20.", "Cards dealt.", "Results: Bình and Chi won." Once each; silent for participants.
- The canvas redraws only when the round changes. The countdown is DOM text at 1 Hz. No animation in the first version, so reduced motion is met by default.

### Risks
- The label still covers the row above the table. Two lines is the limit; at low zoom it is wider than the table.
- A pet arena in the same room can collide on labels and buttons. Add a unit case with adjacent items.
- The result is visible for only 10 s, too short to read seven hands in the list. Keeping it until dismissed or until the next round is kinder, but check it against "Nothing lists rounds, wins or losses later".
- Finished rounds are not in the room read today (finding 2 above), so the map cannot show the reveal without the SIM-284 change.
- Without faces on the map, `paintCard` from SIM-281 may become unused. Remove it or keep it on purpose. The font check for ranks on Windows and macOS matters only if faces stay.

### Open questions
- **For Ming (spec interpretation):** does "Every viewer of the room sees ... all hands" allow the hands in the list beside the map, with only stacks and win marks on the table? On phones that needs a tap. If faces must be on the table itself, the alternative is a temporary 10 s reveal board over the map, which does hide neighbours.

## Orchestrator decision (2026-12-29)
Spec GAM-16 says that every viewer sees all hands at the reveal, and Ming approved the reveal picture of SIM-281. So: during play compact stacks with seat digits; at the reveal the faces on the table for the 10 s with `paintCard`, inside the sprite box plus the banker's row as in SIM-281; names, range, phase and results in the label above and the list beside the map. No reveal board over the map. No question for Ming.
