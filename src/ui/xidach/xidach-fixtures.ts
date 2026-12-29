/** Made-up xì dách states, made with the real viewer filter, for tests and the dev demo. */
import type { Card } from "@/lib/xidach/rules";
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
