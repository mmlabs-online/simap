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
  commitment: "Commitment (SHA-256, published before sales)",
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
    numberLabel: (n: number) => `Ticket ${n} number`,
    remove: (n: number) => `Remove ticket ${n}`,
    add: "Add number",
    random: "Random",
    randomNone: "Every number is already taken.",
    total: (n: number, total: number) =>
      `${n} ${plural(n, "ticket", "tickets")} · ${cookies(total)}`,
    balance: (n: number) => `Your balance: ${cookies(n)}`,
    submit: "Buy",
    buying: "Buying…",
    issue: {
      incomplete: "Enter three digits.",
      duplicate: "Already in this list.",
      held: "You already hold this number.",
    },
    block: {
      sales_closed: "Sales for this draw are closed.",
      empty: "Enter at least one number.",
      invalid: "Fix the highlighted numbers.",
      cap: (remaining: number) =>
        `You can buy ${remaining} more ${plural(remaining, "ticket", "tickets")} in this draw.`,
      short: "You do not have enough cookies.",
    } satisfies Record<BuyBlock, string | ((remaining: number) => string)>,
    success: (n: number, charged: number) =>
      `Bought ${n} ${plural(n, "ticket", "tickets")} for ${cookies(charged)}.`,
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
  card: {
    title: "SiLoteri",
    kiosk: "Go to the kiosk",
    myResults: "My last results",
    noMyResults: "You have no results yet.",
    myResultRow: (drawNo: number, time: string) => `Draw #${drawNo} · ${time}`,
    myResultNumber: (n: string) => `Winning number ${n}`,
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
    saltLabel: "Salt",
    hashLabel: "Hash",
    howToCheck: (orgId: string, drawNo: number, number: string, salt: string) =>
      `How to check: the SHA-256 of "${orgId.toLowerCase()}:${drawNo}:${number}:${salt.toLowerCase()}" equals the hash.`,
  },
} as const;
