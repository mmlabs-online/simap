import type { BuyBlock } from "@/lib/lottery/picker";
import type { BuyGateReason } from "@/lib/lottery/panel";
import { KIOSK_BUBBLE_CHARS } from "@/lib/lottery/kiosk-view";
import type { MatchRule, ResultDto, TicketResult } from "@/lib/lottery/types";
import { apiErrorMessage } from "./api";
import { cookies } from "./cookies";
import { gamingCopy } from "./gaming";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const spaced = (digits: string) => digits.split("").join(" ");
const num = (n: number) => n.toLocaleString("en-US");
const tickets = (n: number) => `${n} ${plural(n, "ticket", "tickets")}`;

const BUY_ERRORS: Record<string, string> = {
  too_far: "Walk up to the kiosk to buy.",
  not_checked_in: "Check in to this room to buy tickets.",
  not_checked_in_here: "Check in to this room to buy tickets.",
  no_kiosk: "The SiLoteri kiosk is closed.",
  lottery_off: "SiLoteri is closed.",
  points_off: "Cookies are not turned on for this organization.",
  number_taken: "You already hold one of those numbers in this draw.",
  price_changed: "The price changed. Check the new price and try again.",
  not_enough_points: "You do not have enough cookies.",
  not_allowed: "Super-admin accounts cannot buy tickets.",
};

/** English strings of the SiLoteri panel on the check-in map (GAM-04, GAM-05, D36). */
export const lotteryCopy = {
  kiosk: {
    label: "SiLoteri kiosk. Open the lottery",
    /** The Buy button floating above the kiosk (GAM-04). */
    buy: "Buy",
    buyLabel: "Buy SiLoteri tickets",
    /** The prize bubble over a winner's character (GAM-04). */
    prize: (cookies: number): string => `+${cookies.toLocaleString("en-US")} cookies!`,
    /**
     * The result bubble over the kiosk: "Draw #12: 4 7 2", then the jackpot winner count (names hidden) or the names; on
     * an `any_order` draw "Any order wins" and, while the 2-digit prize is on, the 2-digit ticket count (a count only,
     * never names, OQ-300). "Any order wins" is dropped first when the text exceeds the bubble cap.
     */
    result: (r: ResultDto): string => {
      const head = `Draw #${r.drawNo}: ${spaced(r.number)}`;
      const jackpot =
        r.winners !== null
          ? r.winners.length > 0
            ? r.winners.join(", ")
            : null
          : r.winningTicketCount > 0
            ? `${r.winningTicketCount} ${plural(r.winningTicketCount, "winner", "winners")}`
            : null;
      const anyOrder = r.matchRule === "any_order";
      const count = r.twoDigitTicketCount ?? 0;
      const two =
        anyOrder && (r.twoDigitPrize ?? 0) > 0 && count > 0
          ? `${count} ${plural(count, "ticket", "tickets")} matched 2 digits`
          : null;
      const join = (withRule: boolean) =>
        [head, jackpot, withRule && anyOrder ? "Any order wins" : null, two]
          .filter((x): x is string => x !== null)
          .join(" · ");
      const full = join(true);
      return full.length > KIOSK_BUBBLE_CHARS ? join(false) : full;
    },
  },
  title: "SiLoteri",
  close: "Close",
  /** Single source: the Admin settings copy. */
  fun: gamingCopy.siloteri.fun,
  loading: "Loading SiLoteri",
  loadError: "SiLoteri could not be loaded.",
  retry: "Retry",
  jackpot: "Jackpot",
  jackpotPending: (drawNo: number) => `Set when draw #${drawNo} settles`,
  draw: (drawNo: number, time: string) => `Draw #${drawNo} · ${time} (UTC+7)`,
  drawSr: (drawNo: number, time: string) => `Draw #${drawNo} at ${time} (UTC+7)`,
  drawsIn: "Draws in",
  phase: { salesClosed: "Sales closed", drawing: "Drawing…" },
  price: (n: number) => `Ticket price: ${cookies(n)}`,
  closed: "SiLoteri is closed",
  pending: (drawNo: number, time: string) =>
    `No new tickets. Draw #${drawNo} still settles at ${time}.`,
  myTickets: "My tickets this draw",
  myTicketsGroup: (drawNo: number) => `Draw #${drawNo}`,
  noTickets: "You hold no tickets in this draw.",
  cue: {
    "5min": "Draw in 5 minutes.",
    "1min": "Draw in 1 minute.",
  },
  /** The rule line under the jackpot (GAM-05, OQ-298); the 2-digit part only while its prize is above 0 (OQ-296). */
  rule: {
    line: (rule: MatchRule, twoDigitPrize: number): string =>
      rule === "exact"
        ? "This draw: exact order"
        : twoDigitPrize > 0
          ? `Match all 3 digits in any order: share the jackpot. Match 2: +${num(twoDigitPrize)} cookies.`
          : "Match all 3 digits in any order: share the jackpot.",
  },
  /** The ticket outcome badges (text, never colour only). */
  badge: { jackpot: "Jackpot", twoDigits: "2 digits" },
  ticketSr: (number: string, outcome: TicketResult): string =>
    outcome === "won"
      ? `${spaced(number)}, jackpot`
      : outcome === "won_2"
        ? `${spaced(number)}, 2 digits`
        : spaced(number),
  announceResult: (drawNo: number, number: string) =>
    `Draw #${drawNo}: ${number.split("").join(" ")}`,
  gate: {
    walk: "Walk up to the kiosk to buy",
    check_in: "Walk up to the kiosk to buy. Check in to this room first.",
    super_admin: "Super-admin accounts cannot buy tickets.",
    no_kiosk: "The kiosk is closed.",
  } satisfies Record<Exclude<BuyGateReason, "closed">, string>,
  buy: {
    title: "Buy tickets",
    remove: (n: string) => `Remove ticket ${n}`,
    random: "Random",
    randomNone: "Every number is already taken.",
    total: (n: number, total: number) =>
      `${n} ${plural(n, "ticket", "tickets")} · ${cookies(total)}`,
    balance: (n: number) => `Your balance: ${cookies(n)}`,
    submit: "Buy",
    buying: "Buying…",
    issue: {
      incomplete: "Enter three digits.",
      duplicate: "Already on your slip.",
      held: "You already hold this number.",
    },
    block: {
      sales_closed: "Sales for this draw are closed.",
      empty: "Add at least one ticket.",
      invalid: "Fix the highlighted numbers.",
      cap: (remaining: number, cap: number) =>
        remaining > 0
          ? `You can buy ${remaining} more ${plural(remaining, "ticket", "tickets")} in this draw.`
          : `You can hold at most ${cap} tickets in this draw.`,
      short: "You do not have enough cookies.",
    } satisfies Record<BuyBlock, string | ((remaining: number, cap: number) => string)>,
    /** Lists the numbers up to 10 tickets, else the count. */
    success: (numbers: string[], charged: number) =>
      numbers.length <= 10
        ? `Bought ${numbers.join(", ")} for ${cookies(charged)}.`
        : `Bought ${numbers.length} tickets for ${cookies(charged)}.`,
    movedToNext: (drawNo: number) =>
      `Sales for this draw closed. Your numbers now go to draw #${drawNo}.`,
    capRemaining: (remaining: number, cap?: number) => {
      const limit = cap === undefined ? "the ticket limit" : `at most ${cap} tickets`;
      return remaining > 0
        ? `You can hold ${limit} in one draw. You can buy ${remaining} more.`
        : `You can hold ${limit} in one draw.`;
    },
    unknown: "The result is not known. Press Buy again to retry safely.",
    /** The message for a refusal code: the specific line, else the shared API message. */
    errorFor: (code: string): string => BUY_ERRORS[code] ?? apiErrorMessage(code),
  },
  /** The Buy sheet (GAM-05). */
  sheet: {
    title: "Buy SiLoteri tickets",
    digits: { first: "1st digit", second: "2nd digit", third: "3rd digit" },
    /** Under the balls (OQ-304): the three jackpot odds on an `any_order` draw. */
    odds: "Three different digits: 6 in 1,000 for the jackpot. A pair: 3 in 1,000. Three of a kind: 1 in 1,000.",
    /** "Your number: 0 4 blank": an unset digit reads as "blank". */
    yourNumber: (pick: readonly (number | null)[]): string =>
      `Your number: ${pick.map((d) => (d === null ? "blank" : String(d))).join(" ")}`,
    random: "Random",
    add: "Add ticket",
    refused: {
      held: "You already hold this number.",
      duplicate: "This number is already on your slip.",
      /** `any_order`: the same digits in another order are the same ticket (581 = 158); names the matching ticket as entered (D228). */
      same: (as: string, held: boolean): string =>
        held ? `Same as ${spaced(as)}, which you already hold.` : `Same as ${spaced(as)}.`,
    },
    slipTitle: "Your tickets",
    slipEmpty: "Add a ticket to start your slip.",
    boughtTitle: "Your tickets are in",
    buyMore: "Buy more",
    done: "Done",
  },
  card: {
    title: "SiLoteri",
    kiosk: "Go to the kiosk",
    myResults: "My last results",
    noMyResults: "You have no results yet.",
    myResultRow: (drawNo: number, time: string) => `Draw #${drawNo} · ${time}`,
    myResultNumber: (n: string) => `Winning number ${n}`,
    winningLabel: "Winning number",
    won: (p: { jackpot: number; twoDigitCount: number; twoDigitAmount: number }): string => {
      const total = cookies(p.jackpot + p.twoDigitAmount);
      if (p.twoDigitCount <= 0) return `You won ${total}`;
      const two = `2 digits × ${tickets(p.twoDigitCount)} ${num(p.twoDigitAmount)}`;
      return p.jackpot > 0
        ? `You won ${total} (jackpot ${num(p.jackpot)} + ${two})`
        : `You won ${total} (2 digits × ${tickets(p.twoDigitCount)})`;
    },
    lost: "No winning ticket",
    showAll: (n: number) => `Show all (${n} more)`,
    showFewer: "Show fewer",
  },
  results: {
    title: "Last results",
    empty: "No draws have settled yet.",
    row: (drawNo: number, time: string) => `Draw #${drawNo} · ${time}`,
    number: (n: string) => `Number ${spaced(n)}`,
    /** `any_order` result with a 2-digit prize: a count only, never names (OQ-300). */
    twoDigit: (count: number, prize: number) =>
      `${count} ${plural(count, "ticket", "tickets")} matched 2 digits · ${cookies(prize)} each`,
    exact: "Exact order",
    winners: (names: string[]) => `Winners: ${names.join(", ")}`,
    winnerCount: (n: number) =>
      n === 0 ? "No winning tickets" : `${n} winning ${plural(n, "ticket", "tickets")}`,
    prize: (n: number) => `${cookies(n)} each`,
  },
} as const;
