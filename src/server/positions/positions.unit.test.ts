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
  active: new Map<string, { id: string; seat: string; room: string; at: string }>(), // member id -> row
  roomVersion: 1,
  stamp: "a",
  roomExists: true,
};

const db = {
  connect: vi.fn(),
  query: vi.fn(async (text: string, values: unknown[]): Promise<{ rows: Row[] }> => {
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
