import type {
  LotteryStateDto,
  MyResultDto,
  ResultDto,
  UnsettledDrawDto,
} from "@/lib/lottery/types";

/** Test builders for SiLoteri DTOs. */
export const draw = (over: Partial<UnsettledDrawDto> = {}): UnsettledDrawDto => ({
  id: "d1",
  drawNo: 12,
  openedAt: "2026-12-15T05:00:00Z",
  salesCloseAt: "2026-12-15T08:59:00Z",
  drawAt: "2026-12-15T09:00:00Z",
  ticketPrice: 5,
  jackpot: 1200,
  jackpotPending: false,
  commitment: "a".repeat(64),
  myTickets: [],
  myRemaining: 500,
  ...over,
});

export const result = (over: Partial<ResultDto> = {}): ResultDto => ({
  id: "r1",
  drawNo: 11,
  drawAt: "2026-12-15T05:00:00Z",
  settledAt: "2026-12-15T05:00:01Z",
  number: "472",
  salt: "salt-11",
  commitment: "b".repeat(64),
  jackpot: 900,
  winningTicketCount: 2,
  prizePerTicket: 450,
  remainder: 0,
  winners: null,
  ...over,
});

export const lotteryState = (over: Partial<LotteryStateDto> = {}): LotteryStateDto => ({
  serverNow: "2026-12-15T08:00:00Z",
  orgId: "org-1",
  enabled: true,
  pointsOn: true,
  settings: {
    intervalHours: 4,
    intervalMinutes: 240,
    ticketPrice: 5,
    showWinnerNames: false,
    twoDigitPrize: 100,
  },
  maxTicketsPerMember: 500,
  kiosk: { roomId: "r1", roomCode: "R1", roomName: "Room", tileX: 5, tileY: 5, w: 2, h: 1 },
  kioskClosed: false,
  selling: draw(),
  closing: null,
  results: [],
  myResults: [],
  settling: false,
  ...over,
});

/** An `any_order` settled draw 158 where I hold a jackpot ticket, 2-digit tickets and a lost one (D219). */
export const myResult = (over: Partial<MyResultDto> = {}): MyResultDto => ({
  drawId: "r1",
  drawNo: 11,
  drawAt: "2026-12-15T05:00:00Z",
  number: "158",
  myTickets: [
    { number: "007", won: false, result: "lost", digitsMatched: 0 },
    { number: "159", won: false, result: "won_2", digitsMatched: 2 },
    { number: "158", won: true, result: "won", digitsMatched: 3 },
    { number: "015", won: false, result: "won_2", digitsMatched: 2 },
  ],
  prize: 934 + 300,
  matchRule: "any_order",
  jackpotShare: 934,
  twoDigitCount: 3,
  twoDigitPrize: 100,
  ...over,
});
