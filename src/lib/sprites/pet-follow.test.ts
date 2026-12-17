import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "./layout";
import { atSeat, type Motion } from "./move";
import { OVERLAP_DX } from "./pet";
import { petFrame, petRestFrame, petRestTile, petTileAt, type PetRests } from "./pet-follow";
import { seatPetRests } from "./placement";
import {
  MAX_WALK_MS,
  STEP_MS,
  TRANSITION_MS,
  stampPet,
  walkFrame,
  walkProgress,
  type ActiveWalk,
  type Who,
} from "./walk";
import { walkGrid, type Tile } from "./walk-path";

const pet = "pet.cat_orange";
const who: Who = { seed: "m1", look: null, pet };
const T = 5000;

const line = (n: number, y = 0): Tile[] => Array.from({ length: n }, (_, x) => ({ x, y }));

/** A walk like `build` makes it: `cap` is the 4.3 s presence cap; the pet fields come from `stampPet`. */
function mk(
  path: Tile[],
  o: {
    from?: { x: number; y: number; dx?: number } | null;
    to?: { x: number; y: number; dx?: number } | null;
    mode?: ActiveWalk["mode"];
    lead?: number;
    tail?: number;
    cap?: boolean;
    sit?: boolean;
  } = {},
): ActiveWalk {
  const raw = STEP_MS * (path.length - 1);
  const walkMs = o.cap ? Math.min(MAX_WALK_MS, raw) : raw;
  const lead = o.lead ?? 0;
  const tail = o.tail ?? 0;
  const w: ActiveWalk = {
    id: "w",
    seed: "m1",
    kind: "walk",
    mode: o.mode ?? "move",
    who,
    path,
    t0: T,
    duration: lead + walkMs + tail,
    leadMs: lead,
    tailMs: tail,
    startPose: lead > 0 ? { anim: "sit", dir: "n", frame: 0 } : null,
    endPose: o.sit || tail > 0 ? { anim: "sit", dir: "n", frame: 0 } : null,
    hideSeat: null,
  };
  return stampPet(w, o.from === undefined ? path[0] : o.from, o.to);
}

/** The pet's path as the plan defines it. */
const petPath = (w: ActiveWalk, bridge: Tile[]): Tile[] => [
  w.petFrom ?? w.path[0],
  ...w.path.slice(0, -1),
  ...bridge,
];

function sample(w: ActiveWalk, step = 16) {
  const out: { t: number; f: NonNullable<ReturnType<typeof petFrame>> }[] = [];
  for (let t = 0; t <= w.duration + step; t += step) {
    out.push({ t, f: petFrame(w, w.t0 + t)! });
  }
  return out;
}

function expectContinuous(w: ActiveWalk) {
  const segs = w.path.length - 1;
  const segMs = (w.duration - w.leadMs - w.tailMs - (w.petTailMs ?? 0)) / segs;
  const max = 16 / segMs + 1e-9;
  const s = sample(w);
  for (let i = 1; i < s.length; i++) {
    const d = Math.hypot(s[i].f.x - s[i - 1].f.x, s[i].f.y - s[i - 1].f.y);
    expect(d).toBeLessThanOrEqual(max);
  }
}

describe("petFrame", () => {
  it("one index behind: sampled every 16 ms, the pet is at index pos on [petFrom, ...path]", () => {
    const w = mk(line(7), { from: { x: 0, y: 0 } });
    const P = petPath(w, []);
    const segs = 6;
    for (const { t, f } of sample(w)) {
      const pos = Math.min(1, Math.max(0, t / (segs * STEP_MS))) * segs;
      const i = Math.min(Math.floor(pos), segs - 1);
      expect(f.x).toBeCloseTo(P[i].x + (P[i + 1].x - P[i].x) * (pos - i), 9);
      expect(f.y).toBeCloseTo(P[i].y + (P[i + 1].y - P[i].y) * (pos - i), 9);
      const owner = walkFrame(w, w.t0 + t);
      expect(f.x).toBeLessThanOrEqual(owner.x + 1e-9);
    }
    expectContinuous(w);
  });

  it("one index behind on a 4.3 s-capped presence walk", () => {
    const path = [...line(15), ...line(15, 1).reverse().slice(0, 4)]; // 19 tiles, a turn at the end
    const w = mk(path, { cap: true, from: path[0] });
    expect(w.duration).toBe(MAX_WALK_MS);
    const segs = path.length - 1;
    const P = petPath(w, []);
    for (const { t, f } of sample(w)) {
      const pos = Math.min(1, Math.max(0, t / MAX_WALK_MS)) * segs;
      const i = Math.min(Math.floor(pos), segs - 1);
      expect(f.x).toBeCloseTo(P[i].x + (P[i + 1].x - P[i].x) * (pos - i), 9);
      expect(f.y).toBeCloseTo(P[i].y + (P[i + 1].y - P[i].y) * (pos - i), 9);
    }
    expectContinuous(w);
  });

  describe("ends on its rest tile", () => {
    const end = (w: ActiveWalk) => petFrame(w, w.t0 + w.duration)!;
    it("stand end: bridge 0, on path[len-2], sitting", () => {
      const path = line(5);
      const w = mk(path, { to: path[3] });
      expect(w.petTailMs).toBe(0);
      expect(end(w)).toMatchObject({ x: 3, y: 0, dx: 0, alpha: 1, pose: { anim: "sit" } });
    });

    it("seat rest adjacent to path[len-2] (bridge 1)", () => {
      const w = mk(line(5), { to: { x: 3, y: 1 }, tail: TRANSITION_MS });
      expect(w.petTailMs).toBeCloseTo(STEP_MS);
      expect(end(w)).toMatchObject({ x: 3, y: 1, dx: 0 });
      expectContinuous(w);
    });

    it("seat rest two apart (bridge via the chair tile, 2)", () => {
      const w = mk(line(5), { to: { x: 5, y: 0 }, tail: TRANSITION_MS });
      expect(w.petTailMs).toBeCloseTo(2 * STEP_MS);
      expect(end(w)).toMatchObject({ x: 5, y: 0 });
      const mid = petFrame(w, w.t0 + w.duration - w.petTailMs! + STEP_MS)!;
      expect(mid).toMatchObject({ x: 4, y: 0 });
      expectContinuous(w);
    });

    it("overlap rest (bridge 1, dx eases 0 -> OVERLAP_DX)", () => {
      const w = mk(line(5), { to: { x: 4, y: 0, dx: OVERLAP_DX.n }, tail: TRANSITION_MS });
      expect(w.petTailMs).toBeCloseTo(STEP_MS);
      const half = petFrame(w, w.t0 + w.duration - w.petTailMs! / 2)!;
      expect(half.dx).toBeCloseTo(OVERLAP_DX.n / 2, 5);
      expect(end(w)).toMatchObject({ x: 4, y: 0, dx: OVERLAP_DX.n });
    });

    it("sit-spot end: overlap on the spot tile (Q7)", () => {
      const w = mk(line(4), { to: { x: 3, y: 0, dx: 8 }, sit: true });
      expect(end(w)).toMatchObject({ x: 3, y: 0, dx: 8 });
    });
  });

  it("walk-in enters behind: holds at the door for one segment, then trails", () => {
    const w = mk(line(6), { mode: "in", from: { x: 0, y: 0 } });
    for (let t = 0; t < STEP_MS; t += 16)
      expect(petFrame(w, w.t0 + t)).toMatchObject({ x: 0, y: 0 });
    const later = petFrame(w, w.t0 + 2 * STEP_MS)!;
    expect(later.x).toBeCloseTo(1, 9);
    expect(walkFrame(w, w.t0 + 2 * STEP_MS).x).toBeCloseTo(2, 9);
    expect(petFrame(w, w.t0)!.alpha).toBe(1);
  });

  it("walk-out leaves behind: starts at the seat rest, alpha 0 with the owner at done", () => {
    const path = line(5);
    const w = mk(path, { mode: "out", from: { x: 0, y: 1 }, to: null });
    expect(petFrame(w, w.t0)).toMatchObject({ x: 0, y: 1 });
    expect(petFrame(w, w.t0 + 100)!.alpha).toBe(1);
    expect(petFrame(w, w.t0 + w.duration)!.alpha).toBe(0);
    expect(walkFrame(w, w.t0 + w.duration).alpha).toBe(0);
    expectContinuous(w);
  });

  it("lead holds at petFrom; tail holds at path[len-2]; zero-length segment holds with walk frame 0", () => {
    const w = mk(line(5), { lead: TRANSITION_MS, tail: TRANSITION_MS, to: { x: 3, y: 0 } });
    const lead = petFrame(w, w.t0 + TRANSITION_MS - 1)!;
    expect(lead).toMatchObject({ x: 0, y: 0, pose: { anim: "walk", frame: 0 } });
    const tail = petFrame(w, w.t0 + w.duration - 1)!;
    expect(tail).toMatchObject({ x: 3, y: 0, pose: { anim: "walk", frame: 0 } });
    const zero = mk(line(4), { from: { x: 0, y: 0 } });
    expect(petFrame(zero, zero.t0 + 100)).toMatchObject({ pose: { anim: "walk", frame: 0 } });
  });

  it("frame = floor(pos*4 + .5) % 4 and dir = walkDir of the pet segment", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
    ];
    const w = mk(path, { from: { x: 0, y: 0 } });
    for (const { t, f } of sample(w, 37)) {
      if (t >= w.duration) continue;
      const pos = (t / w.duration) * 4;
      if (pos < 1) continue; // the first segment holds at the door
      expect(f.pose.frame).toBe(Math.floor(pos * 4 + 0.5) % 4);
    }
    expect(petFrame(w, w.t0 + 1.5 * STEP_MS)!.pose.dir).toBe("s");
    expect(petFrame(w, w.t0 + 3.5 * STEP_MS)!.pose.dir).toBe("e");
  });

  it("fade: at petFrom with the owner's alpha", () => {
    const fade: ActiveWalk = {
      ...mk(line(2)),
      kind: "fade",
      mode: "in",
      path: [{ x: 4, y: 2 }],
      duration: 250,
      endPose: { anim: "sit", dir: "n", frame: 0 },
      petFrom: { x: 3, y: 2, dx: 0 },
    };
    expect(petFrame(fade, fade.t0 + 125)).toMatchObject({ x: 3, y: 2, alpha: 0.5 });
    expect(petFrame({ ...fade, mode: "out" }, fade.t0 + 125)!.alpha).toBe(0.5);
    const { petFrom: _p, ...bare } = fade;
    expect(petFrame(bare, bare.t0)).toBeNull();
  });

  it("no who.pet: null", () => {
    const w = { ...mk(line(4)), who: { seed: "m1", look: null } };
    expect(petFrame(w, w.t0 + 10)).toBeNull();
  });
});

// Seat a: spot (4,2) facing n, sitting; its rest (3,2). Seat b: spot (1,4), rest (2,4).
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
const grid = walkGrid(layout, registrySpecs);
const rests: PetRests = seatPetRests(
  [
    { seatId: "a", memberId: "m1", prefix: pet, x: 4, y: 2, dir: "n" },
    { seatId: "b", memberId: "m2", prefix: pet, x: 1, y: 4, dir: "s" },
  ],
  grid,
);
const stand = (x: number, y: number, dir: "n" | "s" | "e" | "w"): Motion => ({
  ...atSeat("a", who),
  rest: { kind: "stand", tile: { x, y }, dir },
});

describe("petRestTile", () => {
  it("stand: the tile behind rest.dir", () => {
    expect(petRestTile(stand(7, 1, "s"), grid, rests)).toEqual({ x: 7, y: 0, dx: 0 });
    expect(petRestTile(stand(7, 1, "e"), grid, rests)).toEqual({ x: 6, y: 1, dx: 0 });
    expect(petRestTile(stand(7, 1, "n"), grid, rests)).toEqual({ x: 7, y: 2, dx: 0 });
    expect(petRestTile(stand(7, 1, "w"), grid, rests)).toEqual({ x: 8, y: 1, dx: 0 });
  });

  it("behind blocked or outside the room: owner tile + OVERLAP_DX", () => {
    expect(petRestTile(stand(4, 3, "s"), grid, rests)).toEqual({ x: 4, y: 3, dx: OVERLAP_DX.s });
    expect(petRestTile(stand(8, 1, "w"), grid, rests)).toEqual({ x: 8, y: 1, dx: OVERLAP_DX.w });
  });

  it("sit: spot tile + OVERLAP_DX", () => {
    const m: Motion = {
      ...atSeat("a", who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "s" },
    };
    expect(petRestTile(m, grid, rests)).toEqual({ x: 6, y: 3, dx: OVERLAP_DX.s });
  });

  it("seat: rests[seatId]; missing: null; no pet: null", () => {
    expect(petRestTile(atSeat("a", who), grid, rests)).toEqual({ x: 3, y: 2, dx: 0 });
    expect(petRestTile(atSeat("a", who), grid, {})).toBeNull();
    expect(petRestTile(atSeat("a", { seed: "m1", look: null }), grid, rests)).toBeNull();
  });

  it("petRestFrame: a static sit frame facing the owner; none at the seat", () => {
    expect(petRestFrame(atSeat("a", who), grid)).toBeNull();
    expect(petRestFrame(stand(7, 1, "e"), grid)).toMatchObject({
      x: 6,
      y: 1,
      pose: { anim: "sit", dir: "e" },
    });
  });
});

describe("petTileAt", () => {
  const w = mk(line(6), { lead: TRANSITION_MS, tail: TRANSITION_MS, to: { x: 5, y: 1 } });
  const m: Motion = { ...atSeat("a", who), walk: w };
  const at = (ms: number) => petTileAt(m, w.t0 + ms, grid, rests);

  it("lead -> petFrom; walk segment i -> node i; tail -> path[len-2]; petTail -> nearer bridge node", () => {
    expect(at(10)).toMatchObject({ x: 0, y: 0 });
    expect(at(TRANSITION_MS + 2.5 * STEP_MS)).toMatchObject({ x: 1, y: 0 });
    const walked = TRANSITION_MS + 5 * STEP_MS;
    expect(at(walked + 10)).toMatchObject({ x: 4, y: 0 });
    const tail = walked + TRANSITION_MS;
    expect(w.petTailMs).toBeCloseTo(2 * STEP_MS);
    expect(at(tail + 0.2 * STEP_MS)).toMatchObject({ x: 4, y: 0 });
    expect(at(tail + 0.8 * STEP_MS)).toMatchObject({ x: 5, y: 0 });
  });

  it("done or no walk -> petRestTile", () => {
    expect(at(w.duration)).toEqual(petRestTile(m, grid, rests));
    expect(petTileAt({ ...m, walk: null }, T, grid, rests)).toEqual({ x: 3, y: 2, dx: 0 });
    expect(petTileAt({ ...m, who: { seed: "m1", look: null } }, T, grid, rests)).toBeNull();
  });

  it("walk-phase progress is exact: the tile of the pet's segment start", () => {
    const p = walkProgress(w, w.t0 + TRANSITION_MS + 3.2 * STEP_MS);
    expect(p.i).toBe(3);
  });
});
