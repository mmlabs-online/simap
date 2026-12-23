/** Made-up pet battle states, one per view, for tests and the dev demo. */
import type {
  BattleFighter,
  FighterBattle,
  MyBattleState,
  RoomBattleState,
  SpectatorBattle,
} from "@/lib/pet-battle/view";

export const FIXTURE_NOW = "2026-12-23T03:00:00.000Z";
export const FIXTURE_ROOM_ID = "00000000-0000-4000-8000-0000000000a1";
export const FIXTURE_MATCH_ID = "00000000-0000-4000-8000-0000000000b1";

const at = (seconds: number) => new Date(Date.parse(FIXTURE_NOW) + seconds * 1000).toISOString();

const lan: BattleFighter = {
  memberId: "m-lan",
  name: "Lan",
  pet: { key: "pet.cat_black", name: "Black cat" },
  hp: 3,
};
const minh: BattleFighter = {
  memberId: "m-minh",
  name: "Minh",
  pet: { key: "pet.shiba", name: "Shiba" },
  hp: 3,
};

export const myStateFixture: MyBattleState = {
  serverNow: FIXTURE_NOW,
  enabled: true,
  maxStake: 20,
  dailyLeft: 40,
  balance: 125,
  pet: minh.pet,
  battle: null,
};
export const noPetStateFixture: MyBattleState = { ...myStateFixture, pet: null };

const base = {
  id: FIXTURE_MATCH_ID,
  roomId: FIXTURE_ROOM_ID,
  past: [],
  result: null,
};
/** Lan's open challenge as anyone near sees it. */
export const spectatorOpenFixture: SpectatorBattle = {
  ...base,
  status: "open",
  you: "spectator",
  stake: 10,
  challenger: lan,
  opponent: null,
  expiresAt: at(105),
  round: null,
};
export const roomStateFixture: RoomBattleState = {
  serverNow: FIXTURE_NOW,
  arena: true,
  enabled: true,
  battle: null,
};

/** The own open challenge. */
export const waitingFixture: FighterBattle = {
  ...base,
  status: "open",
  you: "challenger",
  stake: 10,
  pot: 20,
  challenger: minh,
  opponent: null,
  expiresAt: at(105),
  round: null,
  yourMove: null,
  opponentReady: false,
  cookies: null,
};
export const runningFixture: FighterBattle = {
  ...waitingFixture,
  status: "running",
  opponent: lan,
  expiresAt: null,
  round: { no: 1, opensAt: at(5), deadlineAt: at(13) },
};
export const cancelledFixture: FighterBattle = {
  ...waitingFixture,
  status: "cancelled",
  expiresAt: null,
};
export const expiredFixture: FighterBattle = { ...cancelledFixture, status: "expired" };
export const finishedFixture: FighterBattle = {
  ...runningFixture,
  status: "finished",
  round: null,
  result: { outcome: "win", winner: "challenger", endedAt: at(60) },
  cookies: 10,
};
