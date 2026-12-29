// Xì dách banker simulation (GAM-14): the banker's average result per bet, one banker against one player.
// Run: `pnpm xidach:sim [--rounds N] [--seed N]`. Seeded, so a run repeats exactly.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** @typedef {typeof import("../src/lib/xidach/rules.ts")} Rules */
/** @typedef {import("../src/lib/xidach/rules.ts").Card} Card */

const THRESHOLDS = [16, 17, 18, 19];
const PLAYERS = [...THRESHOLDS.map((t) => `stand at ${t}`), "counting"];
const BANKERS = [...THRESHOLDS.map((t) => `stand at ${t}`), "reads card count"];
const CLASSES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]; // ace, 2 to 9, ten
const KEY_SPAN = 6 ** 10;

/** Rank class of every card: ace 1, 2 to 9, ten 10. @param {Rules} rules */
function rankClasses(rules) {
  return new Map(
    rules.newDeck().map((card) => {
      const rank = rules.cardRank(card);
      return [card, rank === "A" ? 1 : Math.min(10, Number(rank) || 10)];
    }),
  );
}

/**
 * @typedef {{ cards: readonly Card[]; key: number; kind: string; total: number; draw: boolean;
 *   stand: boolean; next: Hand[] }} Hand
 */

/** Hand facts from the rules, cached by the multiset of rank classes. @param {Rules} rules */
function cachedHands(rules) {
  const classes = rankClasses(rules);
  const power = [0, ...CLASSES.map((c) => 6 ** (c - 1))];
  const cache = new Map();
  /** @returns {Hand} */
  const info = (/** @type {readonly Card[]} */ cards) => {
    let key = 0;
    for (const card of cards) key += power[classes.get(card) ?? 0];
    let hand = cache.get(key);
    if (!hand) {
      hand = { cards, key, ...rules.evaluateHand(cards), ...rules.allowedActions(cards), next: [] };
      cache.set(key, hand);
    }
    return hand;
  };
  /** The hand with one more card of class `c`. */
  const add = (/** @type {Hand} */ hand, /** @type {number} */ c) =>
    (hand.next[c] ??= info([...hand.cards, `${rules.RANKS[c - 1]}S`]));
  return { info, add };
}

/** @param {{ draw: boolean; stand: boolean; total: number }} hand @param {number} at */
const drawsAt = (hand, at) => hand.draw && (!hand.stand || hand.total < at);

/**
 * The counting player: the best response to a banker that stands at `bankerAt`, using only the cards it
 * sees (its own hand) and knowing that the banker has no natural.
 * @param {Rules} rules
 * @returns {(cards: readonly Card[], bankerAt: number) => boolean} whether to draw
 */
export function createCountingPlayer(rules) {
  const { info, add } = cachedHands(rules);
  const classes = rankClasses(rules);
  const card = /** @param {number} c @returns {Card} */ (c) => `${rules.RANKS[c - 1]}S`;
  const memo = new Map();
  const isNatural = (/** @type {number} */ a, /** @type {number} */ b) =>
    (a === 1 && (b === 1 || b === 10)) || (a === 10 && b === 1);

  /** Cards not in the hand, by rank class. @param {readonly Card[]} cards */
  function unseen(cards) {
    const left = [0, 4, 4, 4, 4, 4, 4, 4, 4, 4, 16];
    for (const c of cards) left[classes.get(c) ?? 0]--;
    return left;
  }

  /** The chance that two of the cards left are not a natural. @param {number[]} left */
  function noNatural(left) {
    const size = left.reduce((a, b) => a + b, 0);
    return 1 - (left[1] * (left[1] - 1 + 2 * left[10])) / (size * (size - 1));
  }

  /** The player's average delta when it stands on `player`. */
  function standValue(/** @type {Hand} */ player, /** @type {number} */ bankerAt) {
    const left = unseen(player.cards);
    const size = 52 - player.cards.length;
    /** @type {Map<Hand, number>} */
    let level = new Map();
    /** Final banker hands that settle alike, by kind and total. */
    const finals = new Map();
    const put = (
      /** @type {Map<Hand, number>} */ into,
      /** @type {Hand} */ hand,
      /** @type {number} */ weight,
    ) => into.set(hand, (into.get(hand) ?? 0) + weight);
    for (const a of CLASSES) {
      for (const b of CLASSES) {
        const weight = (left[a] * (left[b] - (a === b ? 1 : 0))) / (size * (size - 1));
        if (weight > 0 && !isNatural(a, b)) put(level, info([card(a), card(b)]), weight);
      }
    }
    // The banker's hands, one card count at a time; equal multisets merge.
    for (let n = 2; level.size > 0; n++) {
      const next = new Map();
      for (const [banker, weight] of level) {
        if (!drawsAt(banker, bankerAt)) {
          const alike = `${banker.kind} ${banker.total}`;
          const found = finals.get(alike);
          if (found) found.weight += weight;
          else finals.set(alike, { cards: banker.cards, weight });
          continue;
        }
        const own = unseen(banker.cards);
        for (const c of CLASSES) {
          const count = left[c] - ((c === 10 ? 16 : 4) - own[c]);
          if (count > 0) put(next, add(banker, c), (weight * count) / (size - n));
        }
      }
      level = next;
    }
    let value = 0;
    for (const f of finals.values())
      value += f.weight * rules.settle(player.cards, f.cards, 1).delta;
    return value / noNatural(left);
  }

  /** @returns {{ value: number; draw: boolean }} */
  function best(/** @type {Hand} */ hand, /** @type {number} */ bankerAt) {
    const key = hand.key * 100 + bankerAt;
    let found = memo.get(key);
    if (found) return found;
    const stand = hand.stand ? standValue(hand, bankerAt) : -Infinity;
    let draw = -Infinity;
    if (hand.draw) {
      // Each next card, weighted by its chance given that the banker's two cards are no natural.
      const left = unseen(hand.cards);
      let sum = 0;
      let weights = 0;
      for (const c of CLASSES) {
        if (left[c] === 0) continue;
        left[c]--;
        const weight = (left[c] + 1) * noNatural(left);
        left[c]++;
        sum += weight * best(add(hand, c), bankerAt).value;
        weights += weight;
      }
      draw = sum / weights;
    }
    found = { value: Math.max(stand, draw), draw: draw > stand };
    memo.set(key, found);
    return found;
  }

  return (cards, bankerAt) => best(info(cards), bankerAt).draw;
}

/** One counting player per rules module: its responses do not depend on the run. */
const countingPlayers = new WeakMap();

/** mulberry32: a number in [0, 1). @param {number} seed */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sums of the banker's results, per player card count (index 2 to 5). */
const sums = () => ({ sum: [0, 0, 0, 0, 0, 0], squares: [0, 0, 0, 0, 0, 0] });

/** @param {number} sum @param {number} squares @param {number} rounds */
function average(sum, squares, rounds) {
  const mean = sum / rounds;
  const sd = Math.sqrt(Math.max(0, squares / rounds - mean * mean));
  return { mean, ci95: (1.96 * sd) / Math.sqrt(rounds) };
}

/**
 * Every strategy pair plays the same shuffles, bet 1.
 * @param {Rules} rules
 * @param {{ rounds: number; seed: number }} options
 */
export function simulate(rules, { rounds, seed }) {
  const next = random(seed);
  const { info } = cachedHands(rules);
  let counting = countingPlayers.get(rules);
  if (!counting) countingPlayers.set(rules, (counting = createCountingPlayer(rules)));
  const deltas = new Map();
  /** The banker's result. @param {Card[]} player @param {Card[]} banker */
  const score = (player, banker) => {
    const key = info(player).key * KEY_SPAN + info(banker).key;
    let found = deltas.get(key);
    if (found === undefined) {
      found = 0 - rules.settle(player, banker, 1).delta;
      deltas.set(key, found);
    }
    return found;
  };
  /**
   * @param {Card[]} cards @param {Card[]} deck
   * @param {(cards: Card[]) => boolean} wantsDraw
   */
  const play = (cards, deck, wantsDraw) => {
    let hand = { cards, deck };
    while (wantsDraw(hand.cards)) hand = rules.drawCard(hand.cards, hand.deck);
    return hand;
  };
  const fixed = THRESHOLDS.map((at) => (/** @type {Card[]} */ cards) => drawsAt(info(cards), at));
  const counters = THRESHOLDS.map(
    (at) => (/** @type {Card[]} */ cards) => info(cards).draw && counting(cards, at),
  );
  // tallies[player][banker threshold]; the counting row holds its response to that threshold.
  const tallies = PLAYERS.map(() => THRESHOLDS.map(sums));
  // The counting player keeps its 16 response against the count-reading banker.
  const countingReader = THRESHOLDS.map(sums);
  const add = (
    /** @type {ReturnType<typeof sums>} */ to,
    /** @type {number} */ n,
    /** @type {number} */ x,
  ) => {
    to.sum[n] += x;
    to.squares[n] += x * x;
  };

  const fresh = rules.newDeck();
  for (let round = 0; round < rounds; round++) {
    const shuffled = fresh.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const { hands, banker, deck: rest } = rules.deal(shuffled, 1);
    const deck = rest.slice(0, 6); // at most 3 more cards for the player and 3 for the banker
    const { kind } = info(banker);
    if (kind === "xi_bang" || kind === "xi_dach") {
      const x = score(hands[0], banker);
      for (const row of tallies) for (const to of row) add(to, 2, x);
      for (const to of countingReader) add(to, 2, x);
      continue;
    }
    // The banker's final hand depends only on how many cards the player took.
    /** @type {Card[][]} */
    const banked = [];
    const bankerHand = (/** @type {number} */ taken, /** @type {number} */ t) =>
      (banked[taken * 4 + t] ??= play(banker, deck.slice(taken), fixed[t]).cards);
    const versus = (/** @type {Card[]} */ player, /** @type {number} */ t) =>
      score(player, bankerHand(player.length - 2, t));

    fixed.forEach((wantsDraw, p) => {
      const player = play(hands[0], deck, wantsDraw).cards;
      THRESHOLDS.forEach((_, t) => add(tallies[p][t], player.length, versus(player, t)));
    });
    counters.forEach((wantsDraw, t) => {
      const player = play(hands[0], deck, wantsDraw).cards;
      add(tallies[THRESHOLDS.length][t], player.length, versus(player, t));
      if (t === 0) {
        THRESHOLDS.forEach((_, b) => add(countingReader[b], player.length, versus(player, b)));
      }
    });
  }

  const total = (/** @type {number[]} */ xs) => xs.reduce((a, b) => a + b, 0);
  const rows = PLAYERS.map((player, p) => {
    const cells = tallies[p].map((t) => average(total(t.sum), total(t.squares), rounds));
    // Reads the card count: the best threshold for each player card count.
    const reader = p === THRESHOLDS.length ? countingReader : tallies[p];
    let sum = 0;
    let squares = 0;
    for (let n = 2; n <= 5; n++) {
      const top = reader.reduce((a, b) => (b.sum[n] > a.sum[n] ? b : a));
      sum += top.sum[n];
      squares += top.squares[n];
    }
    cells.push(average(sum, squares, rounds));
    return { player, cells: cells.map((c, i) => ({ banker: BANKERS[i], ...c })) };
  });
  return { rounds, seed, rows };
}

/** @param {ReturnType<typeof simulate>} result Markdown table and notes. */
export function formatReport({ rounds, seed, rows }) {
  const percent = (/** @type {number} */ v) => `${v > 0 ? "+" : ""}${(100 * v).toFixed(2)}`;
  return [
    "Banker's average result per bet, % (positive = banker ahead), with the 95% interval.",
    "",
    `| Player \\ Banker | ${BANKERS.join(" | ")} |`,
    `|---|${BANKERS.map(() => "---").join("|")}|`,
    ...rows.map(
      (r) =>
        `| ${r.player} | ${r.cells.map((c) => `${percent(c.mean)} ± ${(100 * c.ci95).toFixed(2)}`).join(" | ")} |`,
    ),
    "",
    `Rounds ${rounds}, seed ${seed}.`,
    "Limits: one player per round; the count-reading column is picked on the same data, so it slightly favours the banker.",
  ].join("\n");
}

async function main() {
  const { values } = parseArgs({
    options: {
      rounds: { type: "string", default: "1000000" },
      seed: { type: "string", default: "1" },
    },
  });
  const rules = await import(new URL("../src/lib/xidach/rules.ts", import.meta.url).href);
  console.log(
    formatReport(simulate(rules, { rounds: Number(values.rounds), seed: Number(values.seed) })),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
