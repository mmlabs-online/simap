import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "./layout";
import {
  atLobby,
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
import { offSeatRests, petFrame, petRestFrame, petRestTile, petTileAt } from "./pet-follow";
import { seatPetRests } from "./placement";
import { spawnTile } from "@/lib/presence/spawn";
import {
  FADE_MS,
  MAX_WALK_MS,
  STEP_MS,
  TRANSITION_MS,
  petBridge,
  petNode,
  planWalk,
  walkFrame,
  type Intent,
  type Who,
} from "./walk";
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
  it("atSeat sets memberId from who.seed", () => {
    expect(atSeat("a", who).memberId).toBe(who.seed);
  });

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
    const s = splitIntents(intents, "m1", new Set(["m2"]));
    expect(s.own.map((i) => i.kind)).toEqual(["in", "move"]);
    expect(s.remote.map((i) => i.kind)).toEqual(["out"]);
    expect(s.others.map((i) => i.kind)).toEqual(["in"]);
    expect(splitIntents(intents, null, new Set())).toEqual({
      own: [],
      remote: [],
      others: intents,
    });
  });

  it("splitIntents routes to remote by member id; another member at the same seat id is not routed", () => {
    const other = { seed: "m2", look: null };
    const out: Intent = { kind: "out", seat: "b", who: other };
    const move: Intent = { kind: "move", from: "b", to: "a", who: other };
    const s = splitIntents([out, move], "m1", new Set(["m2"]));
    expect(s.remote).toEqual([out, move]);
    expect(s.others).toEqual([]);
    expect(splitIntents([out, move], "m1", new Set(["b", "a", "m3"])).others).toEqual([out, move]);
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

describe("pet follows the own walk (GAME-041)", () => {
  const pet = "pet.cat_orange";
  const pwho = { seed: "m1", look: null, pet };
  const rests = seatPetRests(
    [
      { seatId: "a", memberId: "m1", prefix: pet, x: 4, y: 2, dir: "n" },
      { seatId: "b", memberId: "m2", prefix: pet, x: 1, y: 4, dir: "s" },
    ],
    grid,
  );
  const pc = (now = T, o: Partial<Ctx> = {}): Ctx => ctx(now, { pets: { rests }, ...o });
  const standP = (x: number, y: number, dir: "n" | "s" | "e" | "w" = "s"): Motion => ({
    ...atSeat("a", pwho),
    rest: { kind: "stand", tile: { x, y }, dir },
  });
  // A wide empty room for long straight walks: seat spot (4,1), the free row y = 2.
  const wide: RoomLayout = {
    w: 14,
    h: 3,
    floors: [],
    seats: [desk("a", 4, 0)],
    fixtures: [],
  };
  const wideGrid = walkGrid(wide, registrySpecs);
  const wc = (now = T, o: Partial<Ctx> = {}): Ctx => ({
    grid: wideGrid,
    now,
    reduced: false,
    transition: true,
    pets: {
      rests: seatPetRests(
        [{ seatId: "a", memberId: "m1", prefix: pet, x: 4, y: 1, dir: "n" }],
        wideGrid,
      ),
    },
    ...o,
  });

  /** Where the pet is at `t`: the walk's pet frame, else its rest tile. */
  const petXY = (m: Motion, t: number, c: Ctx) => {
    const f = m.walk && t < m.walk.t0 + m.walk.duration ? petFrame(m.walk, t) : null;
    if (f) return { x: f.x, y: f.y };
    return petRestTile(m, c.grid, c.pets?.rests)!;
  };
  /** The largest jump between 16 ms samples of a pet across a sequence of motions, each valid from its own time. */
  function maxJump(parts: { m: Motion; from: number; c: Ctx }[], to: number) {
    let prev: { x: number; y: number } | null = null;
    let worst = 0;
    let bound = 0;
    parts.forEach((part, i) => {
      const end = i + 1 < parts.length ? parts[i + 1].from : to;
      const w = part.m.walk;
      if (w) {
        const segs = w.path.length - 1;
        const segMs = (w.duration - w.leadMs - w.tailMs - (w.petTailMs ?? 0)) / segs;
        bound = Math.max(bound, 16 / segMs);
      }
      for (let t = part.from; t < end; t += 16) {
        const p = petXY(part.m, t, part.c);
        if (prev) worst = Math.max(worst, Math.hypot(p.x - prev.x, p.y - prev.y));
        prev = p;
      }
    });
    return { worst, bound: bound + 1e-9 };
  }

  it("re-route mid-segment is continuous", () => {
    const c0 = pc(T);
    const m1 = go(standP(1, 1), goto(5, 3), c0).motion;
    const at = T + Math.round(1.6 * STEP_MS);
    const c1 = pc(at);
    const m2 = go(m1, goto(7, 1), c1).motion;
    expect(m2.walk!.petFrom).toBeDefined();
    const { worst, bound } = maxJump(
      [
        { m: m1, from: T, c: c0 },
        { m: m2, from: at, c: c1 },
      ],
      m2.walk!.t0 + m2.walk!.duration,
    );
    expect(worst).toBeLessThanOrEqual(bound);
  });

  it("three re-routes in a row: no jump", () => {
    const parts: { m: Motion; from: number; c: Ctx }[] = [];
    let m = go(standP(1, 1), goto(5, 3), pc(T)).motion;
    parts.push({ m, from: T, c: pc(T) });
    const targets = [goto(2, 3), goto(7, 1), goto(1, 1)];
    let now = T;
    for (const [i, t] of targets.entries()) {
      now += Math.round((0.7 + 0.45 * i) * STEP_MS);
      const c = pc(now);
      m = go(m, t, c).motion;
      parts.push({ m, from: now, c });
    }
    const { worst, bound } = maxJump(parts, m.walk!.t0 + m.walk!.duration);
    expect(worst).toBeLessThanOrEqual(bound);
  });

  it("10 chained arrow steps (moveTo + settle with held key): continuous, never more than 1 tile behind, ends on path[len-2] of the last step", () => {
    const c0 = wc(T);
    const start: Motion = {
      ...atSeat("a", pwho),
      rest: { kind: "stand", tile: { x: 0, y: 2 }, dir: "e" },
    };
    let m = go(start, step("e"), c0).motion;
    const parts = [{ m, from: T, c: c0 }];
    const walks = [m.walk!];
    for (let i = 1; i < 10; i++) {
      const w = m.walk!;
      const now = w.t0 + w.duration;
      const next = settle(m, wc(now));
      expect(next!.walk).not.toBe(w);
      expect(next!.walk!.t0).toBe(now);
      m = next!;
      parts.push({ m, from: now, c: wc(now) });
      walks.push(m.walk!);
    }
    const last = m.walk!;
    const endAt = last.t0 + last.duration;
    const { worst, bound } = maxJump(parts, endAt);
    expect(worst).toBeLessThanOrEqual(bound);
    for (let t = T; t < endAt; t += 16) {
      const part = [...parts].reverse().find((p) => p.from <= t)!;
      const w = part.m.walk!;
      const o = walkFrame(w, t);
      const p = petXY(part.m, t, part.c);
      expect(Math.hypot(o.x - p.x, o.y - p.y)).toBeLessThanOrEqual(1 + 1e-9);
    }
    const done = settle({ ...m, held: null }, wc(endAt))!;
    expect(done.walk).toBeNull();
    expect(petRestTile(done, wideGrid, wc().pets!.rests)).toEqual({
      x: last.path[last.path.length - 2].x,
      y: last.path[last.path.length - 2].y,
      dx: 0,
    });
  });

  it("petFrom is on or 4-adjacent to walk.path[0] (seeded fuzz: 200 random moveTo/settle/presenceMove sequences)", () => {
    let seed = 20261217;
    const rnd = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
    const dirs = ["n", "s", "e", "w"] as const;
    let built = 0;
    const check = (m: Motion | null) => {
      const w = m?.walk;
      if (!w || w.kind !== "walk" || !w.who.pet) return;
      built++;
      const f = w.petFrom!;
      const first = w.path[0];
      expect(Math.abs(f.x - first.x) + Math.abs(f.y - first.y)).toBeLessThanOrEqual(1);
    };
    for (let n = 0; n < 200; n++) {
      let m: Motion | null = rnd() < 0.5 ? atSeat("a", pwho) : standP(1 + Math.floor(rnd() * 7), 1);
      let now = T;
      for (let k = 0; k < 6 && m; k++) {
        now += Math.floor(rnd() * 2 * STEP_MS);
        const c = pc(now);
        const r = rnd();
        if (r < 0.35) m = go(m, goto(Math.floor(rnd() * 9), Math.floor(rnd() * 5)), c).motion;
        else if (r < 0.6) m = go(m, step(pick(dirs)), c).motion;
        else if (r < 0.7) m = go(m, { kind: "seat" }, c).motion;
        else if (r < 0.85) m = settle(m, c);
        else if (r < 0.93) m = presenceMove(m, { kind: "move", from: "a", to: "b", who: pwho }, c);
        else m = presenceMove(m, { kind: "out", seat: m.seatId, who: pwho }, c);
        check(m);
      }
    }
    expect(built).toBeGreaterThan(200);
  });

  it("clamp: a petFrom farther than one tile from path[0] becomes path[0]", () => {
    const m1 = go(standP(1, 1), goto(5, 3), pc(T)).motion;
    const bad = { ...m1, walk: { ...m1.walk!, petFrom: { x: 8, y: 4, dx: 0 } } };
    const at = T + 100;
    const m2 = go(bad, goto(7, 1), pc(at)).motion;
    const first = m2.walk!.path[0];
    expect(m2.walk!.petFrom).toEqual({ x: first.x, y: first.y, dx: 0 });
    expect(petTileAt(bad, at, grid, rests)).toMatchObject({ x: 8, y: 4 });
  });

  it("petTailMs is in duration; settle returns m before the owner's end; a chained step starts at the owner's end", () => {
    // From the seat spot one step south: the tile behind is the (blocked) spot, so the pet ends on a side tile, 2 steps away.
    // GAME-041 interim: petTailMs was STEP_MS (an overlap, 1 step); it is now 2 * STEP_MS.
    const m = go({ ...atSeat("a", pwho), held: null }, step("s"), pc(T)).motion;
    const w = m.walk!;
    expect(w.petTailMs).toBeCloseTo(2 * STEP_MS);
    expect(w.duration).toBeCloseTo(w.leadMs + STEP_MS + w.tailMs + 2 * STEP_MS);
    // No held key: the owner holds the end pose until the bridge is done (Q2).
    const idle = { ...m, held: null };
    expect(settle(idle, pc(w.t0 + w.duration - 1))).toBe(idle);
    expect(settle(idle, pc(w.t0 + w.duration - w.petTailMs! + 1))).toBe(idle);
    expect(settle(idle, pc(w.t0 + w.duration))!.walk).toBeNull();
    const held = { ...m, held: "s" as const };
    const ownEnd = w.t0 + w.duration - w.petTailMs!;
    expect(settle(held, pc(ownEnd - 1))).toBe(held);
    const chained = settle(held, pc(ownEnd))!;
    expect(chained.walk!.t0).toBe(ownEnd);
    // The pet is at the start of its bridge there (one tile behind the owner) and the next walk carries it on.
    const behind = w.path[w.path.length - 2];
    expect(chained.walk!.petFrom).toMatchObject({ x: behind.x, y: behind.y });
    expect(chained.walk!.petFrom).toEqual(petTileAt(held, ownEnd, grid, rests));
  });

  describe("held-key chain is not slowed by the pet", () => {
    const sofa = (p: boolean): Motion => ({
      ...atSeat("a", p ? pwho : who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "s" },
    });
    const chainT0s = (start: Motion, dir: "n" | "s" | "e" | "w", c: (now: number) => Ctx) => {
      let m = go(start, step(dir), c(T)).motion;
      const t0s: number[] = [];
      const tails: number[] = [];
      for (let i = 0; i < 3 && m.walk; i++) {
        t0s.push(m.walk.t0);
        const w = m.walk;
        tails.push(w.petTailMs ?? 0);
        // Settle at the owner's end, as the walk layer does during the pet's bridge.
        const at = w.t0 + w.duration - (w.petTailMs ?? 0);
        m = settle(m, c(at))!;
      }
      return { t0s, tails };
    };
    it.each([
      ["seat", (p: boolean) => ({ ...atSeat("a", p ? pwho : who) }), "e" as const],
      ["sofa", sofa, "n" as const],
      [
        "standing past a reserved behind tile",
        (p: boolean) => ({
          ...atSeat("a", p ? pwho : who),
          rest: { kind: "stand" as const, tile: { x: 3, y: 2 }, dir: "s" as const },
        }),
        "s" as const,
      ],
    ])(
      "the chained step t0 values are identical with and without a pet, from a %s",
      (_n, start, dir) => {
        const withPet = chainT0s(start(true), dir, (now) => pc(now));
        const without = chainT0s(start(false), dir, (now) => ctx(now));
        expect(withPet.t0s).toEqual(without.t0s);
        expect(withPet.t0s.length).toBeGreaterThanOrEqual(2);
        // The pet really has a bridge on the first step, and the chain started before it ended.
        expect(withPet.tails[0]).toBeGreaterThan(0);
        if (_n.startsWith("standing")) expect(withPet.tails).toContain(2 * STEP_MS);
      },
    );

    it("the pet position is continuous across the early chain (<= 16 ms bound; half-tile allowance only for the bridge hand-over)", () => {
      const c0 = pc(T);
      const m1 = go({ ...atSeat("a", pwho), held: null }, step("s"), c0).motion;
      const held = { ...m1, held: "s" as const };
      const w = m1.walk!;
      const at = w.t0 + w.duration - w.petTailMs!;
      const c1 = pc(at);
      const m2 = settle(held, c1)!;
      // The pet at the hand-over is the same tile and the same offset on both sides of it.
      const before = petFrame(w, at - 1)!;
      const after = petFrame(m2.walk!, m2.walk!.t0)!;
      expect(Math.hypot(before.x - after.x, before.y - after.y)).toBeLessThanOrEqual(
        16 / STEP_MS + 0.5,
      );
      const { worst, bound } = maxJump(
        [
          { m: held, from: T, c: c0 },
          { m: m2, from: at, c: c1 },
        ],
        m2.walk!.t0 + m2.walk!.duration,
      );
      expect(worst).toBeLessThanOrEqual(bound + 0.5);
    });
  });

  it("a step whose behind tile is a reserved seat pet tile: petTo is the left tile, bridge 2 steps (petTailMs = 2 x segMs)", () => {
    // Seat a's pet rests on (3,2). Stepping south from (3,2) ends on (3,3) facing s: behind is (3,2), reserved, so left (4,3).
    const m = go(standP(3, 2), step("s"), pc(T)).motion;
    const w = m.walk!;
    expect(w.petTo).toEqual({ x: 4, y: 3, dx: 0 });
    expect(w.petTailMs).toBeCloseTo(2 * STEP_MS);
  });

  it("build stamps petTo from Ctx.pets.owners: another owner (lower id) holds the behind tile -> petTo = next candidate", () => {
    // The owner ends on (4,4) facing e (behind (3,4)); the lower-id owner at (2,4) facing w has the same behind tile.
    const lower = {
      who: { seed: "a0", look: null, pet },
      rest: { kind: "stand", tile: { x: 2, y: 4 }, dir: "w" },
    } as const;
    const alone = go(standP(3, 4, "e"), step("e"), pc(T)).motion;
    expect(alone.walk!.petTo).toEqual({ x: 3, y: 4, dx: 0 });
    const withOwner = go(
      standP(3, 4, "e"),
      step("e"),
      pc(T, { pets: { rests, owners: [lower] } }),
    ).motion;
    expect(withOwner.walk!.petTo).toEqual({ x: 4, y: 3, dx: 0 });
  });

  it("a sit destination: petTo is the OQ-253 tile around the spot (not the overlap)", () => {
    const m = go(standP(5, 3), goto(6, 3), pc(T)).motion;
    expect(m.walk!.petTo).toEqual({ x: 5, y: 3, dx: 0 });
  });

  it("continuity across a chain whose first step has a 2-step bridge (16 ms samples; 0.5 tile allowance only at the hand-over)", () => {
    const c0 = pc(T);
    const m1 = go({ ...standP(3, 2), held: null }, step("s"), c0).motion;
    const held = { ...m1, held: "s" as const };
    const w = m1.walk!;
    expect(w.petTailMs).toBeCloseTo(2 * STEP_MS);
    const at = w.t0 + w.duration - w.petTailMs!;
    const c1 = pc(at);
    const m2 = settle(held, c1)!;
    expect(m2.walk!.t0).toBe(at);
    const { worst, bound } = maxJump(
      [
        { m: held, from: T, c: c0 },
        { m: m2, from: at, c: c1 },
      ],
      m2.walk!.t0 + m2.walk!.duration,
    );
    expect(worst).toBeLessThanOrEqual(bound + 0.5);
  });

  it("no who.pet: built walks have no pet fields; durations unchanged", () => {
    const plain = go(standP(1, 1), goto(5, 3), pc(T)).motion;
    const m = go({ ...standP(1, 1), who }, goto(5, 3), pc(T)).motion;
    for (const w of [m.walk!]) {
      expect(w).not.toHaveProperty("petFrom");
      expect(w).not.toHaveProperty("petTailMs");
      expect(w.duration).toBe(w.leadMs + STEP_MS * (w.path.length - 1) + w.tailMs);
    }
    expect(plain.walk!.duration).toBeGreaterThanOrEqual(m.walk!.duration);
  });

  it("reduced: moveTo and presenceMove create no walk and no pet fields", () => {
    const c = pc(T, { reduced: true });
    expect(go(standP(1, 1), goto(5, 3), c).motion.walk).toBeNull();
    const moved = presenceMove(standP(1, 1), { kind: "move", from: "a", to: "b", who: pwho }, c);
    expect(moved!.walk).toBeNull();
    const inn = presenceMove(null, { kind: "in", seat: "a", who: pwho }, c);
    expect(inn!.walk).toBeNull();
  });

  it("presenceMove out from a stand: petFrom = petTileAt; move to a new seat: petTo = rests[to]", () => {
    const m = standP(1, 1);
    const out = presenceMove(m, { kind: "out", seat: "a", who: pwho }, pc(T))!;
    expect(out.walk!.petFrom).toEqual(petTileAt(m, T, grid, rests));
    expect(out.walk!.petTo).toBeUndefined();
    const mv = presenceMove(m, { kind: "move", from: "a", to: "b", who: pwho }, pc(T))!;
    const r = rests.b;
    expect(mv.walk!.petTo).toEqual({ x: r.tileX, y: r.tileY, dx: r.dx });
  });
});

describe("lobby home (PRE-16)", () => {
  const lobbyGrid = walkGrid(
    {
      w: 8,
      h: 5,
      floors: [],
      seats: [],
      fixtures: [
        { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 },
        { id: "s", sprite: "sofa", x: 6, y: 3, rotation: 0 },
      ],
    },
    registrySpecs,
  );
  const lc = (now = T, o: Partial<Ctx> = {}): Ctx => ({ ...ctx(now, o), grid: lobbyGrid });
  const lw = { seed: "Trần Đức Anh", look: null };
  const spawn = spawnTile(lobbyGrid, lw.seed)!;
  const home = atLobby(lw, spawn);
  const standing = (x: number, y: number): Motion => ({
    ...home,
    rest: { kind: "stand", tile: { x, y }, dir: "s" },
  });

  it("M1 atLobby: no seat, spawn set, rest seat; drawn standing at the spawn tile", () => {
    expect(home).toMatchObject({ seatId: null, spawn, rest: { kind: "seat" }, walk: null });
    expect(motionFrame(home, T)).toMatchObject({ x: spawn.x, y: spawn.y, pose: { anim: "stand" } });
  });

  it("M2 isAway false, ownHiddenSeat and seatLook null for a lobby motion at home and away", () => {
    for (const m of [home, standing(5, 2)]) {
      expect(isAway(m)).toBe(false);
      expect(ownHiddenSeat(m)).toBeNull();
      expect(seatLook(m)).toBeNull();
    }
    expect(restLabel(home)).toEqual({ kind: "room" });
  });

  it("M3 a lobby seat intent walks to the spawn tile and ends at rest seat (home)", () => {
    const r = moveTo(standing(5, 2), { kind: "seat" }, lc());
    expect(r.outcome).toEqual({ ok: true });
    expect(r.motion.rest).toEqual({ kind: "seat" });
    expect(r.motion.walk!.path.at(-1)).toEqual(spawn);
    expect(r.motion.walk!.endPose).toBeNull();
  });

  it("M4 revalidate: a new grid moves spawn; a blocked rest tile goes home; no spawn tile ends it", () => {
    const g2 = { ...lobbyGrid, entries: [] };
    expect(revalidate(home, g2)!.spawn).toEqual(spawnTile(g2, lw.seed));
    const blocked = {
      ...lobbyGrid,
      free: lobbyGrid.free.slice(),
      blocked: lobbyGrid.blocked.slice(),
    };
    blocked.blocked[2 * blocked.w + 5] = 1;
    blocked.free[2 * blocked.w + 5] = 0;
    expect(revalidate(standing(5, 2), blocked)!.rest).toEqual({ kind: "seat" });
    expect(revalidate(home, { ...lobbyGrid, entries: [], free: new Uint8Array(40) })).toBeNull();
  });

  it("M5 presenceMove lobby in: home at the spawn tile with a fade-in; reduced stands", () => {
    const m = presenceMove(null, { kind: "in", seat: null, who: lw }, lc())!;
    expect(m).toMatchObject({ seatId: null, spawn, rest: { kind: "seat" } });
    expect(m.walk).toMatchObject({ kind: "fade", mode: "in" });
    expect(m.walk!.path).toEqual([spawn]);
    const r = presenceMove(null, { kind: "in", seat: null, who: lw }, lc(T, { reduced: true }))!;
    expect(r.walk).toBeNull();
  });

  it("M6 presenceMove lobby out: from a stand rest to the nearest entry; at the spawn a fade; reduced gone", () => {
    const o = presenceMove(standing(5, 2), { kind: "out", seat: null, who: lw }, lc())!;
    expect(o.walk).toMatchObject({ kind: "walk", mode: "out" });
    expect(o.walk!.path[0]).toEqual({ x: 5, y: 2 });
    expect(lobbyGrid.entries).toContainEqual(o.walk!.path.at(-1));
    const f = presenceMove(home, { kind: "out", seat: null, who: lw }, lc())!;
    expect(f.walk).toMatchObject({ kind: "fade", mode: "out" });
    expect(
      presenceMove(home, { kind: "out", seat: null, who: lw }, lc(T, { reduced: true })),
    ).toBeNull();
    const noDoor = { ...lobbyGrid, entries: [] };
    const nd = presenceMove(
      standing(5, 2),
      { kind: "out", seat: null, who: lw },
      { ...lc(), grid: noDoor },
    )!;
    expect(nd.walk).toMatchObject({ kind: "fade", mode: "out" });
  });

  it("SIM-248 a lobby walk from spawn and back carries the pet from and to its rest tile", () => {
    const pw = { ...lw, pet: "pet.cat_orange" };
    const ph = atLobby(pw, spawn);
    const owners = [ph];
    const homeTile = petRestTile(ph, lobbyGrid, {}, owners);
    expect(homeTile).not.toBeNull();
    const c = lc(T, { pets: { rests: {}, owners } });
    const out = moveTo(ph, { kind: "goto", tile: { x: 5, y: 2 } }, c);
    expect(out.outcome).toEqual({ ok: true });
    const w = out.motion.walk!;
    expect(w.petFrom).toEqual(homeTile);
    const back = moveTo(
      { ...out.motion, walk: null, rest: { kind: "stand", tile: { x: 5, y: 2 }, dir: "s" } },
      { kind: "seat" },
      lc(T, {
        pets: {
          rests: {},
          owners: [{ ...ph, rest: { kind: "stand", tile: { x: 5, y: 2 }, dir: "s" } }],
        },
      }),
    );
    expect(back.motion.walk!.petTo).toEqual(homeTile);
  });

  it("M7 splitIntents: another member's lobby in/out goes to remote; the own member's to own", () => {
    const other = { seed: "Nguyễn Thị Hằng", look: null };
    const intents: Intent[] = [
      { kind: "in", seat: null, who: other },
      { kind: "out", seat: null, who: lw },
    ];
    const s = splitIntents(intents, lw.seed, new Set());
    expect(s.remote).toEqual([intents[0]]);
    expect(s.own).toEqual([intents[1]]);
    expect(s.others).toEqual([]);
  });
  describe("SIM-248.1 lobby pet", () => {
    const pw = { ...lw, pet: "pet.cat_orange" };
    const rest = petRestTile(atLobby(pw, spawn), lobbyGrid, {}, [])!;
    const inn = (who: Who = pw): Intent => ({ kind: "in", seat: null, who });
    const outt = (who: Who = pw): Intent => ({ kind: "out", seat: null, who });
    // The same grid with every door entry blocked: the spawn falls back to the free pool and planWalk returns a walk.
    const free = new Uint8Array(lobbyGrid.free);
    for (const e of lobbyGrid.entries) free[e.y * lobbyGrid.w + e.x] = 0;
    const g = { ...lobbyGrid, free };
    const noDoor = { ...lobbyGrid, entries: [] };

    it("L1 lobby walk-in with a door: the pet fades in on its rest tile and stays there when the fade ends", () => {
      expect(rest).not.toBeNull();
      const w = presenceMove(null, inn(), lc())!.walk!;
      expect(w.kind).toBe("fade");
      expect(w.path).toEqual([spawn]);
      expect(w.petFrom).toEqual(rest);
      const end = petFrame(w, T + FADE_MS)!;
      expect(end).toMatchObject({
        x: rest.x,
        y: rest.y,
        dx: rest.dx ?? 0,
        pose: { anim: "sit", dir: "s", frame: 0 },
        alpha: 1,
      });
      const h = atLobby(pw, spawn);
      const drawn = petRestFrame(h, offSeatRests([h], lobbyGrid, {})[pw.seed])!;
      expect({ x: end.x, y: end.y, dx: end.dx, pose: end.pose }).toEqual({
        x: drawn.x,
        y: drawn.y,
        dx: drawn.dx,
        pose: drawn.pose,
      });
      expect(petFrame(w, T)!.alpha).toBe(0);
    });

    it("L2 lobby walk-out from home: the pet fades out from its rest tile with its owner", () => {
      const w = presenceMove(atLobby(pw, spawn), outt(), lc())!.walk!;
      expect(w.kind).toBe("fade");
      expect(w.petFrom).toEqual(rest);
      const a = petFrame(w, T)!;
      expect({ x: a.x, y: a.y, alpha: a.alpha }).toEqual({ x: rest.x, y: rest.y, alpha: 1 });
      expect(petFrame(w, T + FADE_MS)!.alpha).toBe(0);
    });

    it("L3 lobby door walk (no free entry): walk-in ends with the pet on its rest tile; walk-out starts from it, one tile behind", () => {
      const s2 = spawnTile(g, pw.seed)!;
      const r2 = petRestTile(atLobby(pw, s2), g, {}, [])!;
      expect(r2).not.toBeNull();
      const c = { ...lc(), grid: g };
      const w = presenceMove(null, inn(), c)!.walk!;
      expect(w.kind).toBe("walk");
      expect(w.petTo).toEqual(r2);
      expect(petNode(w, w.path.length - 1 + petBridge(w).length)).toMatchObject({
        x: r2.x,
        y: r2.y,
      });
      expect(w.petTailMs!).toBeGreaterThanOrEqual(0);
      const o = presenceMove(atLobby(pw, s2), outt(), c)!.walk!;
      expect(o.kind).toBe("walk");
      expect(o.petFrom).toEqual(r2);
      expect(o.petTo).toBeUndefined();
      expect(petNode(o, 1)).toEqual(o.path[0]);
    });

    it("L4 a lobby walk-out from a stand rest away from home is unchanged: the pet leaves from its rest, one tile behind", () => {
      const m = { ...standing(5, 2), who: pw };
      const w = presenceMove(m, outt(), lc())!.walk!;
      expect(w.kind).toBe("walk");
      expect(w.petFrom).toEqual(petTileAt(m, T, lobbyGrid, undefined, undefined));
      expect(petNode(w, 1)).toEqual(w.path[0]);
    });

    it("L5 no-door lobby: the owner's fade is unchanged; a pet fades on its rest tile", () => {
      const c = { ...lc(), grid: noDoor };
      const s = spawnTile(noDoor, pw.seed)!;
      for (const [m, i] of [
        [null, inn()],
        [atLobby(pw, s), outt()],
      ] as const) {
        const w = presenceMove(m, i, c)!.walk!;
        const ref = planWalk(i, noDoor, T, true).at(-1)!;
        for (const k of [
          "kind",
          "mode",
          "path",
          "duration",
          "startPose",
          "endPose",
          "hideSeat",
        ] as const) {
          expect(w[k]).toEqual(ref[k]);
        }
        expect(w.petFrom).toEqual(petRestTile(atLobby(pw, s), noDoor, {}, []));
      }
    });

    it("L6 a lobby member without a pet: presenceMove returns planWalk's walk unchanged", () => {
      for (const grid2 of [lobbyGrid, noDoor, g]) {
        const s = spawnTile(grid2, lw.seed)!;
        for (const [m, i] of [
          [null, inn(lw)],
          [atLobby(lw, s), outt(lw)],
        ] as const) {
          const r = presenceMove(m, i, { ...lc(), grid: grid2 })!;
          expect(r).toEqual({
            ...atLobby(lw, s),
            walk: planWalk(i, grid2, T, true, undefined).at(-1),
          });
          expect("petFrom" in r.walk!).toBe(false);
          expect("petTo" in r.walk!).toBe(false);
          expect("petTailMs" in r.walk!).toBe(false);
        }
      }
      const bw = { ...lw, pet: "pet.butterfly" };
      const ref = planWalk(inn(bw), lobbyGrid, T, true).at(-1)!;
      const w = presenceMove(null, inn(bw), lc())!.walk!;
      expect(w.kind).toBe(ref.kind);
      expect(w.path).toEqual(ref.path);
      expect(w.duration).toBe(ref.duration);
    });

    it("L7 seat in/out/move with a pet: presenceMove's planned walk equals planWalk's (no lobby stamp)", () => {
      const sp = { ...who, pet: "pet.cat_orange" };
      const rests = seatPetRests(
        [
          { seatId: "a", memberId: "m1", prefix: sp.pet, x: 4, y: 2, dir: "n" },
          { seatId: "b", memberId: "m1", prefix: sp.pet, x: 1, y: 4, dir: "s" },
        ],
        grid,
      );
      const c = ctx(T, { pets: { rests } });
      const cases: [Motion | null, Intent][] = [
        [null, { kind: "in", seat: "a", who: sp }],
        [atSeat("a", sp), { kind: "out", seat: "a", who: sp }],
        [atSeat("a", sp), { kind: "move", from: "a", to: "b", who: sp }],
      ];
      for (const [m, i] of cases) {
        expect(presenceMove(m, i, c)!.walk).toEqual(planWalk(i, grid, T, true, rests).at(-1));
      }
    });
  });
});

describe("scene standing spots (SIM-298)", () => {
  const sceneLayout = (sprite: string): RoomLayout => ({
    w: 10,
    h: 8,
    floors: [],
    seats: [desk("a", 1, 1)],
    fixtures: [{ id: "t", sprite, x: 3, y: 3, rotation: 0 }],
  });
  const tet = walkGrid(sceneLayout("scene.tet"), registrySpecs);
  const at = ctx(T, { grid: tet });
  const stand = { kind: "sit", tile: { x: 3, y: 4 }, dir: "s", pose: "stand" };
  const settled = (m: Motion) => settle(m, ctx(m.walk!.t0 + m.walk!.duration, { grid: tet }))!;

  it("a click ends standing, facing s, with no sit transition", () => {
    const r = go(atSeat("a", who), { kind: "sit", spot: { x: 3, y: 4 } }, at);
    const w = r.motion.walk!;
    expect(w.tailMs).toBe(0);
    expect(w.endPose).toEqual({ anim: "stand", dir: "s", frame: 0 });
    expect(r.motion.rest).toEqual(stand);
    expect(motionFrame(settled(r.motion), T * 2)!.pose).toEqual(w.endPose);
    // leaving again: standing needs no stand-up lead
    expect(go(settled(r.motion), goto(6, 5), at).motion.walk!.leadMs).toBe(0);
  });

  it("an arrow step onto a free spot stands there and latches", () => {
    const r = go(standAt(3, 5), step("n"), at);
    expect(r.motion.rest).toEqual(stand);
    expect(r.motion.latched).toBe("n");
  });

  it("revalidate: the scene moved or gone goes home; another scene on the same tile changes the pose", () => {
    const m = settled(go(atSeat("a", who), { kind: "sit", spot: { x: 3, y: 4 } }, at).motion);
    expect(revalidate(m, tet)).toBe(m);
    const moved = sceneLayout("scene.tet");
    moved.fixtures[0].x = 6;
    expect(revalidate(m, walkGrid(moved, registrySpecs))!.rest).toEqual({ kind: "seat" });
    const bench = walkGrid(sceneLayout("scene.tet.bench"), registrySpecs);
    expect(revalidate(m, bench)!.rest).toEqual({ kind: "sit", tile: { x: 3, y: 4 }, dir: "s" });
  });

  it("a lobby member goes home to the spawn tile when the scene goes", () => {
    const spawn = spawnTile(tet, who.seed)!;
    const r = go(atLobby(who, spawn), { kind: "sit", spot: { x: 3, y: 4 } }, at);
    const gone = walkGrid({ ...sceneLayout("scene.tet"), fixtures: [] }, registrySpecs);
    expect(revalidate({ ...r.motion, walk: null }, gone)!.rest).toEqual({ kind: "seat" });
  });
});

describe("revalidate with a moved xì dách set (GAM-16)", () => {
  const set = (x: number) =>
    walkGrid(
      {
        w: 12,
        h: 8,
        floors: [],
        seats: [],
        fixtures: [{ id: "x", sprite: "table.xidach.large", x, y: 0, rotation: 0 }],
      },
      registrySpecs,
    );

  it("a chair with another number on the tile is not kept", () => {
    const sitting = (chair: number): Motion => ({
      ...atLobby({ seed: "m1", look: null }, { x: 0, y: 7 }),
      rest: { kind: "sit", tile: { x: 4, y: 0 }, dir: "s", chair },
    });
    // At x = 1 the tile (4, 0) is chair 0; two tiles further right it is chair 1.
    expect(revalidate(sitting(0), set(1))!.rest).toMatchObject({ kind: "sit", chair: 0 });
    expect(revalidate(sitting(0), set(3))!.rest).toEqual({ kind: "seat" });
  });
});
