/** Made-up xì dách states, made with the real viewer filter, for tests and the dev demo. */
import { settle, type Card } from "@/lib/xidach/rules";
import {
  roundViewFor,
  type MyXidachState,
  type RoomXidachState,
  type RoundRecord,
  type RoundView,
} from "@/lib/xidach/view";

export const FIXTURE_NOW = "2026-12-29T03:00:00.000Z";
export const FIXTURE_ROOM_ID = "00000000-0000-4000-8000-0000000000a1";
export const FIXTURE_ROUND_ID = "00000000-0000-4000-8000-0000000000c1";
/** The banker. */
export const LAN = { memberId: "m-lan", name: "Lan" };
export const BINH = { memberId: "m-binh", name: "Bình" };
export const THAO = { memberId: "m-thao", name: "Đặng Thị Phương Thảo" };
/** The member who is looking, in the bet states. */
export const MINH = { memberId: "m-minh", name: "Minh" };

const at = (seconds: number) => Date.parse(FIXTURE_NOW) + seconds * 1000;

/** Lan's betting round with these players and bets, 45 s before the deal. */
export function recordFixture(
  players: { memberId: string; name: string; bet: number; cards?: Card[] }[] = [],
  o: Partial<RoundRecord> = {},
): RoundRecord {
  return {
    id: FIXTURE_ROUND_ID,
    roomId: FIXTURE_ROOM_ID,
    status: "betting",
    minBet: 5,
    maxBet: 20,
    bank: 120,
    betTotal: players.reduce((n, p) => n + p.bet, 0),
    deadlineAt: at(45),
    endedAt: null,
    banker: { ...LAN, cardCount: 0, cards: null },
    hands: players.map((p, i) => ({
      memberId: p.memberId,
      name: p.name,
      cardCount: p.cards?.length ?? 0,
      cards: p.cards ?? null,
      seat: i + 1,
      bet: p.bet,
      ended: null,
      result: null,
      amount: null,
    })),
    ...o,
  };
}

export const viewFixture = (
  viewerId: string,
  record: RoundRecord = recordFixture(),
  canBet = false,
): RoundView => roundViewFor(viewerId, record, at(0), canBet);

export const myStateFixture: MyXidachState = {
  serverNow: FIXTURE_NOW,
  enabled: true,
  balance: 300,
  round: null,
};

export const roomStateFixture: RoomXidachState = {
  serverNow: FIXTURE_NOW,
  hasTable: true,
  enabled: true,
  round: null,
};

export const TWO_BETS = [
  { ...BINH, bet: 10 },
  { ...THAO, bet: 20 },
];

/** The players of a dealt round: the viewer (Minh) first, then up to five more. */
export const PLAYED: { memberId: string; name: string; bet: number; cards: Card[] }[] = [
  { ...MINH, bet: 10, cards: ["AS", "7H"] },
  { ...BINH, bet: 10, cards: ["2H", "3D", "2C", "4S", "5H"] },
  { ...THAO, bet: 20, cards: ["AH", "QS"] },
  { memberId: "m-an", name: "An", bet: 5, cards: ["10H", "8S"] },
  { memberId: "m-khoi", name: "Khôi", bet: 15, cards: ["9D", "9C", "6S"] },
  { memberId: "m-yen", name: "Nguyễn Hoàng Yến", bet: 5, cards: ["JH", "6D"] },
];
export const BANKER_CARDS: Card[] = ["10C", "8D"];

/** Lan's round after the deal, with 1 or 6 players; finished rounds are settled by the real rules. */
export function dealtFixture(
  o: {
    status?: "players" | "banker" | "finished";
    players?: number;
    mine?: Card[];
    banker?: Card[];
    /** The viewer has stood. */
    ended?: boolean;
    /** Seconds from now to the end of the phase. */
    left?: number;
    bank?: number;
  } = {},
): RoundRecord {
  const status = o.status ?? "players";
  const finished = status === "finished";
  const banker = o.banker ?? BANKER_CARDS;
  const seated = PLAYED.slice(0, o.players ?? 1).map((p, i) =>
    i === 0 && o.mine ? { ...p, cards: o.mine } : p,
  );
  const base = recordFixture(seated, {
    status,
    bank: o.bank ?? 200,
    deadlineAt: finished ? null : at(o.left ?? 32),
    endedAt: finished ? at(0) : null,
    banker: { ...LAN, cardCount: banker.length, cards: banker },
  });
  return {
    ...base,
    hands: base.hands.map((h, i) => {
      const s = finished ? settle(h.cards!, banker, h.bet) : null;
      return {
        ...h,
        ended: finished || status === "banker" || (i === 0 && o.ended === true),
        result: s?.result ?? null,
        amount: s?.delta ?? null,
      };
    }),
  };
}
