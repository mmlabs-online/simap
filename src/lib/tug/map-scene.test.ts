import { describe, expect, it } from "vitest";
import { tugMapScene } from "./map-scene";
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
