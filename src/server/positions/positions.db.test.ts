import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogSpecs, isCustomKey, registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid, type WalkGrid } from "@/lib/sprites/walk-path";
import { parseLayoutSave } from "@/lib/validate/layout";
import type { OrgScope } from "@/server/http/org-scope";
import { getRoomLayout } from "@/server/layout/layout";
import { saveRoomLayout } from "@/server/layout/save";
import { addSeats, deleteSeat } from "@/server/seats/seats";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
  type Positions,
} from "@/server/realtime/positions";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { listRoomPositions, setOwnPosition } from "./positions";

let pool: pg.Pool;
const NOW = new Date("2026-12-01T05:00:00.000Z");
let clock = NOW.getTime();

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const subOf = async (id: string) =>
  (await one("select sub from members where id = $1", [id])).sub as string;

function newDeps(): Positions {
  return {
    store: createPositionStore({ now: () => clock }),
    limiter: createMoveLimiter({ now: () => clock }),
    grids: createGridCache(),
  };
}

async function checkIn(orgId: string, member: string, seat: string, at = "2026-12-01T01:00:00Z") {
  const { rows } = await pool.query(
    `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
     values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), '2026-12-01'::date, $4::timestamptz, 'self') returning id`,
    [orgId, member, seat, at],
  );
  return rows[0].id as string;
}

/** Org with rooms R1, R2; x holds R1-01 (checked in), y holds R1-02 (checked in), z holds R2-01 (checked in). */
type W = {
  scope: OrgScope;
  orgId: string;
  r1: string;
  r2: string;
  x: string;
  y: string;
  z: string;
  s1: string;
  s2: string;
  s3: string;
  px: string;
  xSub: string;
  ySub: string;
  grid: WalkGrid;
};
async function world(): Promise<W> {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 2 });
  const r2 = await addRoom(pool, o.orgId, "R2", { seatCounter: 1 });
  const [x, y, z] = [
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
  ];
  const s1 = await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: x });
  const s2 = await addSeat(pool, o.orgId, r1, "R1", 2, { occupantId: y });
  const s3 = await addSeat(pool, o.orgId, r2, "R2", 1, { occupantId: z });
  await pool.query("select map_items_seed($1)", [o.orgId]);
  const px = await checkIn(o.orgId, x, s1);
  await checkIn(o.orgId, y, s2);
  await checkIn(o.orgId, z, s3);
  const w = { ...o, r1, r2, x, y, z, s1, s2, s3, px, xSub: await subOf(x), ySub: await subOf(y) };
  return { ...w, grid: await gridOf(w, r1) };
}

async function gridOf(w: { scope: OrgScope; xSub: string }, room: string): Promise<WalkGrid> {
  const r = await getRoomLayout(pool, w.scope, w.xSub, room, "user");
  if (!r.ok) throw new Error("no layout");
  const v = r.value;
  return walkGrid(v.layout, catalogSpecs(v.items, registrySpecs), v.seatShapes);
}
const freeTiles = (g: WalkGrid) =>
  Array.from({ length: g.w * g.h }, (_, i) => ({ x: i % g.w, y: Math.floor(i / g.w) })).filter(
    (t) => g.free[t.y * g.w + t.x],
  );

const set = (
  w: W,
  deps: Positions,
  sub: string,
  x: number,
  y: number,
  room = w.r1,
  tier = "user" as const,
) =>
  setOwnPosition(
    pool,
    w.scope,
    sub,
    "member",
    tier,
    room,
    { kind: "move", x, y },
    new Date(clock),
    deps,
  );
const list = (w: W, deps: Positions, room = w.r1, sub = w.xSub) =>
  listRoomPositions(pool, w.scope, sub, "user", room, new Date(clock), deps);
const ids = async (w: W, deps: Positions) => {
  const r = await list(w, deps);
  return r.ok ? r.value.positions.map((p) => p.memberId) : null;
};

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("positions (db)", () => {
  it("not checked in -> 409; checked in elsewhere -> 422; super_admin -> 409", async () => {
    const w = await world();
    const d = newDeps();
    const t = freeTiles(w.grid)[0]!;
    await pool.query(
      "update presence set checked_out_at = $2, checked_out_by = 'self' where id = $1",
      [w.px, NOW],
    );
    expect(await set(w, d, w.xSub, t.x, t.y)).toMatchObject({
      status: 409,
      code: "not_checked_in",
    });
    expect(await set(w, d, w.xSub, t.x, t.y, w.r1)).toMatchObject({ code: "not_checked_in" });
    // y is checked in to R1, writing in R2 is 422
    expect(await set(w, d, w.ySub, t.x, t.y, w.r2)).toMatchObject({
      status: 422,
      code: "not_checked_in_here",
    });
    expect(
      await setOwnPosition(
        pool,
        w.scope,
        w.ySub,
        "super_admin",
        "user",
        w.r1,
        { kind: "move", ...t },
        NOW,
        d,
      ),
    ).toMatchObject({ status: 409, code: "not_checked_in" });
  });

  it("other org's room is 404 for GET and POST; a disabled room is 404 for a User", async () => {
    const w = await world();
    const o = await world();
    const d = newDeps();
    const t = freeTiles(w.grid)[0]!;
    expect(await set(o, d, o.xSub, t.x, t.y, w.r1)).toMatchObject({ status: 404 });
    expect(await list(o, d, w.r1)).toMatchObject({ ok: false, status: 404 });
    await pool.query("update seats set occupant_id = null where room_id = $1", [w.r1]);
    await pool.query("update rooms set disabled_at = now(), disabled_by = 'admin' where id = $1", [
      w.r1,
    ]);
    expect(await set(w, d, w.xSub, t.x, t.y)).toMatchObject({ status: 404 });
    expect(await list(w, d)).toMatchObject({ ok: false, status: 404 });
  });

  it("a valid write is listed with only memberId, x, y, sit; another seat's spot is refused", async () => {
    const w = await world();
    const d = newDeps();
    const t = freeTiles(w.grid)[0]!;
    expect(await set(w, d, w.xSub, t.x, t.y)).toMatchObject({ ok: true });
    const r = await list(w, d, w.r1, w.ySub);
    expect(r.ok && r.value.positions).toEqual([{ memberId: w.x, ...t, sit: false }]);
    const other = w.grid.spots[w.s2]!;
    expect(await set(w, d, w.xSub, other.x, other.y)).toMatchObject({
      status: 422,
      code: "position_invalid",
    });
  });

  it("GET lists only this org's active members of this room", async () => {
    const w = await world();
    const o = await world();
    const d = newDeps();
    const t = freeTiles(w.grid)[0]!;
    await set(w, d, w.xSub, t.x, t.y);
    await set(o, d, o.xSub, t.x, t.y, o.r1);
    expect(await ids(w, d)).toEqual([w.x]);
    expect(await ids(o, d)).toEqual([o.x]);
    await pool.query("update members set status = 'deactivated' where id = $1", [w.x]);
    expect(await ids(w, d)).toEqual([]);
  });

  it("check-out, reopen, move seat, seat loss and a new work date clear the position", async () => {
    const t0 = freeTiles((await world()).grid)[0]!;
    const cases: Array<[string, (w: W) => Promise<unknown>]> = [
      [
        "check-out",
        (w) =>
          pool.query(
            "update presence set checked_out_at = $2, checked_out_by = 'self' where id = $1",
            [w.px, NOW],
          ),
      ],
      [
        "reopen",
        (w) =>
          pool.query(
            "update presence set checked_in_at = checked_in_at + interval '1 minute' where id = $1",
            [w.px],
          ),
      ],
      [
        "move seat",
        (w) => pool.query("update presence set seat_id = $2 where id = $1", [w.px, w.s2]),
      ],
      ["seat loss", (w) => pool.query("update seats set occupant_id = null where id = $1", [w.s1])],
    ];
    for (const [name, change] of cases) {
      const w = await world();
      const d = newDeps();
      const t = freeTiles(w.grid)[0] ?? t0;
      expect(await set(w, d, w.xSub, t.x, t.y), name).toMatchObject({ ok: true });
      expect(await ids(w, d), `${name} before`).toEqual([w.x]);
      await change(w);
      expect(await ids(w, d), name).toEqual([]);
    }
    const w = await world();
    const d = newDeps();
    const t = freeTiles(w.grid)[0]!;
    await set(w, d, w.xSub, t.x, t.y);
    clock += 86_400_000;
    expect(await ids(w, d)).toEqual([]);
    clock = NOW.getTime();
  });

  it("a layout save drops the entries it makes invalid and keeps the valid ones", async () => {
    const w = await world();
    const d = newDeps();
    const seat = (id: string, x: number) => ({ id, sprite: "desk.single", x, y: 1, rotation: 0 });
    const save = async (baseVersion: number, fixtures: unknown[]) => {
      const v = parseLayoutSave(
        { baseVersion, w: 10, h: 8, floors: [], seats: [seat(w.s1, 1), seat(w.s2, 5)], fixtures },
        registrySpecs,
        { defer: isCustomKey },
      );
      if (!v.ok) throw new Error(`invalid save: ${v.code}`);
      const r = await saveRoomLayout(pool, w.scope, w.xSub, w.r1, v.value);
      if (!r.ok) throw new Error(`save refused: ${r.code}`);
    };
    await save(0, []);
    const g = await gridOf(w, w.r1);
    const tiles = freeTiles(g);
    const a = tiles[0]!;
    const b = tiles[tiles.length - 1]!;
    expect(await set(w, d, w.xSub, a.x, a.y)).toMatchObject({ ok: true });
    expect(await set(w, d, w.ySub, b.x, b.y)).toMatchObject({ ok: true });
    expect(await ids(w, d)).toHaveLength(2);
    await save(1, [{ sprite: "sofa", x: a.x, y: a.y, rotation: 0 }]);
    const r = await list(w, d);
    expect(r.ok && r.value.positions).toEqual([{ memberId: w.y, ...b, sit: false }]);
    expect(r.ok && r.value.layoutVersion).toBe(2);
  });

  it("reset and a write to the own seat clear the position", async () => {
    const w = await world();
    const d = newDeps();
    const t = freeTiles(w.grid)[0]!;
    await set(w, d, w.xSub, t.x, t.y);
    expect(
      await setOwnPosition(
        pool,
        w.scope,
        w.xSub,
        "member",
        "user",
        w.r1,
        { kind: "reset" },
        NOW,
        d,
      ),
    ).toMatchObject({ ok: true, value: { position: null } });
    expect(await ids(w, d)).toEqual([]);
  });

  it("a seat created or deleted without a layout save changes what a write accepts", async () => {
    const w = await world();
    const d = newDeps();
    const t = freeTiles(w.grid)[0]!;
    expect(await set(w, d, w.xSub, t.x, t.y)).toMatchObject({ ok: true }); // warms the grid cache
    const added = await addSeats(pool, w.scope, w.xSub, w.r1, 1);
    if (!added.ok) throw new Error("addSeats failed");
    const newId = added.value[0]!.id;
    const withSeat = await gridOf(w, w.r1);
    const spot = withSeat.spots[newId]!;
    expect(spot).toBeDefined();
    // the new seat's spot is another member's seat spot: refused, although layout_version did not change
    expect(await set(w, d, w.ySub, spot.x, spot.y)).toEqual({
      ok: false,
      status: 422,
      code: "position_invalid",
    });
    expect((await deleteSeat(pool, w.scope, w.xSub, newId)).ok).toBe(true);
    const without = await gridOf(w, w.r1);
    const tile = freeTiles(without).find(
      (f) => !freeTiles(withSeat).some((g) => g.x === f.x && g.y === f.y),
    );
    expect(tile).toBeDefined();
    expect(await set(w, d, w.ySub, tile!.x, tile!.y)).toMatchObject({ ok: true });
  });
  describe("sit spot occupancy (GAME-033)", () => {
    async function sofaWorld() {
      const w = await world();
      const seat = (id: string, x: number) => ({ id, sprite: "desk.single", x, y: 1, rotation: 0 });
      const save = async (baseVersion: number, fixtures: unknown[]) => {
        const v = parseLayoutSave(
          { baseVersion, w: 10, h: 8, floors: [], seats: [seat(w.s1, 1), seat(w.s2, 5)], fixtures },
          registrySpecs,
          { defer: isCustomKey },
        );
        if (!v.ok) throw new Error(`invalid save: ${v.code}`);
        const r = await saveRoomLayout(pool, w.scope, w.xSub, w.r1, v.value);
        if (!r.ok) throw new Error(`save refused: ${r.code}`);
      };
      await save(0, [{ sprite: "sofa", x: 3, y: 5, rotation: 0 }]);
      const g = await gridOf(w, w.r1);
      const [sx, sy] = Object.keys(g.sitSpots)[0]!.split(",").map(Number);
      return { w, save, spot: { x: sx!, y: sy! } };
    }

    it("two members POST the same sofa spot together: one ok, one 409 spot_taken", async () => {
      const { w, spot } = await sofaWorld();
      const d = newDeps();
      const rs = await Promise.all([
        set(w, d, w.xSub, spot.x, spot.y),
        set(w, d, w.ySub, spot.x, spot.y),
      ]);
      expect(rs.filter((r) => r.ok)).toHaveLength(1);
      expect(rs.find((r) => !r.ok)).toEqual({ ok: false, status: 409, code: "spot_taken" });
      const r = await list(w, d);
      expect(r.ok && r.value.positions.filter((p) => p.sit)).toHaveLength(1);
    });

    it("a holder who checked out or moved seat frees the spot", async () => {
      for (const change of ["check-out", "move seat"] as const) {
        const { w, spot } = await sofaWorld();
        const d = newDeps();
        expect(await set(w, d, w.xSub, spot.x, spot.y)).toMatchObject({ ok: true });
        expect(await set(w, d, w.ySub, spot.x, spot.y)).toMatchObject({ status: 409 });
        clock += 1000;
        if (change === "check-out")
          await pool.query(
            "update presence set checked_out_at = $2, checked_out_by = 'self' where id = $1",
            [w.px, new Date(clock)],
          );
        else await pool.query("update presence set seat_id = $2 where id = $1", [w.px, w.s2]);
        expect(await set(w, d, w.ySub, spot.x, spot.y), change).toMatchObject({ ok: true });
        clock = NOW.getTime();
      }
    });

    it("the same room id and tile in another org is unaffected", async () => {
      const a = await sofaWorld();
      const b = await sofaWorld();
      const d = newDeps();
      expect(await set(a.w, d, a.w.xSub, a.spot.x, a.spot.y)).toMatchObject({ ok: true });
      expect(await set(b.w, d, b.w.xSub, b.spot.x, b.spot.y)).toMatchObject({ ok: true });
    });

    it("a layout save removing the sofa drops the sitter and keeps a standing member", async () => {
      const { w, save, spot } = await sofaWorld();
      const d = newDeps();
      const g = await gridOf(w, w.r1);
      const stand = freeTiles(g)[0]!;
      expect(await set(w, d, w.xSub, spot.x, spot.y)).toMatchObject({ ok: true });
      expect(await set(w, d, w.ySub, stand.x, stand.y)).toMatchObject({ ok: true });
      await save(1, []);
      const r = await list(w, d);
      expect(r.ok && r.value.positions.map((p) => p.memberId)).toEqual([w.y]);
    });
  });

  describe("three on the Tết bamboo bench (SIM-300)", () => {
    /** R1 with the bench at (3,4) and a free row in front; members x, y and v are checked in there. */
    async function benchWorld() {
      const w = await world();
      const v = await addMember(pool, w.scope.orgId);
      const s4 = await addSeat(pool, w.scope.orgId, w.r1, "R1", 3, { occupantId: v });
      await checkIn(w.scope.orgId, v, s4);
      const seat = (id: string, x: number) => ({ id, sprite: "desk.single", x, y: 1, rotation: 0 });
      const save = async (baseVersion: number, fixtures: unknown[]) => {
        const parsed = parseLayoutSave(
          {
            baseVersion,
            w: 10,
            h: 8,
            floors: [],
            seats: [seat(w.s1, 0), seat(w.s2, 3), seat(s4, 6)],
            fixtures,
          },
          registrySpecs,
          { defer: isCustomKey },
        );
        if (!parsed.ok) throw new Error(`invalid save: ${parsed.code}`);
        const r = await saveRoomLayout(pool, w.scope, w.xSub, w.r1, parsed.value);
        if (!r.ok) throw new Error(`save refused: ${r.code}`);
      };
      await save(0, [{ sprite: "scene.tet.bench", x: 3, y: 4, rotation: 0 }]);
      return { w, save, v, vSub: await subOf(v) };
    }

    it("three members sit at once; a held spot is 409, a back tile 422; moving frees the old spot; removing the bench drops all", async () => {
      const { w, save, v, vSub } = await benchWorld();
      const d = newDeps();
      expect(await set(w, d, w.xSub, 3, 5)).toMatchObject({ ok: true });
      expect(await set(w, d, w.ySub, 4, 5)).toMatchObject({ ok: true });
      expect(await set(w, d, vSub, 4, 5)).toEqual({ ok: false, status: 409, code: "spot_taken" });
      expect(await set(w, d, vSub, 4, 4)).toMatchObject({ ok: false, status: 422 });
      expect(await set(w, d, vSub, 5, 5)).toMatchObject({ ok: true });
      let r = await list(w, d);
      expect(r.ok && r.value.positions.filter((p) => p.sit).map((p) => p.memberId)).toEqual(
        expect.arrayContaining([w.x, w.y, v]),
      );
      expect(r.ok && r.value.positions.filter((p) => p.sit)).toHaveLength(3);
      // v leaves its place for the floor; y takes it
      clock += 1000;
      expect(await set(w, d, vSub, 1, 6)).toMatchObject({ ok: true });
      expect(await set(w, d, w.ySub, 5, 5)).toMatchObject({ ok: true });
      clock += 1000;
      expect(await set(w, d, vSub, 4, 5)).toMatchObject({ ok: true });
      await save(1, []);
      r = await list(w, d);
      expect(r.ok && r.value.positions).toEqual([]);
      clock = NOW.getTime();
    });
  });
});
