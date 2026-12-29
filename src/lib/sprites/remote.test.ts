import { describe, expect, it } from "vitest";
import { registrySpecs } from "./item-spec";
import type { RoomLayout } from "./layout";
import { spawnTile } from "@/lib/presence/spawn";
import { atLobby, atSeat, type Motion } from "./move";
import {
  positionsByMember,
  presenceRemote,
  reconcile,
  remoteHiddenSeats,
  remoteWalking,
  revalidateRemote,
  settleRemote,
  skipRemote,
} from "./remote";
import { petFrame, petRestTile } from "./pet-follow";
import { seatPetRests } from "./placement";
import { MAX_WALKERS, STEP_MS } from "./walk";
import { findPath, walkGrid } from "./walk-path";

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
  seats: [desk("a", 4, 1), desk("b", 1, 3), desk("c", 6, 3)],
  fixtures: [
    { id: "d", sprite: "door", x: 0, y: 0, rotation: 0 },
    { id: "s", sprite: "sofa", x: 7, y: 1, rotation: 0 },
  ],
};
const grid = walkGrid(layout, registrySpecs);
const whos: Record<string, { seed: string; look: null }> = {
  a: { seed: "ma", look: null },
  b: { seed: "mb", look: null },
  c: { seed: "mc", look: null },
};
const ctx = (over: Partial<Parameters<typeof reconcile>[2]> = {}) => ({
  grid,
  now: 1000,
  reduced: false,
  transition: false,
  busy: 0,
  ...over,
});
const rosterOf = (ws: Record<string, { seed: string; look: null }>, seats = Object.keys(ws)) =>
  new Map(seats.map((seatId) => [ws[seatId].seed, { seatId, who: ws[seatId] }]));
const roster = rosterOf(whos);
const run = (
  targets: Record<string, { x: number; y: number; sit: boolean }>,
  prev: Map<string, Motion> = new Map(),
  c = ctx(),
) => reconcile(prev, { targets, roster }, c);
const sofa = Object.values(grid.sitSpots)[0];

describe("positionsByMember", () => {
  const members = [{ memberId: "m1" }, { memberId: "m2" }, { memberId: "m3" }];
  const pos = (memberId: string, x: number) => ({ memberId, x, y: 2, sit: false });
  it("keyed by member id; the own member and members not listed are left out", () => {
    expect(positionsByMember([pos("m1", 1), pos("m2", 2), pos("m9", 3)], members, "m2")).toEqual({
      m1: { x: 1, y: 2, sit: false },
    });
    expect(positionsByMember([], members, null)).toEqual({});
  });
  it("a seatless member is kept (no seat needed)", () => {
    expect(positionsByMember([pos("m3", 4)], members, "m1")).toEqual({
      m3: { x: 4, y: 2, sit: false },
    });
  });
});

describe("reconcile", () => {
  it("a new stand target walks from the seat spot along findPath, rest stand at the tile", () => {
    const m = run({ ma: { x: 5, y: 3, sit: false } }).get("ma")!;
    const spot = grid.spots.a;
    const path = findPath(
      { w: grid.w, h: grid.h, blocked: grid.free.map((f) => (f ? 0 : 1)) as Uint8Array },
      [spot],
      { x: 5, y: 3 },
    )!;
    expect(m.walk!.path).toEqual(path);
    expect(m.walk!.duration).toBe((path.length - 1) * STEP_MS);
    expect(m.rest).toMatchObject({ kind: "stand", tile: { x: 5, y: 3 } });
    expect(m.walk!.hideSeat).toBeNull();
  });

  it("sit: true ends in the sit spot's pose and rest sit with its dir", () => {
    const m = run({ ma: { x: sofa.x, y: sofa.y, sit: true } }).get("ma")!;
    expect(m.rest).toMatchObject({ kind: "sit", tile: { x: sofa.x, y: sofa.y }, dir: sofa.dir });
    expect(m.walk!.endPose).toMatchObject({ anim: "sit", dir: sofa.dir });
  });

  it("an unchanged target returns the same Motion object", () => {
    const t = { ma: { x: 5, y: 3, sit: false } };
    const first = run(t);
    expect(run(t, first, ctx({ now: 1100 })).get("ma")).toBe(first.get("ma"));
  });

  it("a new target mid-walk re-routes from the tile being entered", () => {
    const first = run({ ma: { x: 5, y: 3, sit: false } });
    const m0 = first.get("ma")!;
    const now = 1000 + STEP_MS * 1.5;
    const m1 = run({ ma: { x: 3, y: 2, sit: false } }, first, ctx({ now })).get("ma")!;
    const entered = m0.walk!.path[2];
    expect(m1.walk!.path[0]).toEqual(m0.walk!.path[1]);
    expect(m1.walk!.path[1]).toEqual(entered);
    expect(m1.rest).toMatchObject({ kind: "stand", tile: { x: 3, y: 2 } });
  });

  it("a cleared target removes the motion (no walk back)", () => {
    const first = run({ ma: { x: 5, y: 3, sit: false } });
    expect(run({}, first).size).toBe(0);
  });

  it("a member not in the roster is dropped", () => {
    const first = run({ ma: { x: 5, y: 3, sit: false }, mb: { x: 5, y: 2, sit: false } });
    const out = reconcile(
      first,
      {
        targets: { ma: { x: 5, y: 3, sit: false }, mb: { x: 5, y: 2, sit: false } },
        roster: rosterOf(whos, ["a"]),
      },
      ctx(),
    );
    expect([...out.keys()]).toEqual(["ma"]);
    const none = reconcile(
      first,
      { targets: { ma: { x: 5, y: 3, sit: false } }, roster: new Map() },
      ctx(),
    );
    expect(none.size).toBe(0);
  });

  it("reconcile: motions keyed by member id; a member whose seat changed keeps the same key and motion", () => {
    const t = { ma: { x: 5, y: 3, sit: false } };
    const first = run(t);
    const moved = new Map([["ma", { seatId: "c", who: whos.a }]]);
    const out = reconcile(first, { targets: t, roster: moved }, ctx({ now: 1100 }));
    expect([...out.keys()]).toEqual(["ma"]);
    expect(out.get("ma")).toBe(first.get("ma"));
  });

  it("reduced: rest at the target, walk null", () => {
    const m = run({ ma: { x: 5, y: 3, sit: false } }, new Map(), ctx({ reduced: true })).get("ma")!;
    expect(m.walk).toBeNull();
    expect(m.rest).toMatchObject({ kind: "stand", tile: { x: 5, y: 3 } });
  });

  it("an invalid target (blocked, another seat, out of bounds) goes back to the seat", () => {
    const t = (x: number, y: number) => ({ ma: { x, y, sit: false } });
    expect(run(t(grid.spots.b.x, grid.spots.b.y)).size).toBe(0);
    expect(run(t(50, 50)).size).toBe(0);
    expect(run({ ma: { x: 5, y: 3, sit: true } }).size).toBe(0);
  });

  it("an unreachable target snaps to the tile (no walk) when its kind matches, else is dropped", () => {
    const wall = (c: { x: number; y: number }) => {
      const free = Uint8Array.from(grid.free);
      for (const [dx, dy] of [
        [0, -1],
        [-1, 0],
        [1, 0],
        [0, 1],
      ])
        free[(c.y + dy) * grid.w + c.x + dx] = 0;
      return { ...grid, free };
    };
    const tile = { x: 5, y: 3 };
    const freeCtx = ctx({ grid: wall(tile) });
    const stand = run({ ma: { ...tile, sit: false } }, new Map(), freeCtx).get("ma")!;
    expect(stand.walk).toBeNull();
    expect(stand.rest).toMatchObject({ kind: "stand", tile });
    expect(run({ ma: { ...tile, sit: true } }, new Map(), freeCtx).size).toBe(0);

    const spot = { x: sofa.x, y: sofa.y };
    const sitCtx = ctx({ grid: wall(spot) });
    const sat = run({ ma: { ...spot, sit: true } }, new Map(), sitCtx).get("ma")!;
    expect(sat.walk).toBeNull();
    expect(sat.rest).toMatchObject({ kind: "sit", tile: spot, dir: sofa.dir });
    expect(run({ ma: { ...spot, sit: false } }, new Map(), sitCtx).size).toBe(0);
  });

  it("cap: busy 6 and 3 new walks give 2 walks, the third snaps; a re-route does not use a new slot", () => {
    const t = {
      ma: { x: 5, y: 3, sit: false },
      mb: { x: 3, y: 2, sit: false },
      mc: { x: 5, y: 2, sit: false },
    };
    const out = run(t, new Map(), ctx({ busy: MAX_WALKERS - 2 }));
    expect([...out.values()].filter((m) => m.walk).length).toBe(2);
    expect(out.get("mc")!.walk).toBeNull();
    expect(out.get("mc")!.rest).toMatchObject({ kind: "stand", tile: { x: 5, y: 2 } });
    const full = run({ ma: { x: 5, y: 3, sit: false } }, new Map(), ctx({ busy: MAX_WALKERS - 1 }));
    const re = run({ ma: { x: 3, y: 2, sit: false } }, full, ctx({ busy: MAX_WALKERS - 1 }));
    expect(re.get("ma")!.walk).not.toBeNull();
  });
});

describe("remote helpers", () => {
  const first = () => run({ ma: { x: 5, y: 3, sit: false } });
  it("settleRemote keeps the rest of a done walk; hidden seats and walking follow the map", () => {
    const m = first();
    const w = m.get("ma")!.walk!;
    expect(remoteWalking(m)).toBe(true);
    expect(settleRemote(m, ctx({ now: w.t0 + 100 })).get("ma")!.walk).not.toBeNull();
    const done = settleRemote(m, ctx({ now: w.t0 + w.duration }));
    expect(done.get("ma")!.walk).toBeNull();
    expect(done.get("ma")!.rest.kind).toBe("stand");
    expect(remoteWalking(done)).toBe(false);
    expect(remoteHiddenSeats(done)).toEqual(["a"]);
  });
  it("skipRemote ends all walks keeping the rest", () => {
    const s = skipRemote(first());
    expect(s.get("ma")!.walk).toBeNull();
    expect(s.get("ma")!.rest.kind).toBe("stand");
  });
  it("revalidateRemote sends an invalid rest back to the seat", () => {
    const m = new Map([
      [
        "ma",
        {
          ...atSeat("a", whos.a),
          rest: { kind: "stand" as const, tile: { x: 4, y: 1 }, dir: "s" as const },
        },
      ],
    ]);
    expect(revalidateRemote(m, grid).size).toBe(0);
    expect(revalidateRemote(skipRemote(first()), grid).size).toBe(1);
  });
});

describe("presenceRemote (GAME-035)", () => {
  const standing = () => {
    const first = run({ ma: { x: 5, y: 3, sit: false } });
    return new Map(settleRemote(first, { grid, now: 100_000, reduced: false, transition: false }));
  };
  const out = { kind: "out", seat: "a", who: whos.a } as const;
  const at = (over: Partial<ReturnType<typeof ctx>> = {}) => ctx({ now: 100_000, ...over });

  it("presenceRemote walks an away member out from the standing tile", () => {
    const m0 = standing();
    expect(m0.get("ma")!.walk).toBeNull();
    const m = presenceRemote(m0, [out], at()).get("ma")!;
    expect(m.walk!.mode).toBe("out");
    expect(m.walk!.path[0]).toEqual({ x: 5, y: 3 });
    expect(grid.entries).toContainEqual(m.walk!.path.at(-1));
  });

  it("presenceRemote: a move intent keeps the motion under the member id (was: re-keyed to the new seat)", () => {
    const m0 = standing();
    const r = presenceRemote(m0, [{ kind: "move", from: "a", to: "b", who: whos.a }], at());
    expect([...r.keys()]).toEqual(["ma"]);
    const m = r.get("ma")!;
    expect(m.seatId).toBe("b");
    expect(m.walk!.path[0]).toEqual({ x: 5, y: 3 });
    expect(m.walk!.hideSeat).toBe("b");
  });

  it("presenceRemote with reduced motion or no walker slot removes the out motion", () => {
    expect(presenceRemote(standing(), [out], at({ reduced: true })).size).toBe(0);
    expect(presenceRemote(standing(), [out], at({ busy: MAX_WALKERS })).size).toBe(0);
  });

  it("reconcile carries a running out-walk of a member who left presence", () => {
    const walking = presenceRemote(standing(), [out], at());
    const r = reconcile(
      walking,
      { targets: {}, roster: rosterOf(whos, ["b", "c"]) },
      at({ now: 100_100 }),
    );
    expect(r.get("ma")).toBe(walking.get("ma"));
  });

  it("settleRemote removes a finished out-walk", () => {
    const walking = presenceRemote(standing(), [out], at());
    const w = walking.get("ma")!.walk!;
    const done = settleRemote(walking, {
      grid,
      now: w.t0 + w.duration + 1,
      reduced: false,
      transition: false,
    });
    expect(done.size).toBe(0);
  });

  it("reconcile still drops a present member with no target (jump to seat)", () => {
    const r = reconcile(standing(), { targets: {}, roster }, at({ now: 100_100 }));
    expect(r.size).toBe(0);
  });
});

describe("remote pets (GAME-041)", () => {
  const pet = "pet.cat_orange";
  const pwhos: Record<string, { seed: string; look: null; pet: string }> = {
    a: { ...whos.a, pet },
    b: { ...whos.b, pet },
    c: { ...whos.c, pet },
  };
  const rests = seatPetRests(
    [
      { seatId: "a", memberId: "ma", prefix: pet, x: 4, y: 2, dir: "n" },
      { seatId: "b", memberId: "mb", prefix: pet, x: 1, y: 4, dir: "s" },
    ],
    grid,
  );
  const pc = (over: Partial<Parameters<typeof reconcile>[2]> = {}) => ({
    ...ctx(over),
    pets: { rests },
  });
  const runP = (
    targets: Record<string, { x: number; y: number; sit: boolean }>,
    prev: Map<string, Motion> = new Map(),
    c = pc(),
    known?: ReadonlySet<string>,
  ) => reconcile(prev, { targets, roster: rosterOf(pwhos), known }, c);

  it("remote walk carries petFrom/petTo from Ctx.pets", () => {
    const m = runP({ ma: { x: 5, y: 3, sit: false } }).get("ma")!;
    const w = m.walk!;
    expect(w.petFrom).toEqual({ x: 3, y: 2, dx: 0 });
    expect(w.petTo).toEqual(petRestTile(m, grid, rests));
    expect(w.petTo).toMatchObject({ x: expect.any(Number) });
    expect(petFrame(w, w.t0)).toMatchObject({ x: 3, y: 2 });
  });

  it("re-target mid-walk is continuous", () => {
    const first = runP({ ma: { x: 5, y: 3, sit: false } });
    const now = 1000 + Math.round(STEP_MS * 1.5);
    const next = runP({ ma: { x: 3, y: 2, sit: false } }, first, pc({ now })).get("ma")!;
    const before = petFrame(first.get("ma")!.walk!, now)!;
    const after = petFrame(next.walk!, now)!;
    expect(Math.hypot(before.x - after.x, before.y - after.y)).toBeLessThan(1e-9);
  });

  it("unseen or no walker slot: no walk; the pet rest moves with the owner", () => {
    const targets = { ma: { x: 5, y: 3, sit: false } };
    const unseen = runP(targets, new Map(), pc(), new Set()).get("ma")!;
    expect(unseen.walk).toBeNull();
    expect(petRestTile(unseen, grid, rests)).toEqual({ x: 5, y: 2, dx: 0 });
    const full = runP(targets, new Map(), pc({ busy: MAX_WALKERS })).get("ma")!;
    expect(full.walk).toBeNull();
    expect(full.rest).toMatchObject({ kind: "stand", tile: { x: 5, y: 3 } });
  });

  it("no pet in who: no pet fields", () => {
    const m = run({ ma: { x: 5, y: 3, sit: false } }, new Map(), pc()).get("ma")!;
    expect(m.walk).not.toHaveProperty("petFrom");
  });
});

describe("lobby characters (PRE-16)", () => {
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
  const lc = (over: Partial<Parameters<typeof reconcile>[2]> = {}) => ({
    ...ctx(over),
    grid: lobbyGrid,
  });
  const who = { seed: "Nguyễn Thị Hằng", look: null };
  const spawn = spawnTile(lobbyGrid, who.seed)!;
  const lobbyRoster = new Map([[who.seed, { seatId: null, who }]]);
  const stand = (x: number, y: number): Motion => ({
    ...atLobby(who, spawn),
    rest: { kind: "stand", tile: { x, y }, dir: "s" },
  });

  it("R1 a seatless roster member with no target gets a home motion at the spawn tile; a running walk-in is kept", () => {
    const r = reconcile(new Map(), { targets: {}, roster: lobbyRoster }, lc());
    expect(r.get(who.seed)).toMatchObject({ seatId: null, spawn, rest: { kind: "seat" } });
    expect(remoteHiddenSeats(r)).toEqual([]);
    const walking = presenceRemote(new Map(), [{ kind: "in", seat: null, who }], lc());
    const kept = reconcile(walking, { targets: {}, roster: lobbyRoster }, lc());
    expect(kept.get(who.seed)).toBe(walking.get(who.seed));
    expect(kept.get(who.seed)!.walk).not.toBeNull();
  });

  it("R2 a lobby target walks from the spawn tile; the target removed puts it back home", () => {
    const home = reconcile(new Map(), { targets: {}, roster: lobbyRoster }, lc());
    const t = { [who.seed]: { x: 5, y: 2, sit: false } };
    const moved = reconcile(home, { targets: t, roster: lobbyRoster }, lc());
    expect(moved.get(who.seed)!.walk!.path[0]).toEqual(spawn);
    expect(moved.get(who.seed)!.rest).toMatchObject({ kind: "stand", tile: { x: 5, y: 2 } });
    const back = reconcile(moved, { targets: {}, roster: lobbyRoster }, lc({ now: 60_000 }));
    expect(back.get(who.seed)).toMatchObject({ seatId: null, rest: { kind: "seat" } });
  });

  it("R3 a lobby out after the position clear walks out from the tile the character stands on", () => {
    const motions = new Map([[who.seed, stand(5, 2)]]);
    const out = presenceRemote(motions, [{ kind: "out", seat: null, who }], lc());
    expect(out.get(who.seed)!.walk).toMatchObject({ mode: "out" });
    expect(out.get(who.seed)!.walk!.path[0]).toEqual({ x: 5, y: 2 });
  });

  it("R4 a lobby in gives a home motion with the fade; with no free walker slot it just stands", () => {
    const m = presenceRemote(new Map(), [{ kind: "in", seat: null, who }], lc());
    expect(m.get(who.seed)).toMatchObject({ seatId: null, spawn });
    expect(m.get(who.seed)!.walk).toMatchObject({ kind: "fade", mode: "in" });
    const full = presenceRemote(
      new Map(),
      [{ kind: "in", seat: null, who }],
      lc({ busy: MAX_WALKERS }),
    );
    expect(full.get(who.seed)!.walk).toBeNull();
  });

  it("R5 room move: a seated motion, then a roster with the member seatless, gives a home motion under the same key", () => {
    const seated = new Map([[who.seed, atSeat("a", who)]]);
    const moved = reconcile(seated, { targets: {}, roster: lobbyRoster }, lc());
    expect([...moved.keys()]).toEqual([who.seed]);
    expect(moved.get(who.seed)).toMatchObject({ seatId: null, spawn });
  });
});

describe("reconcile on a standing spot (SIM-298)", () => {
  const tet = walkGrid(
    { ...layout, fixtures: [{ id: "t", sprite: "scene.tet", x: 6, y: 1, rotation: 0 }] },
    registrySpecs,
  );
  const target = { ma: { x: 6, y: 2, sit: true } };
  const rest = { kind: "sit", tile: { x: 6, y: 2 }, dir: "s", pose: "stand" };

  it("another member stands on it, walking there or first seen there", () => {
    expect(run(target, new Map(), ctx({ grid: tet })).get("ma")!.rest).toEqual(rest);
    const seen = reconcile(
      new Map(),
      { targets: target, roster, known: new Set() },
      ctx({ grid: tet }),
    ).get("ma")!;
    expect(seen.walk).toBeNull();
    expect(seen.rest).toEqual(rest);
  });

  it("no target any more puts the member back at the seat", () => {
    const there = run(target, new Map(), ctx({ grid: tet, reduced: true }));
    expect(run({}, there, ctx({ grid: tet })).has("ma")).toBe(false);
  });
});

describe("reconcile on a xì dách chair no walk reaches (SIM-304.1)", () => {
  // Against the top wall the banker's chair has no free tile beside it that the room reaches.
  const walled = walkGrid(
    {
      w: 11,
      h: 8,
      floors: [],
      seats: [],
      fixtures: [{ id: "s", sprite: "table.xidach.large", x: 2, y: 0, rotation: 0 }],
    },
    registrySpecs,
  );

  it("keeps the chair's number, so the sitter has the tag of that chair", () => {
    const out = reconcile(
      new Map(),
      {
        targets: { m: { x: 5, y: 0, sit: true } },
        roster: new Map([["m", { seatId: null, who: { seed: "m", look: null } }]]),
      },
      { grid: walled, now: 0, reduced: false, transition: false, busy: 0 },
    );
    expect(out.get("m")).toMatchObject({ walk: null, rest: { kind: "sit", chair: 0 } });
  });
});
