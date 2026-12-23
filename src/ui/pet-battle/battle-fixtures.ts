/** Made-up pet battle states, one per view, for tests and the dev demo. */
import type { Side } from "@/lib/pet-battle/rules";
import type {
  BattleFighter,
  FighterBattle,
  MyBattleState,
  PastRound,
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

/** A resolved round; `seconds` is its instant after `FIXTURE_NOW`. */
export function pastRound(
  no: number,
  moves: PastRound["moves"],
  damage: PastRound["damage"],
  seconds: number,
): PastRound {
  return { no, moves, damage, resolvedAt: at(seconds) };
}

/** A running match in round `no`, opening `opensIn` seconds after `FIXTURE_NOW`, with `past` resolved rounds. */
export function fighterBattle(
  o: Partial<FighterBattle> & { no?: number; opensIn?: number } = {},
): FighterBattle {
  const { no = 1, opensIn = 0, ...battle } = o;
  return {
    ...runningFixture,
    round: { no, opensAt: at(opensIn), deadlineAt: at(opensIn + 8) },
    ...battle,
  };
}

/** A match that ended `seconds` after `FIXTURE_NOW`, seen by the challenger. */
export function endedBattle(
  result: { outcome: NonNullable<FighterBattle["result"]>["outcome"]; winner: Side | null },
  o: Partial<FighterBattle> = {},
  seconds = 0,
): FighterBattle {
  return {
    ...finishedFixture,
    result: { ...result, endedAt: at(seconds) },
    cookies: result.winner === null ? 0 : result.winner === "challenger" ? 10 : -10,
    ...o,
  };
}

/** What a member watching sees: no stake, pot or cookies once the match has started (the map, GAM-11). */
export function spectatorBattle(o: Partial<SpectatorBattle> = {}): SpectatorBattle {
  return {
    ...base,
    status: "running",
    you: "spectator",
    stake: null,
    challenger: lan,
    opponent: minh,
    expiresAt: null,
    round: { no: 1, opensAt: at(0), deadlineAt: at(8) },
    ...o,
  };
}
