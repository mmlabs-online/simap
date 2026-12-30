import { waitText } from "@/lib/format";
import type { Said } from "@/lib/xidach/announce";
import type { Outcome as TapeKind } from "@/lib/xidach/look";
import {
  cardRank,
  cardSuit,
  evaluateHand,
  type Card,
  type HandValue,
  type Rank,
  type Result,
  type Suit,
} from "@/lib/xidach/rules";
import {
  isBusyAnswer,
  moneyOf,
  ownHand,
  type BetIssue,
  type EndedReason,
  type OpenIssue,
} from "@/lib/xidach/sheet";
import type { RoundView } from "@/lib/xidach/view";
import type { XidachScene } from "@/lib/xidach/scene";
import { apiErrorMessage } from "./api";
import { cookieNumber, cookies } from "./cookies";
import { gamingCopy } from "./gaming";

/** Configurations → Gaming copy of the GAM-13 game. Its name stays Vietnamese (D255). */
export const xidachSettingsCopy = {
  title: "Xì dách",
  lead: "Vietnamese blackjack at a table on the map. The member who opens a round is the banker and sets the bet range. There is no maximum bet.",
  enabled: {
    label: "Turn xì dách on",
    hint: "Turning this off stops new rounds and bets. A round that already has a bet finishes and pays out.",
  },
  tables: {
    heading: "Tables",
    open: (codes: string[]): string =>
      `${codes.length === 1 ? "Table" : "Tables"} in ${codes.join(", ")}`,
    closed: (codes: string[]): string => `Closed, room disabled: ${codes.join(", ")}`,
    small: (code: string): string =>
      `${code}: Small table without chairs. Replace it with the new one to sit around it. It cannot be placed again once removed.`,
    none: "No xì dách table is placed. Nobody can play until you place one in a room's layout.",
    allClosed: "Every room with a table is disabled, so nobody can play.",
    roomsLink: gamingCopy.status.roomsLink,
  },
  eventRunning: "The event ranking is on. No new round can open until it is turned off.",
  loading: "Loading Xì dách settings…",
  saved: "Xì dách settings saved.",
  retry: gamingCopy.retry,
  save: gamingCopy.save,
  saving: gamingCopy.saving,
  pointsOff: gamingCopy.pointsOff,
};

/** The hands keep their Vietnamese names in the English UI (GAM-16 *Words*); show them with `lang="vi"`. */
export const xidachHandNames = {
  xi_bang: "Xì bàng",
  xi_dach: "Xì dách",
  ngu_linh: "Ngũ linh",
  quac: "Quắc",
} as const;

const players = (n: number): string => `${n} ${n === 1 ? "player" : "players"}`;
const bets = (n: number): string => `${n} ${n === 1 ? "bet" : "bets"}`;

/** The open, bet and waiting sheets of the table (GAM-16). */
export const xidachSheetCopy = {
  titles: {
    open: "Open a round",
    bet: (banker: string): string => `Join ${banker}'s round`,
    join: "Join the round",
    waitingPlayers: "Waiting for players",
    waitingDeal: "Waiting for the deal",
    round: "Your round",
    ended: "Round closed",
  },
  close: "Close",
  /** The panel of an own round on a wide screen. */
  panel: {
    name: (game: string): string => `Your ${game} round`,
    yourTurn: "Your turn",
    fold: "Fold the panel",
    unfold: "Unfold the panel",
    cancelClose: "Cancel round and close",
  },
  tableButton: { open: "Open a round", join: "Join the round" },
  fun: "Just for fun. Cookies have no cash value.",
  balance: (n: number): string => `Your balance: ${cookies(n)}`,
  canLose: (n: number): string => `You can lose up to ${cookies(n)}`,
  timeLeft: (s: number): string => `${s} s left to bet`,
  retry: "Try again",
  goToRound: "Go to your round",
  loading: "Loading your round…",
  loadFailed: "We could not load this.",
  done: "Done",
  open: {
    lowest: "Lowest bet",
    highest: "Highest bet",
    bank: "Your bank",
    covers: (n: number, bet: number): string => `Covers ${bets(n)} of ${cookieNumber(bet)}.`,
    atLeast: (n: number): string => `At least ${cookieNumber(n)}.`,
    heldNote: "The whole bank is held now. What you do not lose comes back after the round.",
    submit: "Open round",
    submitting: "Opening…",
    seeLast: "See your last round",
  },
  bet: {
    banker: "Banker",
    range: "Bets",
    rangeValue: (min: number, max: number): string =>
      `${cookieNumber(min)} to ${cookieNumber(max)}`,
    covered: "Highest bet the bank still covers",
    coveredUnknown: "Not known yet",
    full: "This table is full.",
    bankUsedUp: "The bank is used up.",
    label: "Your bet",
    twice: (bet: number): string =>
      `We hold twice your bet. A normal win or loss is ${cookieNumber(bet)}.`,
    /** Around the three hand names that pay double. */
    double: (bet: number): string => ` pay double: ${cookieNumber(bet)}.`,
    and: " and ",
    comma: ", ",
    final: "A bet is final.",
    submit: (bet: number | null): string => (bet === null ? "Bet" : `Bet ${cookieNumber(bet)}`),
    submitting: "Betting…",
  },
  waiting: {
    players: (n: number, max: number): string => `Players ${n} of ${max}`,
    nobody: "Nobody has bet yet.",
    playerBet: (name: string, bet: number): string => `${name} · bet ${cookieNumber(bet)}`,
    bankHeld: (n: number): string => `Bank ${cookieNumber(n)} · held`,
    yourBet: (bet: number, held: number): string =>
      `Your bet ${cookieNumber(bet)} · ${cookieNumber(held)} held`,
    others: (banker: string): string => `Banker: ${banker}`,
    otherPlayers: "Also at the table",
    dealingIn: (s: number): string => `Dealing in ${s} s at the latest`,
    closingIn: (s: number): string => `Closes in ${s} s if nobody bets`,
    needsBet: "Needs at least one bet.",
    deal: "Deal now",
    dealing: "Dealing…",
    cancel: "Cancel round",
    cancelling: "Cancelling…",
    closingCancels: "Closing this cancels the round.",
    closingOrLeaving: "Closing this or leaving the page cancels the round.",
    goesOn: "The round goes on if you close this.",
    betStays: "Closing this does not take your bet back.",
    joined: (name: string, n: number): string => `${name} joined. ${players(n)}.`,
  },
  ended: {
    cancelled: "This round was closed before anyone bet. The bank went back to the banker.",
    started: "Betting is closed for this round.",
    gone: "This round is no longer open.",
  } satisfies Record<EndedReason, string>,
  /** The fixed lines that post to the chat of the round's room; Vietnamese, as the game's own words are. */
  quick: {
    lines: ["Hên quá!", "Xui ghê!", "Rút nữa đi!", "Dằn thôi!", "Nhanh lên nào!", "Ván nữa không?"],
    group: "Quick lines to the room chat",
    caption: "Say it in the room chat",
    sent: (line: string): string => `Sent to the chat: ${line}`,
    lost: "No answer. It may have arrived: check the chat before you press again.",
    noToken: "The security check did not finish. Your line was not sent.",
    check: {
      panel: "Answer the security check under the message field.",
      dialog: "Close this, then answer the security check under the message field.",
      dialogCancels:
        "The chat asks for a security check. Closing now cancels the round: answer it after someone has bet.",
    },
  },
  /** The button that returns to an own round; `s` = the seconds left of its phase. */
  chip: {
    result: "See the result",
    back: "Back to",
    game: "xì dách",
    left: (s: number): string => ` · ${s} s`,
  },
};

/** Why a form cannot be sent yet. */
export function xidachOpenIssueText(issue: OpenIssue): string {
  switch (issue.code) {
    case "invalid":
      return "Enter a whole number, at least 1.";
    case "below_lowest":
      return "Highest bet must be at least the lowest.";
    case "bank_too_big":
      return "The bank can be at most 1,000,000,000.";
    case "bank_too_small":
      return `Bank must be at least ${cookieNumber(issue.amount)} (twice the highest bet).`;
    case "not_enough_points":
      return `You only have ${cookies(issue.amount)}.`;
  }
}

export function xidachBetIssueText(issue: BetIssue, min: number, max: number): string {
  switch (issue.code) {
    case "invalid":
      return "Enter a whole number, at least 1.";
    case "bet_out_of_range":
      return `Bet from ${cookieNumber(min)} to ${cookieNumber(max)}.`;
    case "bank_limit":
      return xidachRefusalText({ code: "bank_limit", cap: issue.cap });
    case "not_enough_points":
      return xidachRefusalText({ code: "not_enough_points" }, { need: issue.need });
  }
}

/** A refusal or failure of this game in its own words; the rest reads as the API message. */
export function xidachRefusalText(
  f: { code: string; status?: number | null; cap?: number; retryAfterS?: number },
  o: {
    /** The cookies the refused request would have held. */
    need?: number;
    /** Who bet while the round was being cancelled. */
    name?: string;
    /** An open or bet request that is kept to be sent again. */
    held?: boolean;
  } = {},
): string {
  // While a request is held, an earlier try is unconfirmed: a busy table says nothing about that one.
  if (o.held && (f.code === "unavailable" || f.code === "internal")) {
    return "We could not confirm this. Try again: your cookies are held only once.";
  }
  if (isBusyAnswer({ code: f.code, status: f.status ?? null, retryAfterS: f.retryAfterS })) {
    return "The table was busy, so nothing changed. Try again.";
  }
  switch (f.code) {
    case "too_far":
      return "Walk up to the table.";
    case "not_checked_in":
    case "not_checked_in_here":
      return "Check in to this room to play.";
    case "not_enough_points":
      return o.need === undefined
        ? "You do not have enough cookies."
        : `You do not have enough cookies. You need ${cookieNumber(o.need)}.`;
    case "bank_limit":
      if (f.cap === undefined) break;
      return f.cap === 0
        ? xidachSheetCopy.bet.bankUsedUp
        : `The bank can only cover up to ${cookieNumber(f.cap)} now.`;
    case "too_many_rounds":
      if (f.retryAfterS === undefined) break;
      return `Too many rounds without a bet in a short time. Try again in ${waitText(f.retryAfterS)}.`;
    case "round_has_bets":
      return o.name ? `${o.name} just bet, so the round goes on.` : apiErrorMessage(f.code);
    case "not_allowed":
      return "This account can't play.";
    case "not_found":
      return "This round is no longer available.";
  }
  return apiErrorMessage(f.code);
}

const RANK_NAMES: Record<Rank, string> = {
  A: "ace",
  "2": "two",
  "3": "three",
  "4": "four",
  "5": "five",
  "6": "six",
  "7": "seven",
  "8": "eight",
  "9": "nine",
  "10": "ten",
  J: "jack",
  Q: "queen",
  K: "king",
};
const SUIT_NAMES: Record<Suit, string> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };

const listNames = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** The table on the room map (GAM-16 *On the map*). No bet, bank or amount is ever said here. */
export const xidachMapCopy = {
  /** The group of names at the places of the large set. */
  names: `Players at the ${xidachSettingsCopy.title} table`,
  /** On the disc of the banker's hand. */
  bankerMark: "B",
  button: {
    open: { text: "Open a round", label: `Open a round of ${xidachSheetCopy.chip.game}` },
    join: { text: "Join", label: `Join the ${xidachSheetCopy.chip.game} round` },
  },
  label: {
    bankerBets: (min: number, max: number): string => {
      const range = `${cookieNumber(min)}-${cookieNumber(max)}`;
      // A very long range leaves no room for the word.
      return range.length > 11 ? ` · bets ${range}` : ` is banker · bets ${range}`;
    },
    isBanker: " is banker",
    joined: (n: number, max: number): string => `${n} of ${max} joined`,
    playersDrawing: "Players drawing",
    bankerDrawing: "Banker drawing",
    seconds: (s: number): string => ` · ${s} s`,
  },
  results: {
    won: (names: string): string => `Won: ${names}`,
    more: (n: number): string => ` (+${n})`,
    banker: "Banker beats everyone",
    tied: "All tied",
    nobody: "Nobody won",
  },
  said: {
    opened: (name: string, min: number, max: number): string =>
      `${name} opened a ${xidachSheetCopy.chip.game} round, bets ${cookieNumber(min)} to ${cookieNumber(max)}.`,
    dealt: "Cards dealt.",
  },
  list: {
    button: `${xidachSettingsCopy.title} table`,
    banker: "Banker",
    none: "No round",
  },
};

type Outcome = { name: string; result?: Result };

/** The second line of the label at the reveal: the first two winners, or what happened to everyone. */
export function xidachResultsSummary(players: readonly Outcome[]): { text: string; more: string } {
  const copy = xidachMapCopy.results;
  const winners = players.filter((p) => p.result === "win").map((p) => p.name);
  if (winners.length > 0) {
    return {
      text: copy.won(winners.slice(0, 2).join(", ")),
      more: winners.length > 2 ? copy.more(winners.length - 2) : "",
    };
  }
  const all = (r: Result) => players.every((p) => p.result === r);
  return { text: all("lose") ? copy.banker : all("tie") ? copy.tied : copy.nobody, more: "" };
}

export function xidachResultsSaid(players: readonly Outcome[]): string {
  const winners = players.filter((p) => p.result === "win").map((p) => p.name);
  return winners.length > 0
    ? `Results: ${listNames(winners)} won.`
    : `Results: ${xidachResultsSummary(players).text}.`;
}

/** The whole table in words, without the seconds. */
export function xidachStateLine(scene: XidachScene): string {
  const { banker, players, phase, range } = scene;
  // Nothing is said of the cards before the deal.
  const value = (cards: readonly Card[] | undefined, count: number) =>
    cards ? `, ${handText(evaluateHand(cards))}` : count > 0 ? `, ${cardCount(count)}` : "";
  const parts = [
    `${xidachMapCopy.list.button}.`,
    `${banker.name}${xidachMapCopy.label.isBanker}${value(banker.cards, banker.cardCount)}.`,
    ...(range ? [`Bets ${cookieNumber(range.min)} to ${cookieNumber(range.max)}.`] : []),
    ...players.map((p) => {
      const result = p.result ? `, ${xidachPlayCopy.results[p.result]}` : "";
      return `${p.seat}: ${p.name}${value(p.cards, p.cardCount)}${result}.`;
    }),
  ];
  if (players.length === 0) parts.push("No players yet.");
  if (phase === "players") parts.push(`${xidachPlayCopy.playersDrawing}.`);
  if (phase === "banker") parts.push(`${xidachPlayCopy.bankerDrawing}.`);
  return parts.join(" ");
}

/** "ace of spades". */
export const cardName = (card: Card): string =>
  `${RANK_NAMES[cardRank(card)]} of ${SUIT_NAMES[cardSuit(card)]}`;

const points = (n: number): string => `${n} points`;

/** A hand in words: its name, else its points. Names are Vietnamese: show them with `lang="vi"`. */
export const handText = (hand: HandValue): string =>
  hand.kind === "points" ? points(hand.total) : xidachHandNames[hand.kind];

const cardCount = (n: number): string => `${n} ${n === 1 ? "card" : "cards"}`;
const signed = (n: number): string =>
  `${n > 0 ? "+" : n < 0 ? "−" : ""}${cookieNumber(Math.abs(n))}`;
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The play and result sheets (GAM-16). */
export const xidachPlayCopy = {
  titles: { play: "Your round", result: "Results" },
  playersDrawing: "Players are drawing",
  bankerDrawing: "Banker is drawing",
  timeLeft: (s: number): string => `${s} s left`,
  auto: "If time runs out, simap draws to 16 and stands for you.",
  others: "Others at the table",
  yourCards: "Your cards",
  points,
  banker: "(banker)",
  cardCount,
  bet: (n: number): string => `bet ${cookieNumber(n)}`,
  draw: "Draw",
  drawing: "Drawing…",
  stand: "Stand",
  standing: "Standing…",
  /* The reasons; all but the first follow a hand name. */
  underSixteen: "Too low to stand. Draw until 16 or more.",
  fiveCards: ": five cards, nothing more to draw. Press Stand.",
  over: " (over 21). Press Stand.",
  nothingToDraw: ": nothing to draw. Press Stand.",
  timeUp: "Time is up.",
  /** The phase ran out; who ended this hand is not known. */
  handTimedOut: "Time was up.",
  notConfirmed: "We could not confirm this. Try again.",
  stood: "You stood. Waiting for the others.",
  bankerLater: "You draw after the players.",
  drawingNow: (name: string): string => `${name} is drawing.`,
  /** Around the hand name. */
  nobodyDrew: { before: (banker: string): string => `${banker} had `, after: ", so nobody drew." },
  results: { win: "Won", lose: "Lost", tie: "Tie" } satisfies Record<Result, string>,
  /** The viewer's own result, on the felt; `even` = a banker whose net is 0. */
  tape: { win: "You won", lose: "You lost", tie: "Tie", even: "Even" } satisfies Record<
    TapeKind,
    string
  >,
  signed,
  returned: (n: number): string => `${cookieNumber(n)} returned to your balance`,
  tableFree: (s: number): string => `Table free in ${s} s`,
  newRound: "Open a new round",
  /** Said when the sheet could not open by itself. */
  notOpened: {
    dealt: "Your cards are dealt. Use the button to return to your round.",
    turn: "Your turn as banker. Use the button to return to your round.",
    result: "Your round has ended. Use the button to see the result.",
  },
};

/** The first line of the result, from the viewer's side. */
export function xidachResultTitle(round: RoundView): string {
  const net = moneyOf(round)?.net;
  if (net === undefined) return xidachPlayCopy.titles.result;
  const banker = round.you === "banker";
  if (net === 0) return banker ? "You are even" : "Tie. You keep your cookies.";
  const moved = `${net > 0 ? "You won" : "You lost"} ${cookies(Math.abs(net))}`;
  return banker ? `${moved} overall` : moved;
}

/** One message for what is new (GAM-16 *Reduced motion*). */
export function xidachSaidText(events: readonly Said[], round: RoundView): string {
  const own = ownHand(round)?.cards ?? [];
  const value = own.length > 0 ? `${handText(evaluateHand(own))}.` : "";
  const names = (cards: readonly Card[]) => cards.map(cardName).join(", ");
  const seconds = (s: number | null) => (s === null ? "" : ` ${s} seconds.`);
  return events
    .map((e) => {
      switch (e.kind) {
        case "dealt":
          return `Cards dealt. ${capital(names(e.cards))}. ${value}${seconds(e.seconds)}`;
        case "drew":
          return `${e.byServer ? "Time was up. New cards:" : "You drew"} ${names(e.cards)}. ${value}`;
        case "turn":
          return `Your turn as banker.${seconds(e.seconds)}`;
        case "ten":
          return "10 seconds left.";
        case "result": {
          const banker = round.banker.cards;
          const hands =
            own.length === 0
              ? ""
              : round.you === "player" && banker
                ? ` Your ${handText(evaluateHand(own))}, ${round.banker.name} ${handText(evaluateHand(banker))}.`
                : ` Your ${value}`;
          const title = xidachResultTitle(round);
          return `Results.${hands} ${title}${title.endsWith(".") ? "" : "."}`;
        }
      }
    })
    .join(" ");
}
