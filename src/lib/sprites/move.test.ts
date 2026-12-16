import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "./layout";
import {
  atSeat,
  isAway,
  motionFrame,
  moveTo,
  ownHiddenSeat,
  presenceMove,
  release,
  restLabel,
  seatLook,
  revalidate,
  settle,
  skip,
  splitIntents,
  type Ctx,
  type Motion,
} from "./move";
import type { MoveIntent } from "./move-input";
import { FADE_MS, MAX_WALK_MS, STEP_MS, TRANSITION_MS, type Intent } from "./walk";
import { walkGrid, type Tile } from "./walk-path";

const desk = (id: string, x: number, y: number) => ({
  id,
  code: id,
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
  fixtures: [
    { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 },
    { id: "s", sprite: "sofa", x: 6, y: 3, rotation: 0 },
  ],
};
// Seat a: spot (4,2) facing n, sitting. Seat b: spot (1,4). Sofa sit spots (6,3) and (7,3). Door entries (1,0), (1,1), (0,2).
const grid = walkGrid(layout, registrySpecs);
const who = { seed: "m1", look: null };
const T = 10_000;
const ctx = (now = T, o: Partial<Ctx> = {}): Ctx => ({
  grid,
  now,
  reduced: false,
  transition: true,
  ...o,
});
const goto = (x: number, y: number): MoveIntent => ({ kind: "goto", tile: { x, y } });
const step = (dir: "n" | "s" | "e" | "w"): MoveIntent => ({ kind: "step", dir });
const standAt = (x: number, y: number): Motion => ({
  ...atSeat("a", who),
  rest: { kind: "stand", tile: { x, y }, dir: "s" },
});
const go = (m: Motion, i: MoveIntent, c = ctx()) => moveTo(m, i, c);
const tiles = (p: Tile[]) => p.map((t) => `${t.x},${t.y}`);

describe("atSeat", () => {
  it("is the initial state: not away, no hidden seat, no frame", () => {
    const m = atSeat("a", who);
    expect(isAway(m)).toBe(false);
    expect(ownHiddenSeat(m)).toBeNull();
    expect(motionFrame(m, T)).toBeNull();
    expect(isAway(null)).toBe(false);
    expect(ownHiddenSeat(null)).toBeNull();
  });
});

describe("goto", () => {
  it("from the seat: starts at the spot, with the stand-up lead only when transition and a sit pose", () => {
    const r = go(atSeat("a", who), goto(6, 2));
    const w = r.motion.walk!;
    expect(w.path[0]).toEqual({ x: 4, y: 2 });
    expect(w.leadMs).toBe(TRANSITION_MS);
    expect(w.duration).toBe(TRANSITION_MS + 2 * STEP_MS);
    expect(r.motion.rest).toEqual({ kind: "stand", tile: { x: 6, y: 2 }, dir: "e" });
    expect(
      go(atSeat("a", who), goto(6, 2), ctx(T, { transition: false })).motion.walk!.leadMs,
    ).toBe(0);
    expect(ownHiddenSeat(r.motion)).toBe("a");
    expect(isAway(r.motion)).toBe(true);
  });

  it("free walks are not capped", () => {
    const wide = walkGrid(
      { w: 30, h: 2, floors: [], seats: [desk("a", 0, 0)], fixtures: [] },
      registrySpecs,
    );
    const r = go(standAt(0, 1), goto(29, 1), ctx(T, { grid: wide }));
    const w = r.motion.walk!;
    expect(w.path.length - 1).toBeGreaterThan(20);
    expect(w.duration).toBe(STEP_MS * (w.path.length - 1));
    expect(w.duration).toBeGreaterThan(MAX_WALK_MS);
  });

  it("unreachable, invalid and no-op outcomes leave the motion unchanged", () => {
    const free = new Uint8Array(grid.free);
    free[0 * 9 + 7] = 0;
    free[1 * 9 + 8] = 0;
    const walled = { ...grid, free };
    const m = standAt(5, 2);
    const u = go(m, goto(8, 0), ctx(T, { grid: walled }));
    expect(u.outcome).toEqual({ ok: false, reason: "unreachable" });
    expect(u.motion).toBe(m);
    expect(go(m, goto(4, 1)).outcome).toEqual({ ok: false, reason: "invalid" });
    expect(go(m, goto(1, 4)).outcome).toEqual({ ok: false, reason: "invalid" });
    expect(go(m, { kind: "sit", spot: { x: 5, y: 0 } }).outcome).toEqual({
      ok: false,
      reason: "invalid",
    });
    const taken = go(
      m,
      { kind: "sit", spot: { x: 6, y: 3 } },
      ctx(T, { takenSitSpots: new Set(["6,3"]) }),
    );
    expect(taken.outcome).toEqual({ ok: false, reason: "invalid" });
    const same = go(m, goto(5, 2));
    expect(same.outcome).toEqual({ ok: true });
    expect(same.motion).toBe(m);
  });
});

describe("re-route", () => {
  const start = go(atSeat("a", who), goto(8, 2)).motion;
  const at = (f: number) => T + TRANSITION_MS + (1 + f) * STEP_MS;

  it("keeps the frame position at f = 0, 0.5, 0.99", () => {
    for (const f of [0, 0.5, 0.99]) {
      const now = at(f);
      const before = motionFrame(start, now)!;
      const r = go(start, goto(5, 4), ctx(now));
      const after = motionFrame(r.motion, now)!;
      expect(after.x).toBeCloseTo(before.x, 9);
      expect(after.y).toBeCloseTo(before.y, 9);
      expect(r.motion.walk!.leadMs).toBe(0);
      const path = tiles(r.motion.walk!.path);
      expect(path[0]).toBe("5,2");
      if (f > 0) expect(path[1]).toBe("6,2");
    }
  });

  it("reversal gives [a, b, a]", () => {
    const r = go(start, goto(5, 2), ctx(at(0.5)));
    expect(tiles(r.motion.walk!.path)).toEqual(["5,2", "6,2", "5,2"]);
  });

  it("during the stand-up lead keeps t0 and the lead, from the first tile", () => {
    const r = go(start, goto(5, 0), ctx(T + 50));
    const w = r.motion.walk!;
    expect(w.t0).toBe(start.walk!.t0);
    expect(w.leadMs).toBe(TRANSITION_MS);
    expect(w.path[0]).toEqual({ x: 4, y: 2 });
  });
});

describe("sit and seat", () => {
  it("a sit intent ends sitting with the spot's dir and a transition tail", () => {
    const r = go(standAt(6, 2), { kind: "sit", spot: { x: 6, y: 3 } });
    expect(r.motion.rest).toEqual({ kind: "sit", tile: { x: 6, y: 3 }, dir: "s" });
    expect(r.motion.walk!.tailMs).toBe(TRANSITION_MS);
    expect(r.motion.walk!.endPose).toEqual({ anim: "sit", dir: "s", frame: 0 });
    expect(r.started).toEqual({ tile: { x: 6, y: 3 }, sit: true });
    const end = r.motion.walk!.t0 + r.motion.walk!.duration;
    const done = settle(r.motion, ctx(end))!;
    expect(done.walk).toBeNull();
    expect(motionFrame(done, end)!.pose).toEqual({ anim: "sit", dir: "s", frame: 0 });
  });

  it("a seat intent ends with the seat's rest pose and draws nothing once settled", () => {
    const r = go(standAt(5, 2), { kind: "seat" });
    expect(r.motion.rest).toEqual({ kind: "seat" });
    expect(r.motion.walk!.endPose).toEqual({ anim: "sit", dir: "n", frame: 0 });
    const end = r.motion.walk!.t0 + r.motion.walk!.duration;
    const done = settle(r.motion, ctx(end))!;
    expect(motionFrame(done, end)).toBeNull();
    expect(isAway(done)).toBe(false);
    expect(ownHiddenSeat(done)).toBeNull();
  });

  it("the next goto from sitting starts with the stand-up lead", () => {
    const sat: Motion = {
      ...atSeat("a", who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "s" },
    };
    const r = go(sat, goto(6, 2));
    expect(r.motion.walk!.leadMs).toBe(TRANSITION_MS);
    expect(r.motion.walk!.startPose).toEqual({ anim: "sit", dir: "s", frame: 0 });
  });
});

describe("steps", () => {
  it("moves one tile from rest", () => {
    const r = go(standAt(3, 0), step("e"));
    expect(r.motion.rest).toMatchObject({ kind: "stand", tile: { x: 4, y: 0 }, dir: "e" });
    expect(r.outcome).toEqual({ ok: true });
  });

  it("into a wall is invalid and unchanged", () => {
    const m = standAt(3, 1);
    const r = go(m, step("e"));
    expect(r.outcome).toEqual({ ok: false, reason: "invalid" });
    expect(r.motion).toBe(m);
  });

  it("onto a sit spot sits and latches until release; from sitting it stands and steps", () => {
    const r = go(standAt(6, 2), step("s"));
    expect(r.motion.rest.kind).toBe("sit");
    expect(r.motion.latched).toBe("s");
    const done = settle(r.motion, ctx(T + 10_000))!;
    expect(go(done, step("s"), ctx(T + 10_001)).motion).toBe(done);
    const up = go(release(done), step("n"), ctx(T + 10_002));
    expect(up.motion.walk!.leadMs).toBe(TRANSITION_MS);
    expect(up.motion.rest).toMatchObject({ kind: "stand", tile: { x: 6, y: 2 } });
    expect(go(done, step("n"), ctx(T + 10_002)).motion.walk!.leadMs).toBe(TRANSITION_MS);
  });

  it("a held repeat is a no-op, the chain starts at the previous end, release stops it", () => {
    const first = go(standAt(2, 0), step("e")).motion;
    expect(go(first, step("e"), ctx(T + 100)).motion).toBe(first);
    const end = T + STEP_MS;
    const chained = settle(first, ctx(end))!;
    expect(chained.walk!.t0).toBe(end);
    expect(chained.rest).toMatchObject({ kind: "stand", tile: { x: 4, y: 0 } });
    const stopped = settle(release(chained), ctx(end + STEP_MS))!;
    expect(stopped.walk).toBeNull();
    expect(stopped.rest).toMatchObject({ tile: { x: 4, y: 0 } });
  });

  it("reduced: steps jump, a repeat within a step is a no-op, after it moves", () => {
    const r = go(standAt(2, 0), step("e"), ctx(T, { reduced: true }));
    expect(r.motion.walk).toBeNull();
    expect(r.motion.rest).toMatchObject({ tile: { x: 3, y: 0 } });
    expect(go(r.motion, step("e"), ctx(T + 100, { reduced: true })).motion).toBe(r.motion);
    const next = go(r.motion, step("e"), ctx(T + STEP_MS, { reduced: true })).motion;
    expect(next.rest).toMatchObject({ tile: { x: 4, y: 0 } });
  });
});

describe("reduced motion", () => {
  it("goto, sit and seat set the rest at once with no walk", () => {
    const c = ctx(T, { reduced: true });
    expect(go(atSeat("a", who), goto(6, 2), c).motion).toMatchObject({
      walk: null,
      rest: { kind: "stand", tile: { x: 6, y: 2 } },
    });
    expect(go(standAt(6, 2), { kind: "sit", spot: { x: 7, y: 3 } }, c).motion).toMatchObject({
      walk: null,
      rest: { kind: "sit", tile: { x: 7, y: 3 } },
    });
    expect(go(standAt(6, 2), { kind: "seat" }, c).motion).toMatchObject({
      walk: null,
      rest: { kind: "seat" },
    });
  });
});

describe("skip", () => {
  it("a free walk settles at its destination, never discarded", () => {
    const m = go(atSeat("a", who), goto(6, 2)).motion;
    const s = skip(m)!;
    expect(s.walk).toBeNull();
    expect(s.rest).toEqual(m.rest);
    expect(motionFrame(s, T)).toMatchObject({ x: 6, y: 2 });
  });

  it("an out walk ends the motion", () => {
    expect(skip(presenceMove(standAt(6, 2), out("a"), ctx())!)).toBeNull();
  });
});

const out = (seat: string): Intent => ({ kind: "out", seat, who });

describe("presence", () => {
  it("in resets to the seat and plays the capped walk-in; reduced has no walk", () => {
    const m = presenceMove(standAt(6, 2), { kind: "in", seat: "a", who }, ctx())!;
    expect(m.rest).toEqual({ kind: "seat" });
    expect(m.walk!.mode).toBe("in");
    expect(m.walk!.duration).toBeLessThanOrEqual(MAX_WALK_MS + TRANSITION_MS);
    expect(m.held).toBeNull();
    const r = presenceMove(null, { kind: "in", seat: "a", who }, ctx(T, { reduced: true }))!;
    expect(r.walk).toBeNull();
    expect(r.rest).toEqual({ kind: "seat" });
  });

  it("move at the seat plays the PRE-07 move; reduced snaps", () => {
    const m = presenceMove(atSeat("a", who), { kind: "move", from: "a", to: "b", who }, ctx())!;
    expect(m.seatId).toBe("b");
    expect(m.walk).toMatchObject({ mode: "move", hideSeat: "b" });
    const r = presenceMove(
      standAt(6, 2),
      { kind: "move", from: "a", to: "b", who },
      ctx(T, { reduced: true }),
    )!;
    expect(r).toMatchObject({ seatId: "b", walk: null, rest: { kind: "seat" } });
  });

  it("move from a tile walks from the current tile to the new seat spot", () => {
    const m = presenceMove(standAt(6, 2), { kind: "move", from: "a", to: "b", who }, ctx())!;
    expect(m.seatId).toBe("b");
    expect(m.rest).toEqual({ kind: "seat" });
    expect(m.walk!.path[0]).toEqual({ x: 6, y: 2 });
    expect(m.walk!.path.at(-1)).toEqual({ x: 1, y: 4 });
    expect(m.walk!.hideSeat).toBe("b");
  });

  it("out mid-walk starts at [a, b, ...] and ends at a door entry, keeping the position", () => {
    const start = go(atSeat("a", who), goto(8, 2)).motion;
    const now = T + TRANSITION_MS + 1.5 * STEP_MS;
    const before = motionFrame(start, now)!;
    const m = presenceMove(start, out("a"), ctx(now))!;
    const w = m.walk!;
    expect(w.mode).toBe("out");
    expect(tiles(w.path).slice(0, 2)).toEqual(["5,2", "6,2"]);
    expect(grid.entries).toContainEqual(w.path.at(-1));
    const after = motionFrame(m, now)!;
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    expect(w.duration).toBeLessThanOrEqual(MAX_WALK_MS);
  });

  it("out at the seat uses the PRE-07 walk-out; from a sit spot it stands up first", () => {
    expect(presenceMove(atSeat("a", who), out("a"), ctx())!.walk!.mode).toBe("out");
    const sat: Motion = {
      ...atSeat("a", who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "s" },
    };
    const m = presenceMove(sat, out("a"), ctx())!;
    expect(m.walk!.leadMs).toBe(TRANSITION_MS);
    expect(m.walk!.path[0]).toEqual({ x: 6, y: 3 });
  });

  it("out with no door fades at the current tile; reduced removes the motion", () => {
    const noDoor = { ...grid, entries: [] };
    const m = presenceMove(standAt(6, 2), out("a"), ctx(T, { grid: noDoor }))!;
    expect(m.walk).toMatchObject({ kind: "fade", mode: "out", duration: FADE_MS });
    expect(m.walk!.path).toEqual([{ x: 6, y: 2 }]);
    expect(presenceMove(standAt(6, 2), out("a"), ctx(T, { reduced: true }))).toBeNull();
  });

  it("an out walk that ends settles to null", () => {
    const m = presenceMove(standAt(6, 2), out("a"), ctx())!;
    const w = m.walk!;
    expect(settle(m, ctx(w.t0 + w.duration - 1))).toBe(m);
    expect(settle(m, ctx(w.t0 + w.duration))).toBeNull();
  });

  it("an intent during a walk-out is refused", () => {
    const m = presenceMove(standAt(6, 2), out("a"), ctx())!;
    expect(go(m, goto(5, 2)).outcome).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("revalidate", () => {
  it("an invalid rest goes back to the seat, a valid one stays, a missing own spot ends", () => {
    const m = standAt(6, 2);
    expect(revalidate(m, grid)).toBe(m);
    const free = new Uint8Array(grid.free);
    free[2 * 9 + 6] = 0;
    expect(revalidate(m, { ...grid, free })!.rest).toEqual({ kind: "seat" });
    expect(revalidate(atSeat("zz", who), grid)).toBeNull();
    const seat = atSeat("a", who);
    expect(revalidate(seat, grid)).toBe(seat);
  });
});

describe("labels and routing", () => {
  it("restLabel: seat at the seat, room anywhere else", () => {
    expect(restLabel(atSeat("a", who))).toEqual({ kind: "seat", seatId: "a" });
    expect(restLabel(standAt(6, 2))).toEqual({ kind: "room" });
    const sat: Motion = {
      ...atSeat("a", who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "s" },
    };
    expect(restLabel(sat)).toEqual({ kind: "room" });
  });

  it("ownHiddenSeat while walking to the seat", () => {
    const m = presenceMove(null, { kind: "in", seat: "a", who }, ctx())!;
    expect(isAway(m)).toBe(false);
    expect(ownHiddenSeat(m)).toBe("a");
  });

  it("splitIntents keeps in intents and seats without a remote motion in others, own by seed first", () => {
    const other = { seed: "m2", look: null };
    const intents: Intent[] = [
      { kind: "in", seat: "a", who },
      { kind: "out", seat: "b", who: other },
      { kind: "move", from: "a", to: "b", who },
      { kind: "in", seat: "b", who: other },
    ];
    const s = splitIntents(intents, "m1", new Set(["a", "b"]));
    expect(s.own.map((i) => i.kind)).toEqual(["in", "move"]);
    expect(s.remote.map((i) => i.kind)).toEqual(["out"]);
    expect(s.others.map((i) => i.kind)).toEqual(["in"]);
    expect(splitIntents(intents, null, new Set())).toEqual({
      own: [],
      remote: [],
      others: intents,
    });
  });

  it("splitIntents routes out and move intents of seats with a remote motion to remote", () => {
    const other = { seed: "m2", look: null };
    const out: Intent = { kind: "out", seat: "b", who: other };
    const move: Intent = { kind: "move", from: "b", to: "a", who: other };
    const s = splitIntents([out, move], "m1", new Set(["b"]));
    expect(s.remote).toEqual([out, move]);
    expect(s.others).toEqual([]);
    expect(splitIntents([out, move], "m1", new Set(["a"])).others).toEqual([out, move]);
  });
});

describe("seatLook", () => {
  const out = (seat: string): Intent => ({ kind: "out", seat, who });

  it("seatLook: null at the seat with no walk", () => {
    expect(seatLook(atSeat("a", who))).toBeNull();
    expect(seatLook(null)).toBeNull();
  });

  it("seatLook: standing or sitting away, and a free move walk (incl. walking back to the seat), are vacant", () => {
    expect(seatLook(standAt(6, 2))).toEqual({ seat: "a", look: "vacant" });
    const sat: Motion = {
      ...atSeat("a", who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "s" },
    };
    expect(seatLook(sat)).toEqual({ seat: "a", look: "vacant" });
    expect(seatLook(go(atSeat("a", who), goto(6, 2)).motion)).toEqual({
      seat: "a",
      look: "vacant",
    });
    const back = go(standAt(6, 2), { kind: "seat" }).motion;
    expect(back.walk).not.toBeNull();
    expect(seatLook(back)).toEqual({ seat: "a", look: "vacant" });
  });

  it("seatLook: a check-in walk-in, a move-seat walk (hideSeat) and a walk-out or fade-out are away", () => {
    const walkIn = presenceMove(null, { kind: "in", seat: "a", who }, ctx())!;
    expect(seatLook(walkIn)).toEqual({ seat: "a", look: "away" });
    const moved = presenceMove(standAt(6, 2), { kind: "move", from: "a", to: "b", who }, ctx())!;
    expect(seatLook(moved)).toEqual({ seat: "b", look: "away" });
    const leaving = presenceMove(atSeat("a", who), out("a"), ctx())!;
    expect(seatLook(leaving)).toEqual({ seat: "a", look: "away" });
  });
});

describe("face (the buying pose)", () => {
  const face = (dir: "n" | "s" | "e" | "w"): MoveIntent => ({ kind: "face", dir });
  it("turns a standing character: rest.dir changes, no walk", () => {
    const m = standAt(3, 3);
    const r = go(m, face("e"));
    expect(r.outcome).toEqual({ ok: true });
    expect(r.started).toBeNull();
    expect(r.motion.walk).toBeNull();
    expect(r.motion.rest).toEqual({ kind: "stand", tile: { x: 3, y: 3 }, dir: "e" });
  });
  it("turns a sit rest", () => {
    const m: Motion = {
      ...atSeat("a", who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "n" },
    };
    expect(go(m, face("w")).motion.rest).toEqual({ kind: "sit", tile: { x: 6, y: 3 }, dir: "w" });
  });
  it("the same dir returns the same motion object", () => {
    const m = standAt(3, 3);
    expect(go(m, face("s")).motion).toBe(m);
  });
  it("at the seat it is ok and unchanged", () => {
    const m = atSeat("a", who);
    const r = go(m, face("e"));
    expect(r.outcome).toEqual({ ok: true });
    expect(r.motion).toBe(m);
  });
  it("during a walk it is ok and unchanged", () => {
    const walking = go(standAt(3, 3), goto(3, 4)).motion;
    expect(walking.walk).not.toBeNull();
    const r = go(walking, face("w"));
    expect(r.outcome).toEqual({ ok: true });
    expect(r.motion).toBe(walking);
  });
  it("face during a walk is ignored, then applies once the walk settled", () => {
    const walking = go(standAt(3, 3), goto(3, 4)).motion;
    const ignored = go(walking, face("w"));
    expect(ignored.motion).toBe(walking);
    const end = ctx(T + walking.walk!.duration + 1);
    const settled = settle(walking, end)!;
    expect(settled.walk).toBeNull();
    expect(go(settled, face("w"), end).motion.rest).toEqual({
      kind: "stand",
      tile: { x: 3, y: 4 },
      dir: "w",
    });
  });
  it("during a walk-out it is refused as today", () => {
    const leaving = presenceMove(atSeat("a", who), out("a"), ctx())!;
    expect(go(leaving, face("w")).outcome).toEqual({ ok: false, reason: "invalid" });
  });
});
