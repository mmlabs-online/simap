import { afterEach, describe, expect, it, vi } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout, SeatView } from "@/lib/sprites/layout";
import { planWalk } from "@/lib/sprites/walk";
import { walkGrid } from "@/lib/sprites/walk-path";
import { createOwnMove, type OwnSync } from "./ownMove";

const desk = (id: string, x: number, y: number) => ({
  id,
  code: id.toUpperCase(),
  sprite: "desk.single",
  x,
  y,
  rotation: 0 as const,
});
const layout: RoomLayout = {
  w: 9,
  h: 5,
  floors: [],
  seats: [desk("a", 4, 1), desk("b", 1, 3)],
  fixtures: [{ id: "d", sprite: "door", x: 0, y: 0, rotation: 0 }],
};
const grid = walkGrid(layout, registrySpecs);
const who = { seed: "m1", look: null };
const view = (seed: string | null): SeatView => ({
  state: seed ? "occupied" : "empty",
  avatarSeed: seed,
  name: seed,
  look: null,
});

function setup(over: Partial<OwnSync> = {}) {
  let t = 1000;
  const away: boolean[] = [];
  const store = createOwnMove({ now: () => t, onAway: (a) => away.push(a) });
  const input = (o: Partial<OwnSync> = {}): OwnSync => ({
    roomId: "r1",
    ownSeatId: "a",
    views: { a: view("m1"), b: view(null) },
    presence: { a: "present" },
    grid,
    reduced: false,
    transition: true,
    codes: { a: "A", b: "B" },
    ...over,
    ...o,
  });
  store.sync(input());
  return {
    store,
    away,
    input,
    at: (ms: number) => {
      t = ms;
    },
    now: () => t,
    motion: () => store.get().motion,
  };
}
const end = (m: { walk: { t0: number; duration: number } | null }) => m.walk!.t0 + m.walk!.duration;

afterEach(() => vi.unstubAllGlobals());

describe("createOwnMove", () => {
  it("sync puts the own character at its seat and remembers the avatar seed", () => {
    const s = setup();
    expect(s.motion()).toMatchObject({ seatId: "a", rest: { kind: "seat" }, walk: null });
    expect(s.store.get().ownSeed).toBe("m1");
  });

  it("away flips true on leave and false back at the seat; onAway only on change", () => {
    const s = setup();
    expect(s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } })).toEqual({ ok: true });
    expect(s.store.intent({ kind: "goto", tile: { x: 7, y: 2 } })).toEqual({ ok: true });
    expect(s.away).toEqual([true]);
    s.store.intent({ kind: "seat" });
    expect(s.away).toEqual([true, false]);
  });

  it("announces once after a move ends, not per chained step", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 3, y: 0 } });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBe("You are in the room");
    s.store.intent({ kind: "seat" });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBe("You are at seat A");
    // a held key: the chained step says nothing until the key is released and the walk ends
    s.store.intent({ kind: "goto", tile: { x: 2, y: 0 } });
    s.at(end(s.motion()!));
    s.store.settle();
    s.store.intent({ kind: "step", dir: "e" });
    expect(s.store.get().said).toBeNull();
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBeNull();
    s.store.release();
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.store.get().said).toBe("You are in the room");
  });

  it("never loses the own character through settle, skip or a finished walk", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.settle();
    expect(s.motion()!.walk).not.toBeNull();
    s.store.skip();
    expect(s.motion()).toMatchObject({ walk: null, rest: { kind: "stand", tile: { x: 6, y: 2 } } });
    s.store.settle();
    s.store.skip();
    expect(s.motion()).toMatchObject({ rest: { kind: "stand", tile: { x: 6, y: 2 } } });
  });

  it("own presence intents set the motion from where the character stands", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    s.store.presence([{ kind: "out", seat: "a", who }], { grid, reduced: false, transition: true });
    const w = s.motion()!.walk!;
    expect(w.mode).toBe("out");
    expect(w.path[0]).toEqual({ x: 6, y: 2 });
    s.store.sync(s.input({ ownSeatId: null, presence: { a: "away" } }));
    expect(s.motion()!.walk).toBe(w);
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()).toBeNull();
    expect(s.away.at(-1)).toBe(false);
    expect(s.store.get().ownSeed).toBe("m1");
  });

  it("check-in resets to the seat and plays the walk-in", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    s.store.presence([{ kind: "in", seat: "a", who }], { grid, reduced: false, transition: true });
    expect(s.motion()).toMatchObject({ rest: { kind: "seat" }, walk: { mode: "in" } });
    expect(s.away.at(-1)).toBe(false);
  });

  it("move seat while away walks from the standing tile; sync keeps the motion until the move arrives", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    s.store.sync(s.input({ ownSeatId: "b", views: { a: view("m1"), b: view("m1") } }));
    expect(s.motion()).toMatchObject({
      seatId: "a",
      rest: { kind: "stand", tile: { x: 6, y: 2 } },
    });
    expect(s.away.at(-1)).toBe(true);
    const move = { kind: "move" as const, from: "a", to: "b", who };
    s.store.presence([move], { grid, reduced: false, transition: true });
    expect(s.motion()).toMatchObject({ seatId: "b", rest: { kind: "seat" } });
    expect(s.motion()!.walk!.path[0]).toEqual({ x: 6, y: 2 });
  });

  it("sync snaps to the new seat when the room already shows the member there", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.sync(
      s.input({
        ownSeatId: "b",
        views: { a: view(null), b: view("m1") },
        presence: { b: "present" },
      }),
    );
    expect(s.motion()).toMatchObject({ seatId: "b", rest: { kind: "seat" }, walk: null });
  });

  it("presence walks (walk-in, move seat) are not announced", () => {
    const s = setup();
    s.store.presence([{ kind: "in", seat: "a", who }], { grid, reduced: false, transition: true });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()!.walk).toBeNull();
    expect(s.store.get().said).toBeNull();
  });

  it("the same text is announced again (the counter changes)", () => {
    const s = setup({ reduced: true });
    s.store.intent({ kind: "goto", tile: { x: 3, y: 0 } });
    const first = s.store.get();
    s.store.intent({ kind: "goto", tile: { x: 2, y: 0 } });
    const second = s.store.get();
    expect(second.said).toBe(first.said);
    expect(second.saidN).toBe(first.saidN + 1);
  });

  it("a running presence walk of the own seed is adopted as the own walk", () => {
    const s = setup({ ownSeatId: null, views: { a: view(null), b: view(null) } });
    const [walk] = planWalk({ kind: "in", seat: "a", who }, grid, 1000, true);
    expect(s.store.adopt(walk)).toBe(false);
    s.store.sync(s.input({ ownSeatId: "a" }));
    expect(s.store.adopt(walk)).toBe(true);
    expect(s.motion()!.walk).toBe(walk);
  });

  it("a room change resets the motion and the seed", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.sync(s.input({ roomId: "r2", ownSeatId: null, views: {} }));
    expect(s.motion()).toBeNull();
    expect(s.store.get().ownSeed).toBeNull();
    expect(s.away.at(-1)).toBe(false);
  });

  it("reduced motion turned on mid-walk skips to the end state", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.sync(s.input({ reduced: true }));
    expect(s.motion()).toMatchObject({ walk: null, rest: { kind: "stand", tile: { x: 6, y: 2 } } });
  });

  it("reduced: a goto says where it ended at once; steps say it on release", () => {
    const s = setup({ reduced: true });
    s.store.intent({ kind: "goto", tile: { x: 3, y: 0 } });
    expect(s.store.get().said).toBe("You are in the room");
    s.store.intent({ kind: "seat" });
    expect(s.store.get().said).toBe("You are at seat A");
    s.store.intent({ kind: "goto", tile: { x: 2, y: 0 } });
    s.store.intent({ kind: "step", dir: "e" });
    s.store.release();
    expect(s.store.get().said).toBe("You are in the room");
  });

  it("a layout change that blocks the rest tile puts the character back at the seat", () => {
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 6, y: 2 } });
    s.store.skip();
    const free = new Uint8Array(grid.free);
    free[2 * 9 + 6] = 0;
    s.store.sync(s.input({ grid: { ...grid, free } }));
    expect(s.motion()).toMatchObject({ rest: { kind: "seat" }, walk: null });
  });

  it("intents without a motion are invalid", () => {
    const s = setup({ ownSeatId: null });
    expect(s.store.intent({ kind: "seat" })).toEqual({ ok: false, reason: "invalid" });
  });

  it("goto and seat intents make no fetch", () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    const s = setup();
    s.store.intent({ kind: "goto", tile: { x: 5, y: 2 } });
    s.at(s.now() + 400);
    s.store.intent({ kind: "seat" });
    s.at(end(s.motion()!));
    s.store.settle();
    expect(s.motion()!.rest).toEqual({ kind: "seat" });
    expect(spy).not.toHaveBeenCalled();
  });
});
