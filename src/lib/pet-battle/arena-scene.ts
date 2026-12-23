/**
 * What the room map shows of a match (GAM-11 *On the arena*, *Spectators*): the only place a `BattleView` becomes map
 * content. It is built field by field, never by spreading the match, so the stake, the pot, the cookies, the own
 * pending move and the opponent's readiness cannot travel with it. Only an open challenge has a stake. Pure code.
 */
import { SHOW_MS } from "./match";
import { phaseAt } from "./phase";
import { MAX_HP, roundDamage, type BySide, type Outcome, type Side } from "./rules";
import {
  RESULT_LINGER_MS,
  type BattleFighter,
  type BattlePet,
  type BattleView,
  type PastRound,
} from "./view";

/** A finished match stays on the arena this long. */
export const MAP_RESULT_MS = RESULT_LINGER_MS;
/** A running match with no newer answer this long after its deadline leaves the arena (an offline page). */
export const STALE_MS = 60_000;

export type SceneFighter = { memberId: string; name: string; pet: BattlePet };
/** `hpBefore` is the HP before the last resolved round: what is shown until its hit lands. */
export type SceneContestant = SceneFighter & { hp: number; hpBefore: number };
export type MatchPhase = "ready" | "choose" | "reveal" | "result";

type SceneBase = {
  /** Changes exactly when something the map shows changes. */
  key: string;
  battleId: string;
  roomId: string;
  /** The server instant (ms) of the next change without a read. */
  until: number | null;
  viewerFights: boolean;
};
export type OpenScene = SceneBase & { kind: "open"; challenger: SceneFighter; stake: number };
export type MatchScene = SceneBase & {
  kind: "match";
  /** "choose" includes the wait for the outcome after the deadline. */
  phase: MatchPhase;
  round: number | null;
  fighters: BySide<SceneContestant>;
  /** The last resolved round. */
  last: PastRound | null;
  result: { outcome: Outcome; winner: Side | null } | null;
};
export type ArenaScene = OpenScene | MatchScene;

type Body<T> = T extends unknown ? Omit<T, "key"> : never;
const keyed = (scene: Body<ArenaScene>): ArenaScene => ({ key: JSON.stringify(scene), ...scene });

const fighterOf = (f: BattleFighter): SceneFighter => ({
  memberId: f.memberId,
  name: f.name,
  pet: { key: f.pet.key, name: f.pet.name },
});
const contestantOf = (f: BattleFighter, lost: number): SceneContestant => ({
  ...fighterOf(f),
  hp: f.hp,
  hpBefore: Math.min(MAX_HP, f.hp + lost),
});
/** The damage comes from the moves, as the server's HP does: a round stored before D247 may say 2. */
const roundOf = (r: PastRound): PastRound => {
  const moves = { challenger: r.moves.challenger, opponent: r.moves.opponent };
  return { no: r.no, moves, damage: roundDamage(moves), resolvedAt: r.resolvedAt };
};

/** The scene of a match at server time `serverMs`, or null when the arena shows nothing. */
export function arenaScene(battle: BattleView | null, serverMs: number): ArenaScene | null {
  if (!battle) return null;
  const base = {
    battleId: battle.id,
    roomId: battle.roomId,
    viewerFights: battle.you !== "spectator",
  };
  const phase = phaseAt(battle, serverMs);
  if (phase.kind === "ended") return null;
  if (phase.kind === "open") {
    const until = battle.expiresAt ? Date.parse(battle.expiresAt) : null;
    if (battle.stake === null || (until !== null && serverMs >= until)) return null;
    return keyed({
      ...base,
      kind: "open",
      until,
      challenger: fighterOf(battle.challenger),
      stake: battle.stake,
    });
  }
  if (!battle.opponent) return null;
  const stored = battle.past.at(-1);
  const last = stored ? roundOf(stored) : null;
  const match = {
    ...base,
    kind: "match" as const,
    fighters: {
      challenger: contestantOf(battle.challenger, last?.damage.challenger ?? 0),
      opponent: contestantOf(battle.opponent, last?.damage.opponent ?? 0),
    },
    last,
    result: null,
  };
  if (phase.kind === "result") {
    if (!battle.result) return null;
    const until = Date.parse(battle.result.endedAt) + MAP_RESULT_MS;
    if (serverMs >= until) return null;
    const { outcome, winner } = battle.result;
    return keyed({
      ...match,
      until,
      phase: "result",
      round: match.last?.no ?? null,
      result: { outcome, winner },
    });
  }
  if (phase.kind === "reveal" && phase.final) {
    const until = Date.parse(phase.round.resolvedAt) + SHOW_MS;
    return keyed({ ...match, until, phase: "reveal", round: phase.round.no });
  }
  const deadline = battle.round ? Date.parse(battle.round.deadlineAt) : null;
  const since = deadline ?? (last ? Date.parse(last.resolvedAt) : null);
  const stale = since === null ? null : since + STALE_MS;
  if (stale !== null && serverMs >= stale) return null;
  const opensAt = battle.round ? Date.parse(battle.round.opensAt) : null;
  if (phase.kind === "ready")
    return keyed({ ...match, until: opensAt, phase: "ready", round: phase.round.no });
  if (phase.kind === "reveal")
    return keyed({ ...match, until: opensAt, phase: "reveal", round: phase.round.no });
  return keyed({
    ...match,
    until: phase.kind === "choose" ? deadline : stale,
    phase: "choose",
    round: phase.round?.no ?? null,
  });
}

const NOBODY: ReadonlySet<string> = new Set();

/**
 * The members whose pet is on the arena and therefore not beside them: both fighters of a match shown on a placed arena
 * of the shown room. Empty again when the arena cannot be painted.
 */
export function hiddenPetsOf(
  scene: ArenaScene | null,
  o: { arena: boolean; roomId: string | undefined; failed: boolean },
): ReadonlySet<string> {
  if (scene?.kind !== "match" || !o.arena || o.failed || scene.roomId !== o.roomId) return NOBODY;
  return new Set([scene.fighters.challenger.memberId, scene.fighters.opponent.memberId]);
}

export type SceneEvent = "opened" | "started" | "result";

/** What a spectator is told when the scene changes; nothing for a new round. */
export function sceneEvent(prev: ArenaScene | null, next: ArenaScene | null): SceneEvent | null {
  if (!next || next.viewerFights) return null;
  const same = prev?.battleId === next.battleId ? prev : null;
  if (next.kind === "open") return same ? null : "opened";
  if (next.phase === "result")
    return same?.kind === "match" && same.phase === "result" ? null : "result";
  return same?.kind === "match" ? null : "started";
}

export type Announced = { battleId: string; event: SceneEvent };
export type AnnouncerMemory = {
  prev: ArenaScene | null;
  told: ReadonlySet<string>;
  /** The announcement in force: what the live region speaks while it is still true. */
  said: Announced | null;
};

/**
 * One step of the announcer. `memory` is null until the first read of the room has been seen, so nothing is said about
 * what was already there; each event of a match is said once, also when the match leaves and comes back.
 */
export function announceStep(
  memory: AnnouncerMemory | null,
  scene: ArenaScene | null,
): { memory: AnnouncerMemory; said: Announced | null } {
  const told = new Set(memory?.told);
  const event = memory ? sceneEvent(memory.prev, scene) : null;
  let said: Announced | null = null;
  if (scene && event && !told.has(`${scene.battleId}:${event}`)) {
    said = { battleId: scene.battleId, event };
  }
  if (scene && !memory) {
    // What was there on the first read counts as told.
    const seen = sceneEvent(null, scene);
    if (seen) told.add(`${scene.battleId}:${seen}`);
  }
  if (said) told.add(`${said.battleId}:${said.event}`);
  // A line that is no longer true is dropped, so the same match coming back does not speak it again.
  const kept = memory && stillTrue(memory.said, scene) ? memory.said : null;
  return { memory: { prev: scene, told, said: said ?? kept }, said };
}

/** Whether an announcement still describes the scene; an outdated one (it may name the stake) leaves the page. */
export function stillTrue(said: Announced | null, scene: ArenaScene | null): boolean {
  if (!said || !scene || scene.viewerFights || said.battleId !== scene.battleId) return false;
  if (said.event === "opened") return scene.kind === "open";
  if (scene.kind !== "match") return false;
  return (said.event === "result") === (scene.phase === "result");
}
