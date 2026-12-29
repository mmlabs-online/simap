import { describe, expect, it } from "vitest";
import { registrySpecs } from "@/lib/sprites/item-spec";
import type { RoomLayout } from "./layout";
import { atLobby, atSeat, moveTo, type Motion } from "./move";
import { OVERLAP_DX, isAsleep, nextSince, petKey } from "./pet";
import {
  NO_PET_RESTS,
  offSeatRests,
  offSeatSleepers,
  petFrame,
  petRestFrame,
  petRestOf,
  petRestTile,
  petTileAt,
  restingPets,
  type PetOwner,
  type PetRests,
} from "./pet-follow";
import { seatPetRests } from "./placement";
import {
  MAX_WALK_MS,
  STEP_MS,
  TRANSITION_MS,
  seatRestTile,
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

  it("behind blocked or outside the room: the left, then the right tile; all three blocked: overlap", () => {
    // GAME-041 interim was { x: 4, y: 3, dx: 8 } and { x: 8, y: 1, dx: 8 } (owner tile + OVERLAP_DX).
    expect(petRestTile(stand(4, 3, "s"), grid, rests)).toEqual({ x: 5, y: 3, dx: 0 });
    expect(petRestTile(stand(8, 1, "w"), grid, rests)).toEqual({ x: 8, y: 2, dx: 0 });
    const boxed = { w: 3, h: 3, free: new Uint8Array(9) };
    expect(petRestTile(stand(1, 1, "s"), boxed, undefined)).toEqual({
      x: 1,
      y: 1,
      dx: OVERLAP_DX.s,
    });
  });

  it("sit: the OQ-253 order around the spot", () => {
    // GAME-041 interim was { x: 6, y: 3, dx: 8 }; the left tile (7,3) is the other sofa spot, so the right tile wins.
    const m: Motion = {
      ...atSeat("a", who),
      rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "s" },
    };
    expect(petRestTile(m, grid, rests)).toEqual({ x: 5, y: 3, dx: 0 });
  });

  it("seat: rests[seatId]; missing: null; no pet: null", () => {
    expect(petRestTile(atSeat("a", who), grid, rests)).toEqual({ x: 3, y: 2, dx: 0 });
    expect(petRestTile(atSeat("a", who), grid, {})).toBeNull();
    expect(petRestTile(atSeat("a", { seed: "m1", look: null }), grid, rests)).toBeNull();
  });

  it("petRestFrame: a static sit frame facing the owner; none at the seat", () => {
    const m = stand(7, 1, "e");
    const rest = offSeatRests([m], grid, rests)[who.seed];
    expect(petRestFrame(atSeat("a", who), rest)).toBeNull();
    expect(petRestFrame(m, undefined)).toBeNull();
    expect(petRestFrame(m, rest)).toMatchObject({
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

describe("offSeatRests (GAME-041.1)", () => {
  const open = (w: number, h: number, blocked: [number, number][] = []) => {
    const free = new Uint8Array(w * h).fill(1);
    for (const [x, y] of blocked) free[y * w + x] = 0;
    return { w, h, free };
  };
  const owner = (
    seed: string,
    rest: PetOwner["rest"],
    prefix: string | null = "pet.shiba",
  ): PetOwner => ({ who: { seed, look: null, ...(prefix ? { pet: prefix } : {}) }, rest });
  const st = (x: number, y: number, dir: "n" | "s" | "e" | "w") =>
    ({ kind: "stand", tile: { x, y }, dir }) as const;
  const sit = (x: number, y: number, dir: "n" | "s" | "e" | "w") =>
    ({ kind: "sit", tile: { x, y }, dir }) as const;
  const at = (r: Record<string, { tileX: number; tileY: number; dx: number }>, id: string) => [
    r[id].tileX,
    r[id].tileY,
    r[id].dx,
  ];

  it("standing: behind first; behind blocked -> left; left blocked -> right; all blocked -> overlap (4 facings)", () => {
    // behind, left, right per facing, then the overlap offset
    const cases = {
      s: { behind: [5, 4], left: [6, 5], right: [4, 5] },
      n: { behind: [5, 6], left: [4, 5], right: [6, 5] },
      e: { behind: [4, 5], left: [5, 4], right: [5, 6] },
      w: { behind: [6, 5], left: [5, 6], right: [5, 4] },
    } as const;
    for (const d of ["s", "n", "e", "w"] as const) {
      const c = cases[d];
      const o = [owner("m1", st(5, 5, d))];
      expect(at(offSeatRests(o, open(11, 11), {}), "m1")).toEqual([...c.behind, 0]);
      expect(at(offSeatRests(o, open(11, 11, [[...c.behind]]), {}), "m1")).toEqual([...c.left, 0]);
      expect(at(offSeatRests(o, open(11, 11, [[...c.behind], [...c.left]]), {}), "m1")).toEqual([
        ...c.right,
        0,
      ]);
      expect(
        at(offSeatRests(o, open(11, 11, [[...c.behind], [...c.left], [...c.right]]), {}), "m1"),
      ).toEqual([5, 5, OVERLAP_DX[d]]);
    }
  });

  it("seat rest tiles are reserved; the seat rests object is not mutated", () => {
    const seatRests: PetRests = {
      a: {
        seatId: "a",
        memberId: "z",
        prefix: pet,
        x: 1,
        y: 1,
        dir: "s",
        tileX: 5,
        tileY: 4,
        dx: 0,
      },
    };
    const before = JSON.stringify(seatRests);
    const r = offSeatRests([owner("m1", st(5, 5, "s"))], open(11, 11), seatRests);
    expect(at(r, "m1")).toEqual([6, 5, 0]);
    expect(JSON.stringify(seatRests)).toBe(before);
  });

  it("a flier's seat rest is not reserved; a flier owner off seat takes no tile", () => {
    const fr = {
      s1: {
        seatId: "s1",
        memberId: "m0",
        prefix: "pet.butterfly",
        x: 3,
        y: 3,
        dir: "s",
        tileX: 3,
        tileY: 3,
        dx: 0,
      },
    } as const;
    const seatRests = { s1: { ...fr.s1, tileX: 4, tileY: 4 } };
    const out = offSeatRests([owner("m9", st(4, 3, "n"))], open(10, 10), seatRests);
    // Behind (4,4) is the flier seat rest's tile: not reserved, so the standing pet takes it.
    expect(at(out, "m9")).toEqual([4, 4, 0]);
    const shiba = { s1: { ...seatRests.s1, prefix: "pet.shiba" } };
    expect(at(offSeatRests([owner("m9", st(4, 3, "n"))], open(10, 10), shiba), "m9")).not.toEqual([
      4, 4, 0,
    ]);
    const f = offSeatRests([owner("m8", st(4, 3, "n"), "pet.butterfly")], open(10, 10), {});
    expect(at(f, "m8")).toEqual([4, 3, 0]);
  });

  it("an overlap seat rest (dx != 0) reserves nothing", () => {
    const seatRests: PetRests = {
      a: {
        seatId: "a",
        memberId: "z",
        prefix: pet,
        x: 5,
        y: 4,
        dir: "s",
        tileX: 5,
        tileY: 4,
        dx: 8,
      },
    };
    expect(at(offSeatRests([owner("m1", st(5, 5, "s"))], open(11, 11), seatRests), "m1")).toEqual([
      5, 4, 0,
    ]);
  });

  it("two owners with the same first candidate: the lower id wins; shuffled input gives the same result", () => {
    // Both stand facing s on one tile column apart: m1 at (5,5) and m2 at (5,6) -> m2's behind is m1's tile (taken).
    // Two owners facing each other share the candidate (5,5)? Use e/w: (4,5) facing e and (6,5) facing w share (5,5) as behind.
    const a = owner("m2", st(4, 5, "w"));
    const b = owner("m1", st(6, 5, "e"));
    const g = open(11, 11);
    const r1 = offSeatRests([a, b], g, {});
    const r2 = offSeatRests([b, a], g, {});
    expect(r1).toEqual(r2);
    expect(at(r1, "m1")).toEqual([5, 5, 0]);
    expect(at(r1, "m2")).not.toEqual([5, 5, 0]);
    expect(at(r1, "m2")).toEqual([4, 6, 0]);
  });

  it("owner tiles count as taken: a pet never sits on another off-seat owner's tile", () => {
    const r = offSeatRests(
      [owner("m1", st(5, 5, "s")), owner("m2", st(5, 4, "n"))],
      open(11, 11),
      {},
    );
    expect(at(r, "m1")).not.toEqual([5, 4, 0]);
    expect(at(r, "m2")).not.toEqual([5, 5, 0]);
  });

  it("no two non-overlap pets share a tile, and none is on a reserved tile (seeded fuzz)", () => {
    let seed = 12345;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const dirs = ["n", "s", "e", "w"] as const;
    for (let i = 0; i < 200; i++) {
      const blocked: [number, number][] = Array.from({ length: rnd(12) }, () => [rnd(6), rnd(6)]);
      const g = open(6, 6, blocked);
      const owners = Array.from({ length: 1 + rnd(8) }, (_, k) =>
        owner(`m${k}`, (rnd(2) ? st : sit)(rnd(6), rnd(6), dirs[rnd(4)])),
      );
      const seatRests: PetRests = Object.fromEntries(
        Array.from({ length: rnd(4) }, (_, k) => [
          `s${k}`,
          {
            seatId: `s${k}`,
            memberId: `z${k}`,
            prefix: pet,
            x: 0,
            y: 0,
            dir: "s" as const,
            tileX: rnd(6),
            tileY: rnd(6),
            dx: 0,
          },
        ]),
      );
      const reserved = new Set(Object.values(seatRests).map((r) => `${r.tileX},${r.tileY}`));
      const r = offSeatRests(owners, g, seatRests);
      const seen = new Set<string>();
      for (const p of Object.values(r)) {
        if (p.dx !== 0) continue;
        const k = `${p.tileX},${p.tileY}`;
        expect(seen.has(k)).toBe(false);
        expect(reserved.has(k)).toBe(false);
        seen.add(k);
      }
    }
  });

  describe("sofas and public chairs", () => {
    const room = (fixtures: RoomLayout["fixtures"]) =>
      walkGrid({ w: 10, h: 6, floors: [], seats: [], fixtures }, registrySpecs);
    const sofa = (id: string, x: number, y: number) => ({
      id,
      sprite: "sofa",
      x,
      y,
      rotation: 0 as const,
    });

    it("sofa end spots: (6,3) -> (5,3), (7,3) -> (8,3)", () => {
      const g = room([sofa("s", 6, 3)]);
      const r = offSeatRests([owner("m1", sit(6, 3, "s")), owner("m2", sit(7, 3, "s"))], g, {});
      expect(at(r, "m1")).toEqual([5, 3, 0]);
      expect(at(r, "m2")).toEqual([8, 3, 0]);
    });

    it("sofa middle spot with a wall behind: overlap with OVERLAP_DX.s", () => {
      const g = room([sofa("a", 2, 3), sofa("b", 4, 3), sofa("c", 2, 2), sofa("d", 4, 2)]);
      const r = offSeatRests([owner("m1", sit(3, 3, "s"))], g, {});
      expect(at(r, "m1")).toEqual([3, 3, OVERLAP_DX.s]);
    });

    it("1-deep sofa with a free tile behind: an inner spot takes the behind tile (literal OQ-253)", () => {
      const g = room([sofa("a", 2, 3), sofa("b", 4, 3)]);
      expect(at(offSeatRests([owner("m1", sit(3, 3, "s"))], g, {}), "m1")).toEqual([3, 2, 0]);
    });

    it("public chair facing e: left = north tile, then south, then west (behind)", () => {
      const o = [owner("m1", sit(5, 5, "e"))];
      expect(at(offSeatRests(o, open(11, 11), {}), "m1")).toEqual([5, 4, 0]);
      expect(at(offSeatRests(o, open(11, 11, [[5, 4]]), {}), "m1")).toEqual([5, 6, 0]);
      expect(
        at(
          offSeatRests(
            o,
            open(11, 11, [
              [5, 4],
              [5, 6],
            ]),
            {},
          ),
          "m1",
        ),
      ).toEqual([4, 5, 0]);
    });
  });

  it("owners at the seat, or without a pet, are ignored; no owners: {}", () => {
    const g = open(11, 11);
    expect(offSeatRests([], g, {})).toEqual({});
    expect(offSeatRests([owner("m1", { kind: "seat" })], g, {})).toEqual({});
    expect(offSeatRests([owner("m1", st(5, 5, "s"), null)], g, {})).toEqual({});
  });

  it("keys: sit -> seatId spot:x,y, stand -> stand:x,y; memberId = who.seed; prefix = who.pet", () => {
    const r = offSeatRests(
      [owner("m1", sit(3, 3, "s")), owner("m2", st(7, 7, "s"), "pet.cat_orange")],
      open(11, 11),
      {},
    );
    expect(r.m1).toMatchObject({ seatId: "spot:3,3", memberId: "m1", prefix: "pet.shiba" });
    expect(r.m2).toMatchObject({ seatId: "stand:7,7", memberId: "m2", prefix: "pet.cat_orange" });
  });

  it("petRestTile with owners equals offSeatRests with m replacing its own entry; seat rest unchanged", () => {
    const g = open(11, 11);
    const others = [owner("m0", st(5, 5, "s"))];
    const m: Motion = { ...atSeat("a", { seed: "m1", look: null, pet }), rest: st(5, 6, "n") };
    const all = offSeatRests([...others, m, owner("m1", st(0, 0, "s"))].slice(0, 2), g, {});
    expect(petRestTile(m, g, {}, [...others, owner("m1", st(0, 0, "s"))])).toEqual({
      x: all.m1.tileX,
      y: all.m1.tileY,
      dx: all.m1.dx,
    });
    expect(petRestTile(atSeat("a", who), grid, rests, others)).toEqual({ x: 3, y: 2, dx: 0 });
  });
});

describe("offSeatSleepers and restingPets (GAME-041.1)", () => {
  const g = { w: 11, h: 11, free: new Uint8Array(121).fill(1) };
  const mot = (seed: string, rest: Motion["rest"], walkM: ActiveWalk | null = null): Motion => ({
    ...atSeat(seed, { seed, look: null, pet }),
    rest,
    walk: walkM,
  });

  it("only sit rests with walk === null; a standing owner, a walking owner and a seat rest give none", () => {
    const sitter = mot("m1", { kind: "sit", tile: { x: 3, y: 3 }, dir: "s" });
    const walking = mot("m2", { kind: "sit", tile: { x: 6, y: 6 }, dir: "s" }, mk(line(3)));
    const standing = mot("m3", { kind: "stand", tile: { x: 8, y: 8 }, dir: "s" });
    const seated = mot("m4", { kind: "seat" });
    const all = [sitter, walking, standing, seated];
    const off = offSeatRests(all, g, {});
    expect(offSeatSleepers(all, off).map((r) => r.memberId)).toEqual(["m1"]);
  });

  it("offSeatSleepers leaves fliers out", () => {
    const fm: Motion = {
      ...atSeat("m5", { seed: "m5", look: null, pet: "pet.butterfly" }),
      rest: { kind: "sit", tile: { x: 5, y: 5 }, dir: "s" },
      walk: null,
    };
    const off = offSeatRests([fm], g, {});
    expect(Object.keys(off)).toEqual(["m5"]);
    expect(offSeatSleepers([fm], off)).toEqual([]);
  });

  it("restingPets: idle off returns NO_PET_RESTS and drops sleepers; empty gives NO_PET_RESTS; else seat pets then sleepers", () => {
    const seatPet = Object.values(rests)[0];
    const sleeper = { ...seatPet, seatId: "spot:3,3", memberId: "m1" };
    expect(restingPets(undefined, [sleeper])).toBe(NO_PET_RESTS);
    expect(restingPets([], [])).toBe(NO_PET_RESTS);
    expect(restingPets([seatPet], [])).toEqual([seatPet]);
    expect(restingPets([seatPet], [sleeper])).toEqual([seatPet, sleeper]);
  });

  it("sleep timeline: the timer starts when drawn seated, wakes on stand-up and restarts on sitting again", () => {
    const sitter = mot("m1", { kind: "sit", tile: { x: 3, y: 3 }, dir: "s" });
    const keys = (ms: Motion[]) =>
      offSeatSleepers(ms, offSeatRests(ms, g, {})).map((r) => petKey(r.seatId, r.memberId));
    let since = nextSince(new Map(), keys([sitter]), 1000);
    const probe = (now: number) => isAsleep(since, { seatId: "spot:3,3", memberId: "m1" }, now);
    expect(probe(1000 + 59_999)).toBe(false);
    expect(probe(1000 + 60_000)).toBe(true);
    since = nextSince(since, keys([{ ...sitter, walk: mk(line(3)) }]), 70_000);
    expect(probe(70_001)).toBe(false);
    since = nextSince(since, keys([sitter]), 80_000);
    expect(probe(80_000 + 59_999)).toBe(false);
    expect(probe(80_000 + 60_000)).toBe(true);
  });
});

describe("SIM-248 lobby home pet rest", () => {
  const spawn = { x: 3, y: 3 };
  const home = atLobby(who, spawn);
  const standAtSpawn: Motion = { ...home, rest: { kind: "stand", tile: spawn, dir: "s" } };

  it("SIM-248 petRestOf: a lobby character at home stands on its spawn facing s; seat home and off-home rests unchanged", () => {
    expect(petRestOf(home)).toEqual({ kind: "stand", tile: spawn, dir: "s" });
    const seated = atSeat("a", who);
    expect(petRestOf(seated)).toBe(seated.rest);
    const away: Motion = { ...home, rest: { kind: "sit", tile: { x: 6, y: 3 }, dir: "w" } };
    expect(petRestOf(away)).toBe(away.rest);
    expect(petRestOf({ who, rest: { kind: "seat" } })).toEqual({ kind: "seat" });
  });

  it("SIM-248 offSeatRests places a lobby home owner's pet like a standing owner at its spawn", () => {
    const got = offSeatRests([home], grid, rests);
    expect(got).toEqual(offSeatRests([standAtSpawn], grid, rests));
    expect(Object.keys(got)).toEqual(["m1"]);
  });

  it("SIM-248 petRestTile and petRestFrame: non-null for a lobby home owner with a pet (sit, dir s); null without a pet; a seated owner still uses its seat rest", () => {
    const tile = petRestTile(home, grid, rests);
    expect(tile).not.toBeNull();
    const off = offSeatRests([home], grid, rests);
    expect(petRestFrame(home, off.m1)).toMatchObject({ pose: { anim: "sit", dir: "s" } });
    const bare = atLobby({ seed: "m1", look: null }, spawn);
    expect(petRestTile(bare, grid, rests)).toBeNull();
    expect(petRestFrame(bare, undefined)).toBeNull();
    expect(petRestTile(atSeat("a", who), grid, rests)).toEqual(seatRestTile(rests, "a"));
    expect(petRestFrame(atSeat("a", who), off.m1)).toBeNull();
  });

  it("SIM-248 offSeatSleepers never returns a lobby home owner's pet", () => {
    const off = offSeatRests([home], grid, rests);
    expect(offSeatSleepers([home], off)).toEqual([]);
  });
});

describe("pet on a standing spot (SIM-298)", () => {
  const sceneGrid = (sprite: string) =>
    walkGrid(
      {
        w: 10,
        h: 8,
        floors: [],
        seats: [],
        fixtures: [{ id: "t", sprite, x: 3, y: 3, rotation: 0 }],
      },
      registrySpecs,
    );
  const g = sceneGrid("scene.tet");
  const c = { grid: g, now: T, reduced: false, transition: true };
  const spot = { x: 4, y: 4 };
  const walking = moveTo(atLobby(who, { x: 1, y: 6 }), { kind: "sit", spot }, c).motion;
  const there: Motion = { ...walking, walk: null };

  it("sits at its owner's feet, in front, on no tile of its own, and never sleeps", () => {
    const rests = offSeatRests([there], g, undefined);
    expect(rests.m1).toMatchObject({ tileX: 4, tileY: 4, dx: 8, front: true });
    expect(petRestFrame(there, rests.m1)).toMatchObject({ x: 4, y: 4, dx: 8, front: true });
    expect(offSeatSleepers([there], rests)).toEqual([]);
    // a standing neighbour's pet is allocated as if this one were not there
    const other: Motion = {
      ...atLobby({ seed: "m2", look: null, pet }, { x: 1, y: 6 }),
      rest: { kind: "stand", tile: { x: 6, y: 5 }, dir: "s" },
    };
    expect(offSeatRests([there, other], g, undefined).m2).toEqual(
      offSeatRests([other], g, undefined).m2,
    );
  });

  it("the walk ends on that rest without a jump, sorting in front on the last step only", () => {
    const w = walking.walk!;
    expectContinuous(w);
    expect(petFrame(w, w.t0 + w.duration)).toMatchObject({ x: 4, y: 4, dx: 8, front: true });
    expect(petFrame(w, w.t0)!.front).toBeUndefined();
  });

  it("on the bench the sitter's pet is as before", () => {
    const bench = sceneGrid("scene.tet.bench");
    const m = moveTo(atLobby(who, { x: 1, y: 6 }), { kind: "sit", spot }, { ...c, grid: bench });
    const sitting = { ...m.motion, walk: null };
    const rest = offSeatRests([sitting], bench, undefined).m1;
    expect(rest.front).toBeUndefined();
    expect(offSeatSleepers([sitting], { m1: rest })).toEqual([rest]);
  });
});
