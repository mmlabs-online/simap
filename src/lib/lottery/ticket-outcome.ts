import { digitsOf } from "./match";
import type { MatchRule, MyResultDto, TicketResult } from "./types";

type MyTicket = MyResultDto["myTickets"][number];

/** A draw without a stored rule (an older payload or fixture) is read as `exact`. */
export const ruleOf = (x: { matchRule?: MatchRule }): MatchRule => x.matchRule ?? "exact";

/** The outcome of one of my tickets; `result` is absent on an older payload, then `won` decides. */
export const ticketOutcome = (t: MyTicket): TicketResult => t.result ?? (t.won ? "won" : "lost");

const RANK: Record<TicketResult, number> = { won: 0, won_2: 1, lost: 2 };

/** Jackpot tickets first, then 2-digit tickets, then the rest; ascending number within a group. */
export function sortByOutcome(tickets: readonly MyTicket[]): MyTicket[] {
  return [...tickets].sort(
    (a, b) => RANK[ticketOutcome(a)] - RANK[ticketOutcome(b)] || a.number.localeCompare(b.number),
  );
}

/**
 * Which digits of a ticket matched the drawn number. `any_order`: each ticket digit matches at most one drawn digit
 * (multiset, greedy), so 155 against 115 marks the 1 and one 5. `exact`: all digits when the ticket won, else none.
 */
export function matchedMask(
  ticket: MyTicket,
  drawn: string,
  rule: MatchRule,
): [boolean, boolean, boolean] {
  if (rule === "exact") {
    const all = ticketOutcome(ticket) === "won";
    return [all, all, all];
  }
  const rest = digitsOf(Number(drawn));
  const mask = digitsOf(Number(ticket.number)).map((d) => {
    const i = rest.indexOf(d);
    if (i < 0) return false;
    rest.splice(i, 1);
    return true;
  });
  return mask as [boolean, boolean, boolean];
}

/** The parts of a member's prize for one draw: jackpot cookies and the 2-digit tickets with their amount. */
export function prizeParts(r: MyResultDto): {
  jackpot: number;
  twoDigitCount: number;
  twoDigitAmount: number;
} {
  const count = r.twoDigitCount ?? 0;
  const twoDigitAmount = count * (r.twoDigitPrize ?? 0);
  const jackpot = r.jackpotShare ?? Math.max(0, r.prize - twoDigitAmount);
  return { jackpot, twoDigitCount: count, twoDigitAmount };
}
