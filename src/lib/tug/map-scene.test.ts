import { describe, expect, it } from "vitest";
import { playMachine, tugMapScene, tugViewer } from "./map-scene";
import { TUG_WIN_SHOW_MS, type TugRoomState } from "./play";

const T = Date.parse("2027-01-04T03:00:00.000Z");
const iso = (ms: number) => new Date(T + ms).toISOString();
const player = (until: number) => ({
  memberId: "m1",
  name: "Lan",
  opponent: "buffalo" as const,
  until: iso(until),
});
const win = (at: number, memberId = "m2", x = 1) => ({
  x,
  y: 2,
  memberId,
  name: memberId,
  opponent: "cat" as const,
  at: iso(at),
});
const state = (over: Partial<TugRoomState> = {}): TugRoomState => ({
  serverNow: iso(0),
  enabled: true,
  pointsOn: true,
  eventRunning: false,
  machines: [
    { x: 1, y: 2, player: player(60_000) },
    { x: 3, y: 2, player: null },
  ],
  wins: [],
  ...over,
});

describe("tugMapScene busy", () => {
  it("shows a player until the end time and not from it, without a new read", () => {
    expect(tugMapScene(state(), T + 59_999).busy).toEqual([
      { x: 1, y: 2, memberId: "m1", name: "Lan", opponent: "buffalo" },
    ]);
    expect(tugMapScene(state(), T + 60_000).busy).toEqual([]);
  });

  it("keeps a running play with points off or during the event ranking", () => {
    const s = state({ pointsOn: false, eventRunning: true });
    expect(tugMapScene(s, T).busy).toHaveLength(1);
  });
});

describe("tugMapScene wins", () => {
  it("shows a win until 5 s after it ended", () => {
    const s = state({ wins: [win(0)] });
    expect(tugMapScene(s, T + TUG_WIN_SHOW_MS - 1).wins).toHaveLength(1);
    expect(tugMapScene(s, T + TUG_WIN_SHOW_MS).wins).toEqual([]);
  });

  it("shows a win the clock estimate puts slightly in the future", () => {
    expect(tugMapScene(state({ wins: [win(40)] }), T).wins).toHaveLength(1);
  });

  it("keeps the newest one per machine, and a new player beside it", () => {
    const s = state({ wins: [win(-2000, "old"), win(-1000, "new"), win(-3000, "other", 3)] });
    const scene = tugMapScene(s, T);
    expect(scene.wins.map((w) => w.memberId)).toEqual(["new", "other"]);
    expect(scene.busy).toHaveLength(1);
  });

  it("shows nothing for a machine freed without a win (a loss)", () => {
    const scene = tugMapScene(state({ machines: [{ x: 1, y: 2, player: null }] }), T);
    expect(scene).toMatchObject({ busy: [], wins: [], nextAt: null });
  });
});

describe("tugMapScene", () => {
  it("is empty with the game off, also with players and wins in the answer", () => {
    const scene = tugMapScene(state({ enabled: false, wins: [win(0)] }), T);
    expect(scene).toMatchObject({ busy: [], wins: [], nextAt: null });
  });

  it("gives the earliest of all end times as the next one", () => {
    expect(tugMapScene(state({ wins: [win(-1000)] }), T).nextAt).toBe(T + 4000);
    expect(tugMapScene(state(), T).nextAt).toBe(T + 60_000);
  });

  it("has an equal key while nothing shown changes", () => {
    expect(tugMapScene(state(), T).key).toBe(tugMapScene(state(), T + 1000).key);
    expect(tugMapScene(state(), T).key).not.toBe(tugMapScene(state(), T + 60_000).key);
  });
});

describe("tugViewer", () => {
  const base = {
    steer: true,
    superAdmin: false,
    memberId: "me",
    roomId: "r",
    tile: { roomId: "r", x: 2, y: 3 },
  };

  it("is null unless checked in here, a member with a known id and a tile of this room", () => {
    expect(tugViewer(base)).toEqual({ memberId: "me", tile: { x: 2, y: 3 } });
    for (const over of [
      { steer: false },
      { superAdmin: true },
      { memberId: null },
      { tile: null },
      { tile: { roomId: "other", x: 2, y: 3 } },
    ])
      expect(tugViewer({ ...base, ...over })).toBeNull();
  });

  it("rounds a tile in the middle of a walk", () => {
    const out = tugViewer({ ...base, tile: { roomId: "r", x: 2.6, y: 3.4 } });
    expect(out!.tile).toEqual({ x: 3, y: 3 });
  });
});

describe("playMachine", () => {
  const box = (x: number, y = 2) => ({ x, y, w: 2, h: 1 });
  const row = [box(1), box(3), box(5)];
  const pick = (
    tile: { x: number; y: number },
    o: {
      machines?: typeof row;
      taken?: Record<string, string>;
      over?: Partial<TugRoomState>;
      listed?: typeof row;
    } = {},
  ) => {
    const machines = o.machines ?? row;
    const read = state({
      machines: (o.listed ?? machines).map(({ x, y }) => {
        const memberId = o.taken?.[`${x},${y}`];
        return { x, y, player: memberId ? { ...player(60_000), memberId } : null };
      }),
      ...o.over,
    });
    return playMachine({
      state: read,
      scene: tugMapScene(read, T),
      machines,
      viewer: { memberId: "me", tile },
    });
  };

  it("takes a single machine within 2 tiles and not at 3", () => {
    const one = [box(1)];
    expect(pick({ x: 4, y: 2 }, { machines: one })).toEqual({ x: 1, y: 2 });
    expect(pick({ x: 2, y: 4 }, { machines: one })).toEqual({ x: 1, y: 2 });
    expect(pick({ x: 5, y: 2 }, { machines: one })).toBeNull();
    expect(pick({ x: 2, y: 5 }, { machines: one })).toBeNull();
  });

  it("takes the nearest of three side by side", () => {
    expect(pick({ x: 1, y: 3 })).toEqual({ x: 1, y: 2 });
    expect(pick({ x: 4, y: 3 })).toEqual({ x: 3, y: 2 });
    expect(pick({ x: 6, y: 3 })).toEqual({ x: 5, y: 2 });
  });

  it("breaks a tie by the closer centre, then the upper, then the left one", () => {
    // One tile from both footprints: the centre of the first is nearer.
    expect(pick({ x: 3, y: 3 }, { machines: [box(5), box(2)] })).toEqual({ x: 2, y: 2 });
    expect(pick({ x: 1, y: 3 }, { machines: [box(1, 4), box(1, 2)] })).toEqual({ x: 1, y: 2 });
    // Two tiles from both: the centre wins over the left one.
    expect(pick({ x: 4, y: 4 }, { machines: [box(2), box(4)] })).toEqual({ x: 4, y: 2 });
    // Both one tile away with their centres as far: the left one.
    expect(
      pick(
        { x: 4, y: 2 },
        {
          machines: [
            { x: 5, y: 2, w: 1, h: 1 },
            { x: 3, y: 2, w: 1, h: 1 },
          ],
        },
      ),
    ).toEqual({ x: 3, y: 2 });
  });

  it("skips a busy machine for the next one in reach, or offers none", () => {
    expect(pick({ x: 1, y: 3 }, { taken: { "1,2": "a" } })).toEqual({ x: 3, y: 2 });
    expect(pick({ x: 2, y: 3 }, { taken: { "1,2": "a", "3,2": "b" } })).toBeNull();
    expect(pick({ x: 3, y: 3 }, { taken: { "1,2": "a", "3,2": "b", "5,2": "c" } })).toBeNull();
  });

  it("offers none while the own match runs, on any machine", () => {
    expect(pick({ x: 1, y: 3 }, { taken: { "5,2": "me" } })).toBeNull();
  });

  it("offers none with the game or points off, and one during the event ranking", () => {
    expect(pick({ x: 1, y: 3 }, { over: { enabled: false } })).toBeNull();
    expect(pick({ x: 1, y: 3 }, { over: { pointsOn: false } })).toBeNull();
    expect(pick({ x: 1, y: 3 }, { over: { eventRunning: true } })).toEqual({ x: 1, y: 2 });
  });

  it("needs a machine in both the layout and the read", () => {
    expect(pick({ x: 1, y: 3 }, { listed: [box(3)] })).toEqual({ x: 3, y: 2 });
    expect(pick({ x: 1, y: 3 }, { machines: [], listed: row })).toBeNull();
  });
});
