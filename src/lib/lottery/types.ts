/** SiLoteri constants and DTOs (GAM-01..GAM-07). Fixed limits are code constants (D210 (f), (g), (i)). */

/** Every jackpot value is capped here (GAM-02 *Ceiling*). */
export const JACKPOT_CEILING = 99_999_999;
/** Sales close this long before the draw time (OQ-261). */
export const LOTTERY_SALES_CLOSE_MS = 60_000;
/** Tickets one member may hold per draw (OQ-257); enforced by the buy engine. */
export const LOTTERY_MAX_TICKETS_PER_MEMBER = 500;
/** Tickets one member may hold per `any_order` draw (D219, GAM-03). */
export const LOTTERY_MAX_TICKETS_ANY_ORDER = 80;

/** How a ticket matches the drawn number (`lottery_draws.match_rule`, D219). */
export type MatchRule = "exact" | "any_order";

export function ticketCapFor(rule: MatchRule): number {
  return rule === "any_order" ? LOTTERY_MAX_TICKETS_ANY_ORDER : LOTTERY_MAX_TICKETS_PER_MEMBER;
}
export const LOTTERY_INTERVALS = [1, 2, 3, 4, 6, 8, 12, 24] as const;
/** The `sprite_key` of the placed kiosk (LAY-07). */
export const LOTTERY_KIOSK_KEY = "kiosk.lottery";
/** Settled draws shown in the panel and in My Portal (OQ-278). */
export const LOTTERY_RESULTS_LIMIT = 10;

/** A draw that is not settled yet. It never carries the drawn number or the salt (GAM-07). */
export type UnsettledDrawDto = {
  id: string;
  drawNo: number;
  openedAt: string;
  salesCloseAt: string;
  drawAt: string;
  ticketPrice: number;
  jackpot: number;
  /** An earlier draw is unsettled: carry and seed are set when it settles. */
  jackpotPending: boolean;
  /** SHA-256 commitment, 64 lowercase hex chars. */
  commitment: string;
  /** The caller's numbers as three digits, ascending. */
  myTickets: string[];
  myRemaining: number;
};

export type ResultDto = {
  id: string;
  drawNo: number;
  drawAt: string;
  settledAt: string;
  number: string;
  salt: string;
  commitment: string;
  jackpot: number;
  winningTicketCount: number;
  prizePerTicket: number;
  remainder: number;
  /** Display names of the winners; null while "show winner names" is off. */
  winners: string[] | null;
};

export type MyResultDto = {
  drawId: string;
  drawNo: number;
  drawAt: string;
  number: string;
  myTickets: { number: string; won: boolean }[];
  prize: number;
};

export type LotteryKioskDto = {
  roomId: string;
  roomCode: string;
  roomName: string;
  tileX: number;
  tileY: number;
  /** The kiosk footprint in tiles (D214: 2 x 1). */
  w: number;
  h: number;
};

export type LotteryStateDto = {
  serverNow: string;
  orgId: string;
  enabled: boolean;
  pointsOn: boolean;
  settings: { intervalHours: number; ticketPrice: number; showWinnerNames: boolean };
  maxTicketsPerMember: number;
  kiosk: LotteryKioskDto | null;
  kioskClosed: boolean;
  selling: UnsettledDrawDto | null;
  closing: UnsettledDrawDto | null;
  results: ResultDto[];
  myResults: MyResultDto[];
  settling: boolean;
};

/** GAM-03: one buy request. `numbers` are three-digit strings; `expectedPrice` is per ticket. */
export type BuyTicketsInput = {
  requestId: string;
  drawId: string;
  numbers: string[];
  expectedPrice: number | null;
};

export type BuyTicketsResponse = {
  drawId: string;
  drawNo: number;
  tickets: { id: string; number: string; pricePaid: number }[];
  charged: number;
  balance: number;
};

/** The draw now open for sales, sent with `draw_closed`. Never carries the number, salt or commitment (GAM-07). */
export type NextDrawDto = {
  id: string;
  drawNo: number;
  salesCloseAt: string;
  drawAt: string;
  ticketPrice: number;
};
