import {
  LOTTERY_MAX_TICKETS_PER_MEMBER,
  type MyResultDto,
  type ResultDto,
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
  };
}

export function toMyResult(
  r: Row,
  tickets: { number: string; won: boolean }[],
  prize: number,
): MyResultDto {
  return {
    drawId: r.id as string,
    drawNo: r.drawNo as number,
    drawAt: r.drawAt as string,
    number: r.number as string,
    myTickets: tickets.map((t) => ({ number: t.number, won: t.won })),
    prize,
  };
}
