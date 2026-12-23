import { describe, expect, it } from "vitest";
import {
  announceStep,
  arenaScene,
  hiddenPetsOf,
  MAP_RESULT_MS,
  sceneEvent,
  STALE_MS,
  stillTrue,
  type ArenaScene,
  type MatchScene,
} from "./arena-scene";
import type { Round } from "./match";
import type { PetMove, Side } from "./rules";
import {
  battleViewFor,
  type BattleRecord,
  type BattleView,
  type FighterBattle,
  type PastRound,
  type SpectatorBattle,
} from "./view";

const T = Date.parse("2026-12-23T03:00:00.000Z");
const at = (ms: number) => new Date(T + ms).toISOString();

const challenger = {
  memberId: "m-lan",
  name: "Lan",
  pet: { key: "pet.cat_black", name: "Black cat" },
  hp: 3,
};
const opponent = {
  memberId: "m-minh",
  name: "Minh",
  pet: { key: "pet.shiba", name: "Shiba" },
  hp: 2,
};
const open: SpectatorBattle = {
  id: "b1",
  roomId: "r1",
  status: "open",
  you: "spectator",
  stake: 10,
  challenger,
  opponent: null,
  expiresAt: at(100_000),
  round: null,
  past: [],
  result: null,
};
const past = (no: number, resolved: number): PastRound => ({
  no,
  moves: { challenger: "attack", opponent: "special" },
  damage: { challenger: 0, opponent: 1 },
  resolvedAt: at(resolved),
});
const running = (no: number, opens: number, rounds: PastRound[] = []): SpectatorBattle => ({
  ...open,
  status: "running",
  stake: null,
  opponent,
  expiresAt: null,
  round: { no, opensAt: at(opens), deadlineAt: at(opens + 8000) },
  past: rounds,
});
const finished = (
  outcome: "win" | "forfeit" | "draw" | "void",
  winner: Side | null,
  ended: number,
  rounds: PastRound[],
): SpectatorBattle => ({
  ...running(1, 0, rounds),
  status: "finished",
  round: null,
  result: { outcome, winner, endedAt: at(ended) },
});
const scene = (b: BattleView | null, ms: number) => arenaScene(b, T + ms);
const match = (b: BattleView, ms: number) => scene(b, ms) as MatchScene;
/** A fighter's read, with numbers that appear nowhere else. */
const mine = (b: SpectatorBattle, you: Side): FighterBattle => ({
  ...b,
  you,
  stake: 737,
  pot: 1474,
  yourMove: b.status === "running" ? "special" : null,
  opponentReady: b.status === "running",
  cookies: b.status === "finished" ? 737 : null,
});

describe("arenaScene: open", () => {
  it("carries the challenger's name, pet and stake until it expires", () => {
    expect(scene(open, 0)).toMatchObject({
      kind: "open",
      battleId: "b1",
      roomId: "r1",
      stake: 10,
      challenger: { name: "Lan", pet: { name: "Black cat" } },
      until: T + 100_000,
    });
  });

  it("is null from expiresAt, when cancelled or expired, and without a battle", () => {
    expect(scene(open, 99_999)).not.toBeNull();
    expect(scene(open, 100_000)).toBeNull();
    expect(scene({ ...open, status: "cancelled" }, 0)).toBeNull();
    expect(scene({ ...open, status: "expired" }, 0)).toBeNull();
    expect(scene(null, 0)).toBeNull();
  });
});

describe("arenaScene: phases", () => {
  const second = running(2, 2000, [past(1, 0)]);

  it("ready before round 1 opens, then choose until the deadline, then still choosing while resolving", () => {
    const first = running(1, 3000);
    expect(match(first, 2999)).toMatchObject({ phase: "ready", round: 1, until: T + 3000 });
    expect(match(first, 3000)).toMatchObject({ phase: "choose", round: 1, until: T + 11_000 });
    expect(match(first, 11_000)).toMatchObject({
      phase: "choose",
      round: 1,
      until: T + 11_000 + STALE_MS,
    });
  });

  it("reveals the resolved round until the next one opens, and keeps it as the last one", () => {
    expect(match(second, 1999)).toMatchObject({ phase: "reveal", round: 1, until: T + 2000 });
    const choose = match(second, 2000);
    expect(choose).toMatchObject({ phase: "choose", round: 2, until: T + 10_000 });
    expect(choose.last?.no).toBe(1);
  });

  it("the deciding round is revealed before the result, without it", () => {
    const end = finished("win", "challenger", 0, [past(1, 0)]);
    expect(match(end, 1999)).toMatchObject({ phase: "reveal", result: null, until: T + 2000 });
    expect(match(end, 2000)).toMatchObject({
      phase: "result",
      result: { outcome: "win", winner: "challenger" },
      until: T + MAP_RESULT_MS,
    });
  });

  it("a give-up goes straight to the result", () => {
    const end = finished("forfeit", "opponent", 5000, [past(1, 0)]);
    expect(match(end, 5000).phase).toBe("result");
  });
});

describe("arenaScene: end", () => {
  it("is null from endedAt + MAP_RESULT_MS", () => {
    const end = finished("draw", null, 0, [past(1, 0)]);
    expect(scene(end, MAP_RESULT_MS - 1)).not.toBeNull();
    expect(scene(end, MAP_RESULT_MS)).toBeNull();
  });

  it("is null from deadlineAt + STALE_MS without a newer answer", () => {
    const first = running(1, 0);
    expect(scene(first, 8000 + STALE_MS - 1)).not.toBeNull();
    expect(scene(first, 8000 + STALE_MS)).toBeNull();
  });
});

describe("arenaScene: no stake with FighterBattle input", () => {
  const rounds = [past(1, 0)];
  const cases: SpectatorBattle[] = [
    running(1, 3000),
    running(2, 2000, rounds),
    finished("win", "challenger", 0, rounds),
    finished("forfeit", "opponent", 0, rounds),
    finished("draw", null, 0, rounds),
    finished("void", null, 0, rounds),
  ];
  it("running and finished, both sides, every outcome: no stake, pot or cookies", () => {
    for (const you of ["challenger", "opponent"] as const) {
      for (const b of cases) {
        for (const ms of [0, 2500, 9000]) {
          const s = scene(mine(b, you), ms);
          expect(s).not.toBeNull();
          const text = JSON.stringify(s);
          expect(text).not.toMatch(/737|1474|"stake"|"pot"|"cookies"/);
          expect(s!.viewerFights).toBe(true);
        }
      }
    }
  });
});

describe("arenaScene: move secrecy", () => {
  it("the own pending move and the opponent's readiness change nothing", () => {
    const base = mine(running(1, 0), "challenger");
    const without = scene({ ...base, yourMove: null, opponentReady: false }, 1000);
    expect(scene(base, 1000)).toEqual(without);
  });
});

describe("hiddenPetsOf", () => {
  const here = { arena: true, roomId: "r1", failed: false };
  const both = ["m-lan", "m-minh"];

  it("both members in every match phase", () => {
    const phases = [
      scene(running(1, 3000), 0),
      scene(running(1, 0), 1000),
      scene(running(2, 2000, [past(1, 0)]), 1000),
      scene(finished("win", "challenger", 0, [past(1, 0)]), 3000),
    ];
    for (const s of phases) expect([...hiddenPetsOf(s, here)]).toEqual(both);
  });

  it("empty for open, no scene, no arena, another room and a failed overlay", () => {
    const s = scene(running(1, 0), 1000);
    expect(hiddenPetsOf(scene(open, 0), here).size).toBe(0);
    expect(hiddenPetsOf(null, here).size).toBe(0);
    expect(hiddenPetsOf(s, { ...here, arena: false }).size).toBe(0);
    expect(hiddenPetsOf(s, { ...here, roomId: "r2" }).size).toBe(0);
    expect(hiddenPetsOf(s, { ...here, failed: true }).size).toBe(0);
  });
});

describe("sceneEvent and the announcer", () => {
  const opened = scene(open, 0)!;
  const first = scene(running(1, 0), 1000)!;
  const next = scene(running(2, 2000, [past(1, 0)]), 3000)!;
  const result = scene(finished("win", "challenger", 0, [past(1, 0)]), 3000)!;

  it("opened, started and result once each; no event per round", () => {
    expect(sceneEvent(null, opened)).toBe("opened");
    expect(sceneEvent(opened, opened)).toBeNull();
    expect(sceneEvent(opened, first)).toBe("started");
    expect(sceneEvent(first, next)).toBeNull();
    expect(sceneEvent(next, result)).toBe("result");
    expect(sceneEvent(result, result)).toBeNull();
    expect(sceneEvent(result, null)).toBeNull();
  });

  it("a viewer who missed the match hears the result", () => {
    expect(sceneEvent(opened, result)).toBe("result");
  });

  it("is null for a fighter", () => {
    const own = scene(mine(running(1, 0), "opponent"), 1000);
    expect(sceneEvent(null, own)).toBeNull();
  });

  const run = (scenes: (ArenaScene | null)[]) => {
    let memory: Parameters<typeof announceStep>[0] = null;
    return scenes.map((s) => {
      const step = announceStep(memory, s);
      memory = step.memory;
      return step.said?.event ?? null;
    });
  };

  it("says nothing about the first read, and each event once when the match leaves and comes back", () => {
    expect(run([first, next, result])).toEqual([null, null, "result"]);
    expect(run([null, opened, first, null, first])).toEqual([
      null,
      "opened",
      "started",
      null,
      null,
    ]);
    expect(run([first, null, first])).toEqual([null, null, null]);
  });

  it("an announcement stops being true when the scene moves on", () => {
    const said = { battleId: "b1", event: "opened" as const };
    expect(stillTrue(said, opened)).toBe(true);
    expect(stillTrue(said, first)).toBe(false);
    expect(stillTrue({ battleId: "b1", event: "started" }, next)).toBe(true);
    expect(stillTrue({ battleId: "b1", event: "started" }, result)).toBe(false);
  });
});

describe("arenaScene: HP before the last round", () => {
  type Pick = PetMove | null;
  /** A resolved round with what the server stored: the moves, and a damage that is only read for `past`. */
  const stored = (challenger: Pick, opponent: Pick, damage = { challenger: 0, opponent: 0 }) => ({
    moves: { challenger, opponent },
    damage,
  });
  const read = (rounds: ReturnType<typeof stored>[]) => {
    const fighter = (memberId: string, name: string) => ({
      memberId,
      name,
      pet: { key: "pet.shiba", name: "Shiba" },
    });
    const record: BattleRecord = {
      id: "b1",
      roomId: "r1",
      status: "running",
      stake: 10,
      challenger: fighter("m-lan", "Lan"),
      opponent: fighter("m-minh", "Minh"),
      openedAt: T - 60_000,
      endedAt: null,
      outcome: null,
      winnerId: null,
    };
    const resolved = rounds.map((r, i): Round => ({
      ...r,
      no: i + 1,
      deadlineAt: T - 2000,
      resolvedAt: T - 1000,
    }));
    return battleViewFor("m-ha", record, resolved);
  };
  const hearts = (view: BattleView) => {
    const { challenger: a, opponent: b } = match(view, 0).fighters;
    return { hp: [a.hp, b.hp], before: [a.hpBefore, b.hpBefore] };
  };

  const hit = stored("attack", "special");
  it.each([
    ["a hit", [hit]],
    ["a tie", [hit, stored("guard", "guard")]],
    ["a miss", [hit, stored(null, "guard")]],
    ["the third hit", [hit, hit, hit]],
  ])("hpBefore is the HP before the last round: %s", (_, rounds) => {
    const without = hearts(read(rounds.slice(0, -1))).hp;
    expect(hearts(read(rounds)).before).toEqual(without);
  });

  it("hpBefore is the HP without a past round", () => {
    expect(hearts(read([]))).toEqual({ hp: [3, 3], before: [3, 3] });
  });

  it("a round stored with damage 2 counts as 1", () => {
    const view = read([stored("attack", "special", { challenger: 0, opponent: 2 })]);
    expect(view.past[0]!.damage.opponent).toBe(2);
    expect(match(view, 0).last!.damage.opponent).toBe(1);
    const { hp, before } = hearts(view);
    expect(before[1]! - hp[1]!).toBe(1);
  });
});
