import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrgScope } from "@/server/http/org-scope";
import type { RoomLayout } from "@/lib/sprites/layout";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid, type WalkGrid } from "@/lib/sprites/walk-path";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
  type Positions,
} from "@/server/realtime/positions";

const state = { layout: null as unknown as RoomLayout, version: 1 };
const getRoomLayout = vi.fn(async () => ({
  ok: true as const,
  value: { version: state.version, layout: state.layout, items: [], seatShapes: {} },
}));
vi.mock("@/server/layout/layout", () => ({
  getRoomLayout: (...a: unknown[]) => getRoomLayout(...(a as [])),
}));

const signalRoomLocal = vi.fn();
vi.mock("@/server/realtime", () => ({
  signalRoomLocal: (...a: unknown[]) => signalRoomLocal(...a),
}));

const { setOwnPosition, listRoomPositions } = await import("./positions");

const T0 = new Date("2026-12-01T05:00:00.000Z");
const ROOM = "room-1";
const scope = { orgId: "org-1" } as unknown as OrgScope;
const A = "member-a";
const B = "member-b";

const layoutOf = (fixtures: RoomLayout["fixtures"]): RoomLayout => ({
  w: 8,
  h: 6,
  floors: [],
  seats: [
    { id: "s1", code: "R-01", sprite: "desk.single", x: 1, y: 1, rotation: 0 },
    { id: "s2", code: "R-02", sprite: "desk.single", x: 5, y: 1, rotation: 0 },
  ],
  fixtures,
});
const SOFA = {
  id: "f1",
  sprite: "sofa",
  x: 3,
  y: 4,
  rotation: 0,
} as RoomLayout["fixtures"][number];
const gridOf = (l: RoomLayout) => walkGrid(l, catalogSpecs([], registrySpecs));

type Row = Record<string, unknown>;
const world = {
  members: new Map<string, string>(), // sub -> id
  active: new Map<string, { id: string; seat: string | null; room: string; at: string }>(), // member id -> row
  /** The room's current xì dách round: player seats by member id (the banker owns chair 0). */
  round: null as { banker: string; seats: Record<string, number>; openedAt: number } | null,
  /** Runs once after the owner query has read the round and before it answers. */
  duringOwnerQuery: null as null | (() => unknown),
  roomVersion: 1,
  stamp: "a",
  roomExists: true,
};

const db = {
  connect: vi.fn(),
  query: vi.fn(async (text: string, values: unknown[]): Promise<{ rows: Row[] }> => {
    if (/from xidach_rounds/.test(text)) {
      const r = world.round;
      const member = values[2] as string;
      const rows = r
        ? [
            {
              chair: r.banker === member ? 0 : (r.seats[member] ?? null),
              opened_at: new Date(r.openedAt),
            },
          ]
        : [];
      const hook = world.duringOwnerQuery;
      world.duringOwnerQuery = null;
      if (hook) await hook();
      return { rows };
    }
    if (/from rooms r\b/.test(text))
      return {
        rows: world.roomExists ? [{ layout_version: world.roomVersion, stamp: world.stamp }] : [],
      };
    if (/from members where/.test(text)) {
      const id = world.members.get(values[1] as string);
      return { rows: id ? [{ id }] : [] };
    }
    if (/join members m/.test(text))
      return {
        rows: [...world.active].map(([member_id, a]) => ({
          member_id,
          id: a.id,
          seat_id: a.seat,
          checked_in_at: a.at,
        })),
      };
    if (/from presence p/.test(text)) {
      const a = world.active.get(values[1] as string);
      return {
        rows: a ? [{ id: a.id, seat_id: a.seat, room_id: a.room, checked_in_at: a.at }] : [],
      };
    }
    throw new Error(`unexpected sql: ${text}`);
  }),
};

let now = T0.getTime();
let deps: Positions;
const set = (
  sub: string,
  input: Parameters<typeof setOwnPosition>[6],
  access: "member" | "super_admin" = "member",
) => setOwnPosition(db as never, scope, sub, access, "user", ROOM, input, new Date(now), deps);
const list = () =>
  listRoomPositions(db as never, scope, "sub-a", "user", ROOM, new Date(now), deps);

let grid: WalkGrid;
let freeTile: { x: number; y: number };
let sitTile: { x: number; y: number };
let blockedTile: { x: number; y: number };

beforeEach(() => {
  now = T0.getTime();
  state.layout = layoutOf([SOFA]);
  state.version = 1;
  grid = gridOf(state.layout);
  const tiles = Array.from({ length: grid.w * grid.h }, (_, i) => ({
    x: i % grid.w,
    y: Math.floor(i / grid.w),
  }));
  freeTile = tiles.find((t) => grid.free[t.y * grid.w + t.x])!;
  const sk = Object.keys(grid.sitSpots)[0]!.split(",").map(Number);
  sitTile = { x: sk[0]!, y: sk[1]! };
  blockedTile = tiles.find(
    (t) => grid.blocked[t.y * grid.w + t.x] && !grid.sitSpots[`${t.x},${t.y}`],
  )!;
  world.members = new Map([
    ["sub-a", A],
    ["sub-b", B],
  ]);
  world.active = new Map([
    [A, { id: "pa", seat: "s1", room: ROOM, at: "2026-12-01T01:00:00Z" }],
    [B, { id: "pb", seat: "s2", room: ROOM, at: "2026-12-01T01:00:00Z" }],
  ]);
  world.roomVersion = 1;
  world.stamp = "a";
  world.roomExists = true;
  world.round = null;
  world.duringOwnerQuery = null;
  getRoomLayout.mockClear();
  signalRoomLocal.mockClear();
  db.query.mockClear();
  deps = {
    store: createPositionStore({ now: () => now }),
    limiter: createMoveLimiter({ now: () => now }),
    grids: createGridCache(),
  };
});

describe("vertical sofa sit (SIM-252)", () => {
  it("a member sits on a vertical sofa spot (rotation 90): accepted and stored; the tile east of the sofa is not a sit spot", async () => {
    state.layout = layoutOf([{ ...SOFA, rotation: 90 } as RoomLayout["fixtures"][number]]);
    const g = gridOf(state.layout);
    expect(Object.keys(g.sitSpots).sort()).toEqual(["3,4", "3,5"]);
    expect(g.sitSpots["3,4"]).toMatchObject({ dir: "e" });
    const r = await set("sub-a", { kind: "move", x: 3, y: 5, sit: true });
    expect(r).toMatchObject({ ok: true, value: { position: { x: 3, y: 5, sit: true } } });
    expect(deps.store.get(scope.orgId, ROOM, A)).toMatchObject({ x: 3, y: 5, sit: true });
    expect(await set("sub-b", { kind: "move", x: 4, y: 5, sit: true })).toMatchObject({
      ok: false,
      code: "position_invalid",
    });
  });
});

describe("setOwnPosition", () => {
  it("stores a free tile with sit:false and a sit spot with sit:true", async () => {
    expect(await set("sub-a", { kind: "move", x: freeTile.x, y: freeTile.y })).toEqual({
      ok: true,
      value: { position: { ...freeTile, sit: false }, layoutVersion: 1 },
    });
    expect(deps.store.get(scope.orgId, ROOM, A)).toMatchObject({ ...freeTile, sit: false });
    const r = await set("sub-a", { kind: "move", ...sitTile, sit: true });
    expect(r).toMatchObject({ ok: true, value: { position: { ...sitTile, sit: true } } });
    expect(deps.store.get(scope.orgId, ROOM, A)?.sit).toBe(true);
  });

  it("refuses out of bounds, blocked and a seat spot with 422 position_invalid; the store is unchanged", async () => {
    await set("sub-a", { kind: "move", x: freeTile.x, y: freeTile.y });
    const before = deps.store.get(scope.orgId, ROOM, A);
    const otherSeat = grid.spots.s2!;
    for (const p of [{ x: -1, y: 0 }, { x: 99, y: 0 }, blockedTile, otherSeat]) {
      expect(await set("sub-a", { kind: "move", x: p.x, y: p.y })).toEqual({
        ok: false,
        status: 422,
        code: "position_invalid",
      });
    }
    expect(deps.store.get(scope.orgId, ROOM, A)).toBe(before);
  });

  it("a sit flag that disagrees with the grid is 422", async () => {
    expect(await set("sub-a", { kind: "move", ...freeTile, sit: true })).toMatchObject({
      status: 422,
      code: "position_invalid",
    });
    expect(await set("sub-a", { kind: "move", ...sitTile, sit: false })).toMatchObject({
      status: 422,
    });
  });

  it("the own seat spot and reset clear the entry and return position null", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    expect(await set("sub-a", { kind: "move", x: grid.spots.s1!.x, y: grid.spots.s1!.y })).toEqual({
      ok: true,
      value: { position: null, layoutVersion: 1 },
    });
    expect(deps.store.get(scope.orgId, ROOM, A)).toBeNull();
    await set("sub-a", { kind: "move", ...freeTile });
    expect(await set("sub-a", { kind: "reset" })).toMatchObject({
      ok: true,
      value: { position: null },
    });
    expect(deps.store.get(scope.orgId, ROOM, A)).toBeNull();
  });

  it("no check-in is 409 not_checked_in; another room is 422 not_checked_in_here", async () => {
    world.active.delete(A);
    expect(await set("sub-a", { kind: "move", ...freeTile })).toEqual({
      ok: false,
      status: 409,
      code: "not_checked_in",
    });
    world.active.set(A, { id: "pa", seat: "s1", room: "other", at: "x" });
    expect(await set("sub-a", { kind: "move", ...freeTile })).toEqual({
      ok: false,
      status: 422,
      code: "not_checked_in_here",
    });
    world.members.delete("sub-a");
    expect(await set("sub-a", { kind: "move", ...freeTile })).toMatchObject({ status: 409 });
  });

  it("super_admin access is 409 not_checked_in; a missing room is 404", async () => {
    expect(await set("sub-a", { kind: "move", ...freeTile }, "super_admin")).toMatchObject({
      status: 409,
      code: "not_checked_in",
    });
    world.roomExists = false;
    expect(await set("sub-a", { kind: "move", ...freeTile })).toMatchObject({ status: 404 });
  });

  it("writes only the caller's entry and builds the grid once per version", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    await set("sub-a", { kind: "move", ...freeTile });
    expect(deps.store.get(scope.orgId, ROOM, B)).toBeNull();
    expect(getRoomLayout).toHaveBeenCalledTimes(1);
  });
});

describe("positions signal", () => {
  it("an accepted move signals once with (org, room, positions)", async () => {
    await set("sub-a", { kind: "move", x: freeTile.x, y: freeTile.y });
    expect(signalRoomLocal.mock.calls).toEqual([[scope.orgId, ROOM, "positions"]]);
  });

  it("a refused move does not signal", async () => {
    await set("sub-a", { kind: "move", x: -1, y: 0 });
    world.active.delete(B);
    await set("sub-b", { kind: "move", ...freeTile });
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });

  it("reset and own-seat move signal only when an entry was removed", async () => {
    await set("sub-a", { kind: "reset" });
    await set("sub-a", { kind: "move", x: grid.spots.s1!.x, y: grid.spots.s1!.y });
    expect(signalRoomLocal).not.toHaveBeenCalled();
    await set("sub-a", { kind: "move", ...freeTile });
    signalRoomLocal.mockClear();
    await set("sub-a", { kind: "reset" });
    expect(signalRoomLocal).toHaveBeenCalledTimes(1);
    await set("sub-a", { kind: "move", ...freeTile });
    signalRoomLocal.mockClear();
    await set("sub-a", { kind: "move", x: grid.spots.s1!.x, y: grid.spots.s1!.y });
    expect(signalRoomLocal).toHaveBeenCalledTimes(1);
  });

  it("listRoomPositions never signals", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    signalRoomLocal.mockClear();
    await list();
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });
});

describe("listRoomPositions", () => {
  it("lists only memberId, x, y, sit sorted by member id", async () => {
    await set("sub-b", { kind: "move", ...sitTile });
    await set("sub-a", { kind: "move", ...freeTile });
    const r = await list();
    expect(r).toEqual({
      ok: true,
      value: {
        roomId: ROOM,
        workDate: "2026-12-01",
        layoutVersion: 1,
        positions: [
          { memberId: A, ...freeTile, sit: false },
          { memberId: B, ...sitTile, sit: true },
        ],
      },
    });
  });

  it("drops an entry whose check-in changed or ended", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    await set("sub-b", { kind: "move", ...sitTile });
    world.active.set(A, { id: "pa2", seat: "s1", room: ROOM, at: "2026-12-01T04:00:00Z" }); // reopened
    world.active.delete(B); // checked out / deactivated
    const r = await list();
    expect(r.ok && r.value.positions).toEqual([]);
    expect(deps.store.size()).toBe(0);
  });

  it("an entry stamped with another room is dropped by the list", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    const e = deps.store.get(scope.orgId, ROOM, A)!;
    deps.store.set(scope.orgId, ROOM, { ...e, presence: { ...e.presence, roomId: "room-0" } });
    const r = await list();
    expect(r.ok && r.value.positions).toEqual([]);
    expect(deps.store.size()).toBe(0);
  });

  it("a newer layout version keeps a still-valid entry and drops an invalid one", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    await set("sub-b", { kind: "move", ...sitTile });
    // new layout: no sofa (the sit spot disappears), tile of A stays free
    state.layout = layoutOf([]);
    state.version = 2;
    world.roomVersion = 2;
    const r = await list();
    expect(r).toMatchObject({
      ok: true,
      value: { layoutVersion: 2, positions: [{ memberId: A, ...freeTile, sit: false }] },
    });
    expect(deps.store.get(scope.orgId, ROOM, A)?.layoutVersion).toBe(2);
    expect(deps.store.get(scope.orgId, ROOM, B)).toBeNull();
  });

  it("a layout that now blocks the tile drops the entry", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    state.layout = layoutOf([
      {
        id: "f2",
        sprite: "sofa",
        x: freeTile.x,
        y: freeTile.y,
        rotation: 0,
      } as RoomLayout["fixtures"][number],
    ]);
    state.version = 2;
    world.roomVersion = 2;
    const r = await list();
    expect(r.ok && r.value.positions).toEqual([]);
  });

  it("a changed seat stamp at the same layout version rebuilds the grid and drops an invalid entry", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    await set("sub-b", { kind: "move", ...sitTile });
    expect(getRoomLayout).toHaveBeenCalledTimes(1);
    // a new seat now sits on A's tile; the version is unchanged
    state.layout = {
      ...state.layout,
      seats: [
        ...state.layout.seats,
        {
          id: "s3",
          code: "R-03",
          sprite: "desk.single",
          x: freeTile.x,
          y: freeTile.y,
          rotation: 0,
        },
      ],
    };
    world.stamp = "b";
    const r = await list();
    expect(getRoomLayout).toHaveBeenCalledTimes(2);
    expect(r.ok && r.value.positions.some((p) => p.memberId === A)).toBe(false);
    expect(deps.store.get(scope.orgId, ROOM, A)).toBeNull();
  });

  it("a write made while the list rebuilds the grid is not undone", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    world.stamp = "b";
    const other = { x: freeTile.x, y: freeTile.y };
    getRoomLayout.mockImplementationOnce(async () => {
      // the member moves during the await (new entry, validated against the new stamp)
      deps.store.set(scope.orgId, ROOM, {
        ...deps.store.get(scope.orgId, ROOM, A)!,
        ...other,
        gridKey: "1|b",
      });
      return {
        ok: true as const,
        value: { version: state.version, layout: state.layout, items: [], seatShapes: {} },
      };
    });
    const r = await list();
    expect(r.ok && r.value.positions).toHaveLength(1);
    expect(deps.store.get(scope.orgId, ROOM, A)?.gridKey).toBe("1|b");
  });

  it("404 for a missing room", async () => {
    world.roomExists = false;
    expect(await list()).toEqual({ ok: false, status: 404, code: "not_found" });
  });
});

describe("sit spot occupancy (GAME-033)", () => {
  const sit = (sub: string) => set(sub, { kind: "move", ...sitTile, sit: true });
  const holderOf = () =>
    deps.store
      .list(scope.orgId, ROOM)
      .filter((e) => e.sit && e.x === sitTile.x && e.y === sitTile.y)
      .map((e) => e.memberId);

  it("two sit writes run together: exactly one ok, the other 409 spot_taken, one holder", async () => {
    await set("sub-b", { kind: "move", ...freeTile });
    const rs = await Promise.all([sit("sub-a"), sit("sub-b")]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    const lost = rs.find((r) => !r.ok);
    expect(lost).toEqual({ ok: false, status: 409, code: "spot_taken" });
    expect(holderOf()).toHaveLength(1);
  });

  it("the loser keeps its previous position and no positions signal is sent", async () => {
    await sit("sub-a");
    await set("sub-b", { kind: "move", ...freeTile });
    signalRoomLocal.mockClear();
    expect(await sit("sub-b")).toEqual({ ok: false, status: 409, code: "spot_taken" });
    expect(deps.store.get(scope.orgId, ROOM, B)).toMatchObject({ ...freeTile, sit: false });
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });

  it("the holder re-sitting on its own spot is ok", async () => {
    await sit("sub-a");
    expect((await sit("sub-a")).ok).toBe(true);
  });

  it("a free spot costs no extra read; a held one reads the active check-ins", async () => {
    await sit("sub-a");
    const reads = () => db.query.mock.calls.filter((c) => /join members m/.test(c[0])).length;
    expect(reads()).toBe(0);
    await sit("sub-b");
    expect(reads()).toBe(1);
  });

  it("frees when the holder moves, resets or sits elsewhere", async () => {
    await sit("sub-a");
    await set("sub-a", { kind: "move", ...freeTile });
    expect((await sit("sub-b")).ok).toBe(true);
    await set("sub-b", { kind: "reset" });
    expect((await sit("sub-a")).ok).toBe(true);
  });

  it("frees when the holder checked out or moved seat (stale fingerprint): the caller wins and the holder is cleared", async () => {
    await sit("sub-a");
    now += 1000;
    world.active.set(A, { id: "pa2", seat: "s1", room: ROOM, at: "2026-12-01T02:00:00Z" });
    expect((await sit("sub-b")).ok).toBe(true);
    expect(holderOf()).toEqual([B]);
    now += 1000;
    world.active.delete(B);
    world.active.set(A, { id: "pa2", seat: "s1", room: ROOM, at: "2026-12-01T02:00:00Z" });
    expect((await sit("sub-a")).ok).toBe(true);
    expect(holderOf()).toEqual([A]);
  });

  it("a sit spot stays taken 61 s and 10 min with no stream; frees on a new work date", async () => {
    await sit("sub-a");
    for (const ms of [61_000, 10 * 60_000]) {
      now += ms;
      expect(await sit("sub-b")).toEqual({ ok: false, status: 409, code: "spot_taken" });
    }
    now += 24 * 3600_000;
    expect(deps.store.list(scope.orgId, ROOM)).toEqual([]);
  });

  it("another room or org is not a holder", async () => {
    await sit("sub-a");
    expect(deps.store.list("org-2", ROOM)).toEqual([]);
    expect(deps.store.list(scope.orgId, "room-2")).toEqual([]);
  });

  it("after a layout version bump a still-valid sitter keeps the spot and is re-keyed", async () => {
    await sit("sub-a");
    state.version = 2;
    world.roomVersion = 2;
    expect(await sit("sub-b")).toEqual({ ok: false, status: 409, code: "spot_taken" });
    expect(deps.store.get(scope.orgId, ROOM, A)?.layoutVersion).toBe(2);
  });

  it("after the item moved away the sitter is cleared and does not block a sit on the new spot", async () => {
    await sit("sub-a");
    state.layout = layoutOf([{ ...SOFA, x: 0, y: 5 } as RoomLayout["fixtures"][number]]);
    state.version = 2;
    world.roomVersion = 2;
    const g2 = gridOf(state.layout);
    const spot = Object.keys(g2.sitSpots)[0]!.split(",").map(Number);
    const r = await set("sub-b", { kind: "move", x: spot[0]!, y: spot[1]!, sit: true });
    expect(r.ok).toBe(true);
    expect(deps.store.get(scope.orgId, ROOM, A)).toBeNull();
  });

  it("a sitter whose tile is now a plain free tile is dropped at the next read, not kept as a floor sit", async () => {
    await sit("sub-a");
    state.layout = layoutOf([]);
    state.version = 2;
    world.roomVersion = 2;
    const r = await list();
    expect(r.ok && r.value.positions).toEqual([]);
    expect(deps.store.get(scope.orgId, ROOM, A)).toBeNull();
  });

  it("spot_taken never logs", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {}),
    );
    await sit("sub-a");
    await sit("sub-b");
    for (const sp of spies) {
      expect(sp).not.toHaveBeenCalled();
      sp.mockRestore();
    }
  });
});

describe("xì dách chairs (SIM-303)", () => {
  const C = "member-c";
  const REFUSED = { ok: false, status: 409, code: "not_your_chair" };
  const SET = { id: "x", sprite: "table.xidach.large", x: 4, y: 2, rotation: 0 } as const;
  const SOFA2 = { id: "f1", sprite: "sofa", x: 1, y: 9, rotation: 0 } as const;
  /** A 16 x 12 room with the set and a sofa; the seats are far from both. */
  const roomWith = (...fixtures: object[]): RoomLayout => ({
    w: 16,
    h: 12,
    floors: [],
    seats: [
      { id: "s1", code: "R-01", sprite: "desk.single", x: 12, y: 8, rotation: 0 },
      { id: "s2", code: "R-02", sprite: "desk.single", x: 14, y: 8, rotation: 0 },
      { id: "s3", code: "R-03", sprite: "desk.single", x: 14, y: 2, rotation: 0 },
    ],
    fixtures: fixtures as RoomLayout["fixtures"],
  });
  /** The chairs of a set at (x, y): banker, then player seats 1 to 6. */
  const chairs = (x = SET.x as number, y = SET.y as number) =>
    [
      [3, 0],
      [1, 0],
      [5, 0],
      [0, 2],
      [6, 2],
      [2, 4],
      [4, 4],
    ].map(([dx, dy]) => ({ x: x + dx!, y: y + dy! }));
  const CHAIR = chairs();
  const round = (banker: string, seats: Record<string, number> = {}, openedAt = 1000) => {
    world.round = { banker, seats, openedAt };
  };
  const sit = (sub: string, p: { x: number; y: number }) =>
    set(sub, { kind: "move", ...p, sit: true });
  const entry = (id: string) => deps.store.get(scope.orgId, ROOM, id);
  const all = () => deps.store.list(scope.orgId, ROOM);
  const ownerQueries = () =>
    db.query.mock.calls.filter((c) => /from xidach_rounds/.test(c[0])).length;
  const relayout = (layout: RoomLayout) => {
    state.layout = layout;
    state.version += 1;
    world.roomVersion = state.version;
    world.stamp += "+";
  };
  const beside = (e: { x: number; y: number }, c: { x: number; y: number }) =>
    Math.abs(e.x - c.x) + Math.abs(e.y - c.y) === 1;

  beforeEach(() => {
    state.layout = roomWith(SET, SOFA2);
    world.members.set("sub-c", C);
    world.active.set(C, { id: "pc", seat: "s3", room: ROOM, at: "2026-12-01T01:00:00Z" });
  });

  it("the banker sits on chair 0 and a player on the own seat; everyone else is refused", async () => {
    round(A, { [B]: 3 });
    for (const [sub, own] of [
      ["sub-a", 0],
      ["sub-b", 3],
    ] as const) {
      for (let i = 0; i < CHAIR.length; i++) {
        const r = await sit(sub, CHAIR[i]!);
        if (i === own) expect(r.ok, `${sub} ${i}`).toBe(true);
        else expect(r, `${sub} ${i}`).toEqual(REFUSED);
      }
    }
    expect(entry(A)).toMatchObject({
      ...CHAIR[0]!,
      sit: true,
      chair: { index: 0, openedAt: 1000 },
    });
    expect(entry(B)!.chair).toEqual({ index: 3, openedAt: 1000 });
    expect(await sit("sub-c", CHAIR[1]!)).toEqual(REFUSED);
    world.round = null;
    expect(await sit("sub-c", CHAIR[1]!)).toEqual(REFUSED);
    expect(entry(C)).toBeNull();
  });

  it("a refusal writes and signals nothing, and answers the same for a held and an empty chair", async () => {
    round(A, { [B]: 1 });
    expect((await sit("sub-b", CHAIR[1]!)).ok).toBe(true);
    await set("sub-a", { kind: "move", x: 1, y: 1 });
    deps.store.set(scope.orgId, ROOM, { ...entry(A)!, gridKey: "old" });
    const before = all();
    signalRoomLocal.mockClear();
    const held = await sit("sub-c", CHAIR[1]!);
    const empty = await sit("sub-c", CHAIR[2]!);
    expect(held).toEqual(REFUSED);
    expect(empty).toEqual(held);
    expect(all()).toHaveLength(before.length);
    all().forEach((e, i) => expect(e).toBe(before[i]));
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });

  it("only an accepted destination on a chair asks for the owner", async () => {
    round(A);
    expect(await set("sub-a", { kind: "move", ...CHAIR[0]!, sit: false })).toMatchObject({
      code: "position_invalid",
    });
    expect(await set("sub-a", { kind: "move", x: 6, y: 4 })).toMatchObject({
      code: "position_invalid",
    });
    expect((await set("sub-a", { kind: "move", x: 1, y: 1 })).ok).toBe(true);
    expect((await sit("sub-a", { x: 1, y: 9 })).ok).toBe(true);
    expect(ownerQueries()).toBe(0);
    await sit("sub-a", CHAIR[0]!);
    expect(ownerQueries()).toBe(1);
  });

  it("a failed owner query throws and stores nothing", async () => {
    world.duringOwnerQuery = () => {
      throw new Error("db down");
    };
    await expect(sit("sub-a", CHAIR[0]!)).rejects.toThrow("db down");
    expect(all()).toEqual([]);
    expect(signalRoomLocal).not.toHaveBeenCalled();
  });

  it("after the round the sitter may repeat the position but not come back", async () => {
    round(A);
    await sit("sub-a", CHAIR[0]!);
    world.round = null;
    now += 1000;
    expect((await sit("sub-a", CHAIR[0]!)).ok).toBe(true);
    expect(entry(A)).toMatchObject({
      chair: { index: 0, openedAt: 1000 },
      heldSince: T0.getTime(),
      updatedAt: now,
    });
    // another check-in
    world.active.set(A, { id: "pa2", seat: "s1", room: ROOM, at: "2026-12-01T04:00:00Z" });
    expect(await sit("sub-a", CHAIR[0]!)).toEqual(REFUSED);
    world.active.set(A, { id: "pa", seat: "s1", room: ROOM, at: "2026-12-01T01:00:00Z" });
    // walked away
    await set("sub-a", { kind: "move", x: 1, y: 1 });
    expect(await sit("sub-a", CHAIR[0]!)).toEqual(REFUSED);
  });

  it("a sitter whose entry goes while the owner query runs does not get back on", async () => {
    round(A);
    await sit("sub-a", CHAIR[0]!);
    world.round = null;
    world.duringOwnerQuery = () => deps.store.clear(scope.orgId, ROOM, A);
    expect(await sit("sub-a", CHAIR[0]!)).toEqual(REFUSED);
    expect(entry(A)).toBeNull();
  });

  it("a late write with an older claim does not remove the newer owner", async () => {
    round(A);
    world.duringOwnerQuery = async () => {
      round(B, {}, 2000);
      expect((await sit("sub-b", CHAIR[0]!)).ok).toBe(true);
    };
    expect(await sit("sub-a", CHAIR[0]!)).toEqual(REFUSED);
    expect(entry(B)).toMatchObject({ ...CHAIR[0]!, sit: true });
    expect(entry(A)).toBeNull();
  });

  it("the new owner gets the chair and the old sitter stands beside it, with one signal", async () => {
    round(A);
    await sit("sub-a", CHAIR[0]!);
    round(B, {}, 2000);
    now += 1000;
    signalRoomLocal.mockClear();
    expect((await sit("sub-b", CHAIR[0]!)).ok).toBe(true);
    expect(entry(B)!.chair).toEqual({ index: 0, openedAt: 2000 });
    const moved = entry(A)!;
    expect(moved).toMatchObject({
      sit: false,
      updatedAt: now,
      heldSince: now,
      presence: { id: "pa" },
    });
    expect(moved.chair).toBeUndefined();
    expect(beside(moved, CHAIR[0]!)).toBe(true);
    expect(gridOf(state.layout).free[moved.y * 16 + moved.x]).toBe(1);
    expect(signalRoomLocal).toHaveBeenCalledTimes(1);
  });

  it("a holder who checked out is cleared, not moved", async () => {
    round(A);
    await sit("sub-a", CHAIR[0]!);
    round(B, {}, 2000);
    now += 1000;
    world.active.delete(A);
    expect((await sit("sub-b", CHAIR[0]!)).ok).toBe(true);
    expect(entry(A)).toBeNull();
  });

  it("set against the top wall: the closed tiles are never used; without a free tile the holder goes home", async () => {
    relayout(roomWith({ ...SET, y: 0 }));
    const top = chairs(4, 0);
    round(A, { [B]: 1 });
    expect((await sit("sub-a", top[0]!)).ok).toBe(true);
    expect((await sit("sub-b", top[1]!)).ok).toBe(true);
    round(B, { [C]: 1 }, 2000);
    now += 1000;
    expect((await sit("sub-c", top[1]!)).ok).toBe(true);
    // (6, 0) is beside seat 1's chair too, but it is closed off.
    expect(entry(B)).toMatchObject({ x: 4, y: 0, sit: false });
    round(C, {}, 3000);
    expect((await sit("sub-c", top[0]!)).ok).toBe(true);
    expect(entry(A)).toBeNull();
  });

  it("a lobby member is moved by the way from the spawn tile", async () => {
    relayout(roomWith({ ...SET, y: 0 }));
    const top = chairs(4, 0);
    world.active.set(A, { id: "pa", seat: null, room: ROOM, at: "2026-12-01T01:00:00Z" });
    round(B, { [A]: 1 });
    expect((await sit("sub-a", top[1]!)).ok).toBe(true);
    round(B, { [C]: 1 }, 2000);
    now += 1000;
    expect((await sit("sub-c", top[1]!)).ok).toBe(true);
    expect(entry(A)).toMatchObject({ x: 4, y: 0, sit: false });
  });

  it.each([
    ["moved two tiles left", [{ ...SET, x: 2 }, SOFA2]],
    ["moved away", [{ ...SET, x: 0, y: 4 }, SOFA2]],
    ["removed", [SOFA2]],
    ["replaced by a sofa on the chair's tile", [{ ...SOFA2, id: "f2", x: 7, y: 2 }, SOFA2]],
  ])("table %s: the chair's sitter is cleared by the read and by another's sit", async (_, fx) => {
    for (const clearing of [() => list(), () => sit("sub-b", { x: 1, y: 9 })]) {
      relayout(roomWith(SET, SOFA2));
      round(A);
      expect((await sit("sub-a", CHAIR[0]!)).ok).toBe(true);
      relayout(roomWith(...fx));
      expect((await clearing()).ok).toBe(true);
      expect(entry(A)).toBeNull();
      deps.store.clearRoom(scope.orgId, ROOM);
    }
  });
});

describe("privacy", () => {
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((k) =>
    vi.spyOn(console, k).mockImplementation(() => {}),
  );
  afterEach(() => spies.forEach((s) => s.mockClear()));
  it("never calls console.*", async () => {
    await set("sub-a", { kind: "move", ...freeTile });
    await set("sub-a", { kind: "move", x: -1, y: -1 });
    await list();
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});
