Status: READY

# Plan — SIM-286: Play sheet and reveal for xì dách (GAM-16)

Fills the `play` and `result` cases that SIM-285 leaves empty. Size M, one PR. No High path. Nothing is mounted on the check-in page before SIM-287.

## Scope summary
`docs/spec-v1.md`:
- GAM-16 *Play sheet* (4219): "Own cards and total, each other person's name and number of cards, whose phase it is, the countdown, **Draw** and **Stand** (disabled under 16, with the reason). The banker's sheet is the same and also shows each player's bet. The reveal shows all hands, each result by name ("Xì dách", "Ngũ linh", "Quắc") and the viewer's own cookies won, lost or returned."
- *Reduced motion* (4228): "cards appear without dealing or flipping. Suits differ by shape, not colour alone. The sheet is keyboard-operable, reads each new own card and the result once, and works at 390 px."
- GAM-14 (4156): "The rules are pure lib functions used by the server and the sheet."
- GAM-15 *Players draw* (4176): "A hand ends only when its player stands or the time ends, also at five cards, over 21 or with a special hand."
- *Banker draws* (4179): "seeing only their own cards and how many cards each player holds."
- *Draw* (4185): "A draw names the number of cards its holder already has [...] so a re-send never draws or pays twice (D168)."
- *Timeout or leaving* (4187): "A member who comes back in time plays on."
- GAM-17 *Hidden cards* (4234): "The banker gets no more than the others: never a player's cards or total, whether a hand is over 21, has ended, is a special hand or was played by the server."

D168, D254, D255, D260; R1, R4, R5.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Own cards and total, only card counts for others; the banker also sees each bet | `PlayView.test.tsx` › own hand, hidden cards, banker; `?state=play` and `play-banker` |
| 2 | Stand disabled under 16, Draw when the hand cannot draw, each with the reason | `sheet.test.ts` › actionsFor; `PlayView.test.tsx` › reasons; `?state=under-16`, `quac`, `ngu-linh`, `special` |
| 3 | Phase and countdown are clear; a member who returns in time plays on | `PlayView.test.tsx` › phase per role; `sheet.test.ts` › autoOpen, first read; on the demo page close the sheet and use the chip |
| 4 | The reveal shows all hands, each result by name and the viewer's own cookies | `RevealView.test.tsx`; `?state=win`, `lose`, `tie`, `banker-win` |
| 5 | Reduced motion without dealing or flipping; each new own card and the result are read once | `announce.test.ts`; demo with reduced motion emulated: no animation runs |
| 6 | Keyboard and 390 px with seven people | Tab and Enter on the demo page; screenshots of `play-7` and `reveal-7` at 390 × 844 without sideways scrolling |

## Ming verification after merge
None now. A real round is possible only after SIM-287 and SIM-288.

## Files to create / modify
No file matches a High path.

| File | Change | Required because |
|---|---|---|
| `src/lib/xidach/sheet.ts` + `.test.ts` | Extend: `turnOf`, `actionsFor`, `autoOpen`, `moneyOf` | AC 2, 3, 4 |
| `src/lib/xidach/announce.ts` + `.test.ts` | Create: what is said once | AC 5 |
| `src/lib/xidach/card-art.ts` (12-14) | Add `CARD_SHEET_OWN_W = 55`; correct the comment | 390 px |
| `src/ui/xidach/table-api.ts` + `.test.ts` | Add `draw(roundId, cardCount, signal?)`, `stand(roundId, signal?)` | Calls |
| `src/ui/xidach/round-play.ts` + `.test.ts` | Create: draw and stand | D168 |
| `src/ui/xidach/useXidach.ts` | Add the play flow, automatic opening, closed results, last round | AC 3, 4 |
| `src/ui/xidach/XidachHost.tsx` | Replace the two placeholder cases; focus, announcements, chip for an unseen result | AC 3 to 6 |
| `src/ui/xidach/PlayView.tsx`, `RevealView.tsx`, each + `.test.tsx` | Create | AC 1 to 4 |
| `src/ui/xidach/HandRow.tsx` | Create: own hand (55 px) and a small overlapped hand | Both views |
| `src/ui/xidach/OpenView.tsx` + `.test.tsx` | Add the text button **See your last round** | Missed reveal |
| `src/ui/xidach/xidach-fixtures.ts` | Running and finished rounds, 1 and 6 players | Tests, demo |
| `src/ui/copy/xidach.ts` + `xidach.test.ts` | Add `xidachPlayCopy`, `cardName`, `handText` | *Words* |
| `src/ui/copy/no-literals.test.ts` | Only if a new whole literal has Vietnamese letters | *Words* |
| `src/app/dev/xidach/sheets/SheetsDemo.tsx`, `page.tsx` | New states | Screenshots |

**Not touched:** `rules.ts`, `view.ts`, `PlayingCard.tsx`, `src/ui/pet-battle/**`, `CheckinPage`, `RoomMap`, `src/server/**`.

## Data model / migration
None.

## API contract
No endpoint change. Used as SIM-284 defines them: `POST /api/xidach/rounds/[id]/draw` with `{ cardCount }`, `POST .../stand`, and in the answers `handEnded`, `result`, `amount`, `deadlineAt` (end of the reveal when finished) and `last`.

**For SIM-287 the SIM-285 contract does not change:** `useRoomXidach`, `useXidach` (same options), `XidachHost`, `createXidachApi`. New exports it may use: `handText` and `cardName` from `src/ui/copy/xidach.ts`.

## Rules
### Whose turn (`turnOf`) and buttons (`actionsFor`)
| Phase | Player | Banker |
|---|---|---|
| `players` | `handEnded` false → **act**; true → "You stood. Waiting for the others." | "You draw after the players." |
| `banker` | "Lan is drawing." | **act** |

Buttons exist only while the viewer acts. `actionsFor(cards)` uses `allowedActions` and `evaluateHand`:

| Own hand | Draw | Stand | Text |
|---|---|---|---|
| under 16 | yes | no | "Too low to stand. Draw until 16 or more." |
| 16 to 21, fewer than five cards | yes | yes | none |
| five cards, 21 or less | no | yes | "Ngũ linh: five cards, nothing more to draw. Press Stand." |
| over 21 | no | yes | "Quắc (over 21). Press Stand." |
| xì bàng, xì dách | no | yes | "Xì dách: nothing to draw. Press Stand." |

- `aria-disabled` with a no-op, never `disabled`, so focus stays; the reason is visible and linked by `aria-describedby`.
- Once the countdown is at 0 both buttons are off with "Time is up.", until the re-read shows the next phase.
- Always visible: "If time runs out, simap draws to 16 and stands for you."

### Draw and stand (`round-play.ts`)
- One request at a time; both buttons are off meanwhile. A request without an answer is aborted after `PLAY_TIMEOUT_MS` (4 s).
- Draw sends the number of cards **shown when it was pressed**. Never re-sent by itself and never with a raised number. A lost answer → read `/me`, then the buttons work again. If the card had been dealt and that read failed too, the next press sends the old count: the server answers 200 without a second card.
- Stand: a repeat is 200. Lost → read, then "We could not confirm this. Try again."
- `hand_ended`, `not_your_turn`, `round_gone` → read again and show the state found, with "Time was up for this hand." only if the member's hand ended without their stand. Other codes: `xidachRefusalText`.
- Answers go through `mergeRound`, so a late answer never takes a card away.

### Opening by itself (`autoOpen`, each key once)
| Moment | Key |
|---|---|
| Cards are dealt (status becomes `players`, or straight to `finished`) | `id:dealt` |
| The banker's turn starts | `id:turn` |
| The result of a round this page has seen live, or that is still in its 10 s at the first read | `id:result` |

- Not while another `dialog[open]` exists or a text field has focus. Then the chip shows and a polite region outside the dialog says it.
- A result that has not been closed keeps the chip, with the text "See the result", also after the 10 s.
- On a page load in the middle of a round the sheet opens at once and the member plays on.
- **A missed reveal:** if the page saw the round live, `last` with the same id opens the result once. Otherwise nothing opens by itself; the open sheet has **See your last round** while `/me` has `last` (24 hours, SIM-284).

### Reveal
- It stays until the member closes it (settled). `followMine` already keeps the ended round; closing marks its id as closed.
- **Money (`moneyOf`):** player: `amount`, returned `2 × bet + amount`. Banker: `amount`, returned `bank + amount`. No line when nothing returns.
- Kind and total come from `evaluateHand(cards)`, `result` from the answer. Won, Lost and Tie are always from the player's side; the banker's row has only the hand.
- Footer: "Table free in 6 s" until `deadlineAt`; then, following `button` of `useXidach`, **Open a new round** (`"open"`) or **Join** (`"join"`), else nothing; always **Close**.

### Hidden cards
Until `finished`, others are drawn from `cardCount` only, even if a face were present. No "stood" mark, no count of finished players and no hint for the banker except the phase change.

## Views and copy
**Play, top to bottom at 390 px:**
1. "Players are drawing" / "Banker is drawing", then "32 s left" (`role="timer"`, not live).
2. The others in a 2-column grid of text cells, banker first: "Lan (banker) · 2 cards", "Bình · 3 cards", in the banker's sheet also "bet 10". Long names are cut, with the full name for screen readers. No card images.
3. "Your cards" as a list: 55 px wide, 77 px high, 4 px gaps. Five cards are 291 px and fit in the 302 px of a 390 px screen; the row wraps on narrower screens. Then the total in large type: "19 points" or the hand name.
4. Footer: reason or failure, then `[Draw] [Stand]`, equal width, at least 44 px high, always in this order.

**Reveal:**
1. A focusable heading: "You won 10 cookies" / "You lost 20 cookies" / "Tie. Nothing moves."; banker: "You won 30 cookies overall", lost, or "You are even". Then "30 returned to your balance".
2. If the banker has xì bàng or xì dách: "Lan had Xì dách, so nobody drew."
3. The own hand at 55 px with its name and result.
4. One row per other person, banker first: "Bình", "Ngũ linh · Won"; the banker also sees "+20" (from the player's side, with the bet). Cards at `CARD_SHEET_SMALL_W`, 20 px step, 125 px wide. The body scrolls on short screens.

**Focus:** moves only when the turn or view changes, never on a poll. Act → Draw, or Stand when Draw is off. Not acting → the body. Reveal → the heading, so a repeated Enter cannot open a round.

**Said once** (`announce.ts`; keys `id:card:n`, `id:turn`, `id:ten`, `id:result`; one polite region):
- "Cards dealt. Ace of spades, seven of hearts. 18 points. 40 seconds."
- "You drew three of clubs. 21 points." Several new cards at once are one message.
- "Your turn as banker. 30 seconds."
- "10 seconds left." only while the member can act
- "Results. Your Ngũ linh, Lan 19 points. You won 20 cookies."

After a reload the whole hand is said once. Polls repeat nothing.

**Motion:** cards appear in place. At most a 150 ms fade of a new card, only under `motion-safe:`. No deal, no flip.

**Names:** hand names only through `HandName` or `xidachHandNames`. `scrimCloses={false}` in play and reveal.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `sheet.test.ts` › turnOf, actionsFor | Each phase × role × `handEnded`; totals 15, 16, 21, 22; five cards; both special hands; soft aces |
| › autoOpen | Each key once; straight to the reveal; first read in play, in the reveal and with only `last`; a closed result; a missed reveal |
| › moneyOf | Win, lose and tie with 1 × and 2 ×; banker plus, minus, even; nothing returned |
| `announce.test.ts` | Each item once over repeated polls; two cards at once; reload; ten seconds only while acting; result after a missed card |
| `round-play.test.ts` | Count at press; second press ignored in flight; lost draw that landed and that did not; failed read, then the same count; an answer older than the shown hand; stand repeated and lost; late codes; timeout; nothing after dispose |
| `PlayView.test.tsx` | Phase text per role; bets only for the banker; reasons linked; buttons only while acting; time up |
| › hidden cards | For banker and player, 1 and 6 players: the only `data-card` values are the own ones; the banker's sheet has no "stood" |
| `RevealView.test.tsx` | All hands; names and results; other people's amounts only for the banker; money lines; footer for free, busy, open and join; the banker's special-hand line |
| `OpenView.test.tsx` | **See your last round** only with `last` |
| `table-api.test.ts`, `copy/xidach.test.ts` | Draw body and paths; all 52 card names differ; every hand kind has a text |

Vitest has no DOM, so focus, automatic opening and the live regions are checked on the demo page and recorded in impl-log.

## Approach
1. Branch from `main` after SIM-285 is merged.
2. Pure code first (`sheet.ts`, `announce.ts`), then copy and fixtures.
3. `table-api.ts` and `round-play.ts` with a fake API.
4. `HandRow`, `PlayView`, `RevealView`; then hook and host.
5. Extend `/dev/xidach/sheets`: `?state=play|play-banker|stood|under-16|quac|ngu-linh|special|banker-turn|play-7|win|lose|tie|banker-win|reveal-7|last|flow`. In the fixed states the server time stands still, as in the pet battle demo. `flow` plays a whole round over a fake API: deal, draw, stand, banker, reveal.
6. All Checks. Screenshots at 390 px and on desktop with 1 and 6 players (play as player and banker, one disabled reason, reveal won and as banker) and a GIF of `flow`, under `work/tickets/SIM-286/screenshots/`, linked in the PR body.

**R1:** `src/ui` and `src/lib` only. **R4:** the map stays with SIM-287. **R5:** new logic has tests.

## Specialist input used
- UX consult: **adopted:** 55 px cards, layout, reasons, reveal order, kept reveal, announcements, focus, no hint to the banker, automatic opening. **Changed:** the late-return text is replaced by the real last result, because SIM-284 now sends `last`.
- Frontend consult: **adopted:** files, `aria-disabled`, no automatic re-send of a draw, announce keys, privacy test, chip instead of a stacked dialog. **Not needed:** a kind sent by the server, since `evaluateHand` gives it.

## Assumptions
- `last` has the same shape as a finished round, with `amount` as in SIM-284.
- Automatic opening stays inside `useXidach` and `XidachHost`, so SIM-287 needs no extra wiring.
- `CARD_SHEET_W` (65) stays as the default of `PlayingCard`; only the art demo uses it.
- While the game cannot be turned on, the sheets are checked on dev pages only. A test against a real server belongs to SIM-287 or SIM-288.
- **Hotspots:** SIM-287 also edits `src/ui/copy/xidach.ts` and probably `no-literals.test.ts`, and uses `card-art.ts`; SIM-292 edits `src/ui/copy/`. Run after SIM-285, before SIM-287.

## Blocking questions
None. For Ming, with a default (not blocking):
1. The sheet opens by itself when cards are dealt, when the banker's turn starts and at the result, unless the member is typing or has another window open. **Default: yes.**
2. A member who was away for the whole reveal finds the result behind **See your last round** in the open sheet, for 24 hours; it does not pop up on every page load. **Default: yes.**

## Split proposal
**None; one PR.** Estimate: about 850 production lines, 150 demo and fixture lines and 650 test lines. Over the 400-line guide, but play and reveal share the hand, copy, announcements and hook changes. If a cut is wanted: the play sheet first, the reveal with `last` as SIM-286.1 (about 300 production lines).
