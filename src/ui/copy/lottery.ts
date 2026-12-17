import type { BuyBlock } from "@/lib/lottery/picker";
import type { BuyGateReason } from "@/lib/lottery/panel";
import { apiErrorMessage } from "./api";
import { cookies } from "./cookies";
import { gamingCopy } from "./gaming";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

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
    /** The result bubble over the kiosk: "Draw #12: 4 7 2", then the winner count (names hidden) or the names. */
    result: (drawNo: number, number: string, winners: string[] | null, count: number): string => {
      const head = `Draw #${drawNo}: ${number.split("").join(" ")}`;
      if (winners !== null) return winners.length > 0 ? `${head} · ${winners.join(", ")}` : head;
      return count > 0 ? `${head} · ${count} ${plural(count, "winner", "winners")}` : head;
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
      cap: (remaining: number) =>
        `You can buy ${remaining} more ${plural(remaining, "ticket", "tickets")} in this draw.`,
      short: "You do not have enough cookies.",
    } satisfies Record<BuyBlock, string | ((remaining: number) => string)>,
    /** Lists the numbers up to 10 tickets, else the count. */
    success: (numbers: string[], charged: number) =>
      numbers.length <= 10
        ? `Bought ${numbers.join(", ")} for ${cookies(charged)}.`
        : `Bought ${numbers.length} tickets for ${cookies(charged)}.`,
    movedToNext: (drawNo: number) =>
      `Sales for this draw closed. Your numbers now go to draw #${drawNo}.`,
    capRemaining: (remaining: number) =>
      remaining > 0
        ? `You can hold at most 500 tickets in one draw. You can buy ${remaining} more.`
        : "You can hold at most 500 tickets in one draw.",
    unknown: "The result is not known. Press Buy again to retry safely.",
    /** The message for a refusal code: the specific line, else the shared API message. */
    errorFor: (code: string): string => BUY_ERRORS[code] ?? apiErrorMessage(code),
  },
  /** The Buy sheet (GAM-05). */
  sheet: {
    title: "Buy SiLoteri tickets",
    digits: { hundreds: "Hundreds", tens: "Tens", units: "Units" },
    /** "Your number: 0 4 blank": an unset digit reads as "blank". */
    yourNumber: (pick: readonly (number | null)[]): string =>
      `Your number: ${pick.map((d) => (d === null ? "blank" : String(d))).join(" ")}`,
    random: "Random",
    add: "Add ticket",
    refused: {
      held: "You already hold this number.",
      duplicate: "This number is already on your slip.",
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
    myResultTickets: "Your tickets in this draw",
    /** The visible tag on a winning ticket chip. */
    ticketTag: { won: "Jackpot", won_2: "2 digits" },
    /** Each ticket's outcome for screen readers. */
    ticketOutcome: {
      won: (n: string) => `${n}: jackpot ticket`,
      won_2: (n: string) => `${n}: 2 digits matched, prize`,
      lost: (n: string) => `${n}: no prize`,
    },
    won: (prize: number) => `You won ${cookies(prize)}`,
    lost: "No winning ticket",
    showAll: (n: number) => `Show all (${n} more)`,
    showFewer: "Show fewer",
  },
  results: {
    title: "Last results",
    empty: "No draws have settled yet.",
    row: (drawNo: number, time: string) => `Draw #${drawNo} · ${time}`,
    number: (n: string) => `Number ${n}`,
    winners: (names: string[]) => `Winners: ${names.join(", ")}`,
    winnerCount: (n: number) =>
      n === 0 ? "No winning tickets" : `${n} winning ${plural(n, "ticket", "tickets")}`,
    prize: (n: number) => `${cookies(n)} each`,
  },
} as const;
