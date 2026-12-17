import {
  LOTTERY_MAX_TICKETS_PER_MEMBER,
  type MatchRule,
  type MyResultDto,
  type ResultDto,
  type TicketResult,
  type UnsettledDrawDto,
} from "./types";

type Row = Record<string, unknown>;

/** Builds from an explicit key list, so a stray `number` or `salt` on a row never reaches a client (GAM-07). */
export function toUnsettledDraw(
  r: Row,
  o: { myTickets: string[]; jackpotPending: boolean; superAdmin?: boolean; cap?: number },
): UnsettledDrawDto {
  const myTickets = [...o.myTickets].sort();
  return {
    id: r.id as string,
    drawNo: r.drawNo as number,
    openedAt: r.openedAt as string,
    salesCloseAt: r.salesCloseAt as string,
    drawAt: r.drawAt as string,
    ticketPrice: r.ticketPrice as number,
    jackpot: r.jackpot as number,
    jackpotPending: o.jackpotPending,
    commitment: r.commitment as string,
    myTickets,
    myRemaining: o.superAdmin
      ? 0
      : Math.max(0, (o.cap ?? LOTTERY_MAX_TICKETS_PER_MEMBER) - myTickets.length),
    ...(r.matchRule !== undefined ? { matchRule: r.matchRule as MatchRule } : {}),
    ...(r.twoDigitPrize !== undefined ? { twoDigitPrize: r.twoDigitPrize as number } : {}),
  };
}

export function toResult(r: Row, winners: string[] | null): ResultDto {
  return {
    id: r.id as string,
    drawNo: r.drawNo as number,
    drawAt: r.drawAt as string,
    settledAt: r.settledAt as string,
    number: r.number as string,
    salt: r.salt as string,
    commitment: r.commitment as string,
    jackpot: r.jackpot as number,
    winningTicketCount: r.winningTicketCount as number,
    prizePerTicket: r.prizePerTicket as number,
    remainder: r.remainder as number,
    winners,
    ...(r.matchRule !== undefined ? { matchRule: r.matchRule as MatchRule } : {}),
    ...(r.twoDigitPrize !== undefined ? { twoDigitPrize: r.twoDigitPrize as number } : {}),
    twoDigitTicketCount: (r.twoDigitTicketCount as number | null | undefined) ?? 0,
  };
}

export function toMyResult(
  r: Row,
  tickets: { number: string; won: boolean; result?: TicketResult; digitsMatched?: number | null }[],
  prize: number,
  extra: { jackpotShare?: number; twoDigitCount?: number } = {},
): MyResultDto {
  return {
    drawId: r.id as string,
    drawNo: r.drawNo as number,
    drawAt: r.drawAt as string,
    number: r.number as string,
    myTickets: tickets.map((t) => ({
      number: t.number,
      won: t.won,
      ...(t.result !== undefined ? { result: t.result } : {}),
      ...(t.digitsMatched !== undefined ? { digitsMatched: t.digitsMatched } : {}),
    })),
    prize,
    ...(r.matchRule !== undefined ? { matchRule: r.matchRule as MatchRule } : {}),
    ...(extra.jackpotShare !== undefined ? { jackpotShare: extra.jackpotShare } : {}),
    ...(extra.twoDigitCount !== undefined ? { twoDigitCount: extra.twoDigitCount } : {}),
    ...(r.twoDigitPrize !== undefined ? { twoDigitPrize: r.twoDigitPrize as number } : {}),
  };
}
