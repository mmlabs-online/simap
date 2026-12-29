Status: READY

# Plan — SIM-279: Xì dách rules library and banker simulation (GAM-14)

## Scope summary
`docs/spec-v1.md` §6 GAM-14:

- "**Deck.** One new 52-card deck per round, no jokers. 2 to 10 count their number; J, Q and K count 10."
- "**Ace.** In a hand of 2 or 3 cards an ace counts 1, 10 or 11, whichever gives the best total not over 21. With 4 or 5 cards it counts 1 (OQ-360)."
- "**Hands, strongest first:** 1. **Xì bàng**: two aces as the first two cards. 2. **Xì dách**: an ace and a 10, J, Q or K as the first two cards. 3. **Ngũ linh**: five cards with a total of 21 or less. 4. **Points**: 16 to 21, the higher total wins. 5. **Quắc**: over 21."
- "**Non.** A hand under 16 is not old enough (\"chưa đủ tuổi\") and cannot stand: its holder must draw. The banker follows the same rule (OQ-362)."
- "**Result.** Each player is compared with the banker only. The stronger hand wins. The same hand or the same points is a tie, and so are two ngũ linh or two quắc (OQ-363)."
- "**Payout.** The winning hand sets what is paid: points 1 × the bet; ngũ linh, xì dách and xì bàng 2 × the bet (OQ-361). It is the same in both directions [...] A tie moves nothing."
- "The rules are pure lib functions used by the server and the sheet. [...] A repeatable simulation reports the average result of the banker against a player, so Ming can see whether being the banker is an advantage."

GAM-15 (only the parts that are pure rules):

- "**Deal.** Two cards to each player and two to the banker. If the banker has xì bàng or xì dách, the round goes straight to the reveal"
- "A hand ends only when its player stands or the time ends, also at five cards, over 21 or with a special hand."
- "At a drawing deadline the server draws for that hand until it has 16 or more, then stands." / "in seat order from the stored deck, so the result does not depend on when it is read."
- 422 `under_16`, `cannot_draw` "(five cards, over 21 or a special hand)".

`work/decisions.md`: D254 ("ngũ linh pays double"), D255 ("xì dách and xì bàng pay double like ngũ linh, for the banker as well as for players"; "16 to stand for everyone, equal hands move nothing"; "at a timeout the server draws up to 16 and stands").

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An ace counts 1, 10 or 11 with 2 or 3 cards and 1 with 4 or 5; tests cover every ace case by hand size. | `rules.test.ts` › "ace by hand size" table (2, 3, 4, 5 cards; 1 to 4 aces) passes in `pnpm test`. |
| 2 | Hands rank xì bàng, xì dách, ngũ linh, points, quắc; every pair of hand kinds in both directions; ties move nothing. | `rules.test.ts` › "ranking matrix": all 25 ordered (player kind, banker kind) pairs plus higher, lower and equal points; every tie has `multiplier: 0`, `delta: 0`. |
| 3 | A win pays 1 × the bet with points and 2 × with ngũ linh, xì dách or xì bàng, for players and banker. | The same matrix asserts `result`, `multiplier` and `delta` for both winners. |
| 4 | A hand under 16 cannot stand; five cards, over 21 or a special hand cannot draw. | `rules.test.ts` › "allowedActions". |
| 5 | The timeout rule is a pure function of the hand and the deck. | `rules.test.ts` › "playTimeout" (inputs unchanged, same output twice). |
| 6 | Seeded simulation, banker's average result per bet for several player strategies, result in the PR. | `pnpm xidach:sim` twice prints identical tables and finishes in about a minute (at most 90 s); `scripts/xidach-sim.test.ts`; the output is in `impl-log.md` and the PR body. |

## Ming verification after merge
None (Ming reads the simulation table in the PR).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/xidach/rules.ts` | New: cards, deal, hand value, ranking, settlement, allowed actions, timeout play | GAM-14 rules shared by server and sheets (pattern: `src/lib/pet-battle/rules.ts`) | No |
| `src/lib/xidach/rules.test.ts` | New unit tests | AC 1 to 5, R5 | No |
| `scripts/xidach-sim.mjs` | New: seeded simulation and CLI report | AC 6; outside `pnpm test` | No |
| `scripts/xidach-sim.test.ts` | New small smoke test of the simulation | R5 | No |
| `package.json` | Add script `"xidach:sim": "node --experimental-strip-types --disable-warning=ExperimentalWarning scripts/xidach-sim.mjs"` | AC 6 (same flags as `sprites:contact`) | No |

## Data model / migration
None. The types are plain JSON data so SIM-280 can store them: a card is a short string (`"AS"`, `"10H"`), a hand and a deck are `Card[]` (fits `text[]` or `jsonb`). The deck value is the cards **not yet drawn**, next card first; drawing returns a shorter deck and never reorders it.

## API contract
None (no endpoint). The library contract below is what SIM-280 and SIM-283 to SIM-286 build on; implement these names and signatures exactly. The file has **no imports** and uses only erasable TypeScript (no `enum`, no namespace), so Node can load it with `--experimental-strip-types`.

```ts
export const SUITS = ["S", "H", "D", "C"] as const; // spades, hearts, diamonds, clubs
export type Suit = (typeof SUITS)[number];
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"] as const;
export type Rank = (typeof RANKS)[number];
export type Card = `${Rank}${Suit}`;

export const MAX_PLAYERS = 6;          // banker not counted (D254)
export const MAX_HAND_CARDS = 5;
export const MIN_STAND_TOTAL = 16;
export const HOLD_MULTIPLIER = 2;      // a player's hold is 2 x bet; the bank must cover 2 x all bets

export function newDeck(): Card[];     // 52 cards, fixed order (RANKS within SUITS), unshuffled
export function isCard(v: unknown): v is Card;
export function cardRank(card: Card): Rank;
export function cardSuit(card: Card): Suit;

export type Deal = { hands: Card[][]; banker: Card[]; deck: Card[] };
/** `players` 1..MAX_PLAYERS, else throws RangeError. One card to each player in seat order then the banker, twice.
 *  `hands[0]` is the lowest seat. `deck` is what is left. */
export function deal(deck: readonly Card[], players: number): Deal;

export type Draw = { cards: Card[]; deck: Card[] };
/** Moves deck[0] to the end of the hand. Throws on an empty deck. Does not check allowedActions. */
export function drawCard(cards: readonly Card[], deck: readonly Card[]): Draw;

export type HandKind = "xi_bang" | "xi_dach" | "ngu_linh" | "points" | "quac";
export type HandValue = { kind: HandKind; total: number };
export function evaluateHand(cards: readonly Card[]): HandValue;
/** 1 when `a` is stronger, -1 when `b` is, 0 for a tie. */
export function compareHands(a: readonly Card[], b: readonly Card[]): -1 | 0 | 1;

export type Result = "win" | "lose" | "tie";   // always from the player's side
export type Multiplier = 0 | 1 | 2;
export type Settlement = {
  result: Result;
  multiplier: Multiplier;  // set by the winning hand; 0 on a tie
  delta: number;           // cookies from the banker to the player: +m*bet, -m*bet or 0 (never -0)
};
/** `bet` is a whole number >= 1, validated by the caller. */
export function settle(player: readonly Card[], banker: readonly Card[], bet: number): Settlement;

export type AllowedActions = { draw: boolean; stand: boolean };
export function allowedActions(cards: readonly Card[]): AllowedActions;

export type TimeoutPlay = { cards: Card[]; deck: Card[]; drawn: number };
/** Player or banker: draws while `stand` is not allowed, then stops. Inputs are not changed. */
export function playTimeout(cards: readonly Card[], deck: readonly Card[]): TimeoutPlay;
```

Semantics:

- `total`: 2 to 10 as printed, J/Q/K 10. With 3 cards or fewer, each ace takes 1, 10 or 11 on its own; the total is the highest one not over 21, or the all-aces-1 total when every choice is over 21. With 4 or 5 cards every ace is 1.
- `kind`, checked in this order: 2 cards both aces `xi_bang`; 2 cards ace plus 10/J/Q/K `xi_dach`; total over 21 `quac`; 5 cards `ngu_linh`; otherwise `points`. Both xì bàng and xì dách report `total: 21`.
- Strength: `xi_bang` > `xi_dach` > `ngu_linh` > `points` > `quac`. Only `points` against `points` compares totals.
- Multiplier of a win: `points` 1; `ngu_linh`, `xi_dach`, `xi_bang` 2.
- `allowedActions.draw` = fewer than 5 cards, total at most 21, and kind not `xi_bang`/`xi_dach`. `stand` = `total >= 16 || !draw`. So at least one of the two is always true.
- A `points` hand under 16 can be settled only when the round goes straight to the reveal (banker natural); it then compares by its total and loses to the banker's special hand.
- `allowedActions` says nothing about whether the hand has already ended; that is stored state (`hand_ended` is the service's check). The timeout rule is applied only to hands that have not ended.
- How callers use it (no extra helpers here): banker natural = `evaluateHand(banker).kind` is `xi_bang` or `xi_dach`; player's return to ledger = `HOLD_MULTIPLIER * bet + delta`; banker's return = `bank - sum(delta)`; refusal `under_16` = `!stand`, `cannot_draw` = `!draw`; timeouts run `playTimeout` seat by seat, passing each returned `deck` to the next, then the banker.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/xidach/rules.test.ts` › deck | 52 distinct cards, 4 per rank; `isCard` rejects `"1S"`, `"10X"`, `""`, `null`, numbers; `cardRank`/`cardSuit` with `"10H"` |
| › deal and draw | order for 1 and 6 players; deck length 52 − 2 × (players + 1); `RangeError` for 0 and 7; `drawCard` takes `deck[0]`, throws on empty; inputs unchanged |
| › ace by hand size | 2: A+5 = 16, A+9 = 20, A+A `xi_bang`, A+10/J/Q/K `xi_dach` in either order. 3: A+5+5 = 21, A+9+5 = 15, A+K+Q = 21, A+A+9 = 21, A+A+A = 21, A+2+3 = 16. 4: A+2+3+2 = 8, A+A+A+A = 4, A+5+5+5 = 16. 5: A+A+2+2+3 = 9 `ngu_linh`, A+K+5+3+2 = 21 `ngu_linh`, A+K+Q+2+3 = 26 `quac` |
| › kinds | three-card 21 with ace and ten is `points`, not `xi_dach`; 5 cards over 21 is `quac` |
| › ranking matrix | 25 ordered kind pairs plus points higher/lower/equal (different sizes of `quac` and of `ngu_linh` still tie); `compareHands`, `settle` result, multiplier, delta with bet 10; antisymmetry; no `-0` |
| › under-16 hand at a banker natural | loses 2 × bet |
| › allowedActions | 15 (draw only), 16 (both), 21 three cards (both), 22 (stand only), 5 cards (stand only), 5-card total 9 (stand only), xì dách and xì bàng (stand only), 3-card 16 with ace that falls under 16 as 4 cards (draw only again) |
| › playTimeout | 16 or more: draws nothing; under 16: draws until first stand-allowed hand (ends at `points`, at `quac`, at `ngu_linh` under 16); special hand: nothing; inputs unchanged; repeated call equal; two hands in seat order consume consecutive cards |
| `scripts/xidach-sim.test.ts` › repeatable | few hundred rounds: same seed gives equal results, another seed differs; one row per player and banker strategy; values within −2..2 |
| › counting player | the strategy never stands when `stand` is false and never draws when `draw` is false (a few fixed hands) |

## Approach
1. `rules.ts` as specified, then its tests. Layer `lib`, no imports (R1; `pnpm check:layers`). Config, secrets, schema: not touched (R2, R3).
2. `scripts/xidach-sim.mjs`:
   - Export `simulate(rules, { rounds, seed })` (the rules module is passed in) and `formatReport(result)`. The CLI `main()` runs only when invoked directly (guard as in `scripts/check-layers.mjs`), loads the rules with `await import(new URL("../src/lib/xidach/rules.ts", import.meta.url).href)`, and accepts `--rounds N` and `--seed N` (defaults 1,000,000 and 1). The test imports `simulate` and passes the statically imported rules.
   - Seeded PRNG (mulberry32) and Fisher–Yates over `newDeck()`. No `Math.random`. Every strategy pair uses the same shuffles.
   - One banker against one player, bet 1: `deal`, stop at once on a banker natural, else the player plays, then the banker, then `settle`. Never draw when `draw` is false; always draw when `stand` is false.
   - Player strategies: stand at 16, 17, 18, 19, and **counting**. Counting = best response computed from the cards it can see (its own hand, so the other 52 − n cards): value of standing = exact distribution of the banker's final hand drawn from those cards (by rank class A, 2–9, ten; conditioned on no banker natural) against `settle`; value of drawing = average over the possible next cards; pick the larger, recursively, memoised by the hand's rank classes and the banker threshold. It assumes the banker's threshold is known. Cache hand values by rank-class multiset so it stays fast.
   - Banker strategies: stand at 16, 17, 18, 19, and **reads the card count**: for each player card count (2 to 5) the threshold with the best banker result in that group, chosen from the four runs on the same shuffles (the banker does see card counts, GAM-15). The counting player uses thresholds 16 to 19 only; against the count-reading banker it uses its 16 response.
   - Output: one table, rows = player strategies, columns = banker strategies, cell = banker's average result per bet in percent (positive = banker ahead) with its 95% interval (1.96 × sd / √rounds), followed by rounds, seed, and one line on the limits: one player per round, the count-reading column is picked on the same data and so slightly favours the banker.
3. Target about 1 minute for the default run; if slower than 90 s, lower the default rounds (not below 400,000) and record the timing in `impl-log.md`.
4. Run Checks, run the simulation, put the table and a two-sentence reading of it in `impl-log.md` for the PR body.

## Specialist input used
None (no consult files; Size S, Gate none).

## Assumptions
- Cards are strings `<rank><suit>`; the stored deck is the remaining cards. SIM-280 is being planned in parallel: its card and deck columns should hold `Card[]` this way. No file is shared with it except possibly `package.json` (unlikely).
- A five-card hand totalling under 16 is ngũ linh and may stand: GAM-14 ranks ngũ linh as "five cards with a total of 21 or less" and GAM-15 forbids drawing a sixth card.
- A hand over 21 may stand (it ends the hand); GAM-15 does not end it automatically.
- Each ace picks its value independently in 2 or 3 card hands (so A+A+A = 21 as 10+10+1).
- A drawn fourth card turns every ace into 1, so a hand that could stand with 3 cards may have to draw again with 4; the timeout rule follows this.
- Deal order is round-robin in seat order, banker last; it has no effect on fairness with a random deck.
- `settle` does not validate the bet; range and bank checks, including the "highest bet that still fits", belong to SIM-283.
- Shuffling (cryptographic) is SIM-284; hand names and suit words are UI copy (SIM-281, SIM-286), not in this library.
- The simulation does not model several players in one round, or a banker that reads more than the card count.
- `CLAUDE.md` Commands is not edited here; listing `pnpm xidach:sim` there is a follow-up.
- Size: about 450 to 550 changed lines, mostly tests; one cycle, so no split.

## Blocking questions
None

## Split proposal
None
