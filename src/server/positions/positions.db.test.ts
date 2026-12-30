import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { catalogSpecs, isCustomKey, registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid, type WalkGrid } from "@/lib/sprites/walk-path";
import { parseLayoutSave } from "@/lib/validate/layout";
import type { OrgScope } from "@/server/http/org-scope";
import { getRoomLayout } from "@/server/layout/layout";
import { saveRoomLayout } from "@/server/layout/save";
import { addSeats, deleteSeat } from "@/server/seats/seats";
import { checkOut, type Fighter } from "@/test/db/pet-battle";
import {
  addFinishedRound,
  addPlayer,
  addTable,
  bet,
  cancel,
  opened,
  roundOf,
  xidachCounts,
  xidachLedger,
  xidachWorld,
} from "@/test/db/xidach";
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

async function checkInLobby(orgId: string, member: string, room: string) {
  await pool.query(
    `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
     values ($1, $2, null, $3, '2026-12-01'::date, '2026-12-01T01:00:00Z', 'self')`,
    [orgId, member, room],
  );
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

  describe("places of a scene and the 10-minute takeover (SIM-298)", () => {
    const LIMIT = 600_000;

    /** R1 with the scene at (3,4); `n` members checked in there, `subs` in the order x, y, then the added ones. */
    async function sceneWorld(sprite: string, n = 4) {
      clock = NOW.getTime();
      const w = await world();
      const seats = [w.s1, w.s2];
      const members = [w.x, w.y];
      const py = await one("select id from presence where org_id = $1 and member_id = $2", [
        w.scope.orgId,
        w.y,
      ]);
      const presence: string[] = [w.px, py.id as string];
      for (let i = 3; i <= n; i++) {
        const m = await addMember(pool, w.scope.orgId);
        const s = await addSeat(pool, w.scope.orgId, w.r1, "R1", i, { occupantId: m });
        presence.push(await checkIn(w.scope.orgId, m, s));
        members.push(m);
        seats.push(s);
      }
      const save = async (baseVersion: number, fixtures: unknown[]) => {
        const parsed = parseLayoutSave(
          {
            baseVersion,
            w: 10,
            h: 8,
            floors: [],
            seats: seats.map((id, i) => ({
              id,
              sprite: "desk.single",
              x: i * 2,
              y: 1,
              rotation: 0,
            })),
            fixtures,
          },
          registrySpecs,
          { defer: isCustomKey },
        );
        if (!parsed.ok) throw new Error(`invalid save: ${parsed.code}`);
        const r = await saveRoomLayout(pool, w.scope, w.xSub, w.r1, parsed.value);
        if (!r.ok) throw new Error(`save refused: ${r.code}`);
      };
      await save(0, [{ sprite, x: 3, y: 4, rotation: 0 }]);
      const subs = await Promise.all(members.map(subOf));
      return { w, save, members, subs, presence };
    }

    type S = Awaited<ReturnType<typeof sceneWorld>>;
    const post = (s: S, d: Positions, i: number, x: number, anySpot?: true, sit = true) =>
      setOwnPosition(
        pool,
        s.w.scope,
        s.subs[i]!,
        "member",
        "user",
        s.w.r1,
        { kind: "move", x, y: 5, sit, ...(anySpot ? { anySpot } : {}) },
        new Date(clock),
        d,
      );
    const tileOf = async (p: ReturnType<typeof post>) => {
      const r = await p;
      return r.ok ? r.value.position?.x : r.code;
    };
    const stored = (s: S, d: Positions) =>
      d.store
        .list(s.w.scope.orgId, s.w.r1)
        .map((e) => [s.members.indexOf(e.memberId), e.x, e.heldSince - NOW.getTime()])
        .sort((a, b) => a[0]! - b[0]!);
    /** Members 0, 1, 2 step in at 0 s, 1 s and 2 s. */
    async function fill(s: S, d: Positions) {
      for (const i of [0, 1, 2]) {
        clock = NOW.getTime() + i * 1000;
        expect(await post(s, d, i, 3 + i)).toMatchObject({ ok: true });
      }
    }

    it.each(["scene.tet", "scene.tet.bench"])(
      "%s: a held place is 409 without anySpot; a full scene gives the oldest place past 10 minutes",
      async (sprite) => {
        const s = await sceneWorld(sprite);
        const d = newDeps();
        await fill(s, d);
        const before = stored(s, d);
        clock = NOW.getTime() + LIMIT;
        expect(await tileOf(post(s, d, 3, 3, true))).toBe("spot_taken");
        expect(stored(s, d)).toEqual(before);
        clock += 5000;
        expect(await tileOf(post(s, d, 3, 3))).toBe("spot_taken");
        // the asked place is the youngest one; the oldest is given
        expect(await tileOf(post(s, d, 3, 5, true))).toBe(3);
        expect(stored(s, d).map((e) => [e[0], e[1]])).toEqual([
          [1, 4],
          [2, 5],
          [3, 3],
        ]);
        // the displaced member gets another old place, not the one just lost
        expect(await tileOf(post(s, d, 0, 3, true))).toBe(4);
        const r = await list(s.w, d);
        expect(r.ok && r.value.positions.every((p) => !("heldSince" in p))).toBe(true);
        clock = NOW.getTime();
      },
    );

    it("a repeated write and a layout re-check keep the held time; a move or a new check-in restarts it", async () => {
      const s = await sceneWorld("scene.tet");
      const d = newDeps();
      expect(await tileOf(post(s, d, 0, 3))).toBe(3);
      clock += 1000;
      expect(await tileOf(post(s, d, 0, 3))).toBe(3);
      await s.save(1, [{ sprite: "scene.tet", x: 3, y: 4, rotation: 0 }]);
      await list(s.w, d);
      expect(stored(s, d)).toEqual([[0, 3, 0]]);
      expect(await tileOf(post(s, d, 0, 4))).toBe(4);
      expect(stored(s, d)).toEqual([[0, 4, 1000]]);
      clock += 1000;
      await pool.query("update presence set checked_in_at = $2 where id = $1", [
        s.presence[0],
        "2026-12-01T02:00:00Z",
      ]);
      expect(await tileOf(post(s, d, 0, 4))).toBe(4);
      expect(stored(s, d)).toEqual([[0, 4, 2000]]);
      clock = NOW.getTime();
    });

    it("another free place is given and nobody is cleared; two takers at once never share a place", async () => {
      const s = await sceneWorld("scene.tet", 5);
      const d = newDeps();
      expect(await tileOf(post(s, d, 0, 3))).toBe(3);
      expect(await tileOf(post(s, d, 1, 3, true))).toBe(4);
      expect(await tileOf(post(s, d, 2, 5))).toBe(5);
      clock = NOW.getTime() + LIMIT + 1000;
      const [a, b] = await Promise.all([
        tileOf(post(s, d, 3, 3, true)),
        tileOf(post(s, d, 4, 3, true)),
      ]);
      expect(a).not.toBe(b);
      expect(stored(s, d)).toHaveLength(3);
      clock = NOW.getTime();
    });

    it("a checked-out holder counts as free; a removed or moved scene frees the places; a standing tile is sit only", async () => {
      const s = await sceneWorld("scene.tet");
      const d = newDeps();
      await fill(s, d);
      await pool.query(
        "update presence set checked_out_at = $2, checked_out_by = 'self' where id = $1",
        [s.presence[1], new Date(clock)],
      );
      clock += 1000;
      expect(await tileOf(post(s, d, 3, 3, true))).toBe(4);
      expect(await tileOf(post(s, d, 0, 3, undefined, false))).toBe("position_invalid");
      await s.save(1, [{ sprite: "scene.tet", x: 6, y: 4, rotation: 0 }]);
      const r = await list(s.w, d);
      expect(r.ok && r.value.positions).toEqual([]);
      clock = NOW.getTime();
    });

    it("with two scenes, a full one takes over only its own places, and each keeps its holders (SIM-308)", async () => {
      const s = await sceneWorld("scene.tet", 5);
      const d = newDeps();
      const a = { sprite: "scene.tet", x: 3, y: 4, rotation: 0 };
      const b = { sprite: "scene.tet", x: 6, y: 4, rotation: 0 };
      await s.save(1, [a, b]);
      // Member 3 takes a place of B first, so B's holder is the oldest of the room.
      expect(await tileOf(post(s, d, 3, 6))).toBe(6);
      for (const i of [0, 1, 2]) {
        clock = NOW.getTime() + (i + 1) * 1000;
        expect(await tileOf(post(s, d, i, 3 + i))).toBe(3 + i);
      }
      // A full, B with two free places: exactly 10 minutes is still 409, and nothing goes to B.
      clock = NOW.getTime() + LIMIT + 1000;
      expect(await tileOf(post(s, d, 4, 3, true))).toBe("spot_taken");
      clock += 1;
      expect(await tileOf(post(s, d, 4, 4, true))).toBe(3);
      expect(stored(s, d).map((e) => [e[0], e[1]])).toEqual([
        [1, 4],
        [2, 5],
        [3, 6],
        [4, 3],
      ]);
      // From A to B: the place in A is free again.
      expect(await tileOf(post(s, d, 1, 7))).toBe(7);
      expect(await tileOf(post(s, d, 0, 4))).toBe(4);
      const held = () => stored(s, d).filter((e) => e[1]! >= 6);
      const inB = held();
      // Moving, then removing A keeps B's holders and their held times.
      await s.save(2, [{ ...a, x: 0 }, b]);
      await list(s.w, d);
      expect(held()).toEqual(inB);
      expect(stored(s, d)).toEqual(inB);
      await s.save(3, [b]);
      await list(s.w, d);
      expect(stored(s, d)).toEqual(inB);
      clock = NOW.getTime();
    });

    it("anySpot never takes a sofa or a public chair, however long they are held", async () => {
      const s = await sceneWorld("scene.tet");
      const d = newDeps();
      await s.save(1, [
        { sprite: "scene.tet", x: 3, y: 4, rotation: 0 },
        { sprite: "sofa", x: 0, y: 6, rotation: 0 },
        { sprite: "chair.public", x: 6, y: 6, rotation: 0 },
      ]);
      const at = (i: number, x: number, anySpot?: true) =>
        setOwnPosition(
          pool,
          s.w.scope,
          s.subs[i]!,
          "member",
          "user",
          s.w.r1,
          { kind: "move", x, y: 6, sit: true, ...(anySpot ? { anySpot } : {}) },
          new Date(clock),
          d,
        );
      expect(await at(0, 0)).toMatchObject({ ok: true });
      expect(await at(1, 6)).toMatchObject({ ok: true });
      clock = NOW.getTime() + LIMIT * 2;
      const before = stored(s, d);
      for (const x of [0, 6]) {
        expect(await at(2, x, true)).toEqual({ ok: false, status: 409, code: "spot_taken" });
      }
      expect(stored(s, d)).toEqual(before);
      clock = NOW.getTime();
    });

    it("in a lobby the oldest place past 10 minutes is taken over too", async () => {
      clock = NOW.getTime();
      const w = await world();
      const lobby = await addRoom(pool, w.orgId, "LB", { seatCounter: 0 });
      await pool.query("update rooms set lobby = true where id = $1", [lobby]);
      const parsed = parseLayoutSave(
        {
          baseVersion: 0,
          w: 10,
          h: 8,
          floors: [],
          seats: [],
          fixtures: [{ sprite: "scene.tet", x: 3, y: 4, rotation: 0 }],
        },
        registrySpecs,
        { defer: isCustomKey },
      );
      if (!parsed.ok) throw new Error(`invalid save: ${parsed.code}`);
      const saved = await saveRoomLayout(pool, w.scope, w.xSub, lobby, parsed.value);
      if (!saved.ok) throw new Error(`save refused: ${saved.code}`);
      const d = newDeps();
      const subs: string[] = [];
      for (let i = 0; i < 4; i++) {
        const m = await addMember(pool, w.scope.orgId);
        await checkInLobby(w.orgId, m, lobby);
        subs.push(await subOf(m));
      }
      const post = (i: number, x: number, anySpot?: true) =>
        setOwnPosition(
          pool,
          w.scope,
          subs[i]!,
          "member",
          "user",
          lobby,
          { kind: "move", x, y: 5, sit: true, ...(anySpot ? { anySpot } : {}) },
          new Date(clock),
          d,
        );
      for (const i of [0, 1, 2]) {
        clock = NOW.getTime() + i * 1000;
        expect(await post(i, 3 + i)).toMatchObject({ ok: true });
      }
      clock = NOW.getTime() + LIMIT + 5000;
      expect(await post(3, 5, true)).toMatchObject({ ok: true, value: { position: { x: 3 } } });
      expect(d.store.list(w.scope.orgId, lobby)).toHaveLength(3);
      clock = NOW.getTime();
    });

    it("the same places in another org are unaffected", async () => {
      const a = await sceneWorld("scene.tet");
      const b = await sceneWorld("scene.tet");
      const d = newDeps();
      await fill(a, d);
      clock = NOW.getTime() + LIMIT * 2;
      expect(await tileOf(post(b, d, 0, 3, true))).toBe(3);
      expect(stored(a, d)).toHaveLength(3);
      clock = NOW.getTime();
    });
  });
});

describe("xì dách chairs (db, SIM-303)", () => {
  // The set's top left tile is (4, 4): banker, then player seats 1 to 6.
  const CHAIRS = [
    [7, 4],
    [5, 4],
    [9, 4],
    [4, 6],
    [10, 6],
    [6, 8],
    [8, 8],
  ] as const;
  const REFUSED = { ok: false, status: 409, code: "not_your_chair" };

  /** A layout save through the service: every seat of the room along the top and bottom rows, plus `fixtures`. */
  async function saveRoom(f: Fighter, fixtures: unknown[]) {
    const { rows: room } = await pool.query("select layout_version from rooms where id = $1", [
      f.w.room,
    ]);
    const { rows: seats } = await pool.query(
      "select id from seats where room_id = $1 order by seq",
      [f.w.room],
    );
    const parsed = parseLayoutSave(
      {
        baseVersion: room[0].layout_version,
        w: 20,
        h: 14,
        floors: [],
        seats: seats.map((s, i) => ({
          id: s.id,
          sprite: "desk.single",
          x: (i % 6) * 3,
          y: i < 6 ? 0 : 12,
          rotation: 0,
        })),
        fixtures,
      },
      registrySpecs,
      { defer: isCustomKey },
    );
    if (!parsed.ok) throw new Error(`invalid save: ${parsed.code}`);
    const r = await saveRoomLayout(
      pool,
      f.w.scope,
      f.sub,
      f.w.room,
      parsed.value,
      "table.xidach.large",
    );
    if (!r.ok) throw new Error(`save refused: ${r.code}`);
  }
  const largeSet = (x = 4, y = 4) => ({ sprite: "table.xidach.large", x, y, rotation: 0 });

  /** An org whose room holds the large set, and `n` members checked in there with nobody away from their seat. */
  async function chairWorld(n: number) {
    const w = await xidachWorld(pool);
    const all: Fighter[] = [];
    for (let i = 0; i < n; i++) all.push(await addPlayer(w, { balance: 500 }));
    return { w, all };
  }
  async function enlarge(f: Fighter) {
    await saveRoom(f, [largeSet()]);
    f.w.deps.store.clearRoom(f.w.orgId, f.w.room);
  }

  const sit = (f: Fighter, chair: number, room = f.w.room) =>
    setOwnPosition(
      pool,
      f.w.scope,
      f.sub,
      "member",
      "user",
      room,
      { kind: "move", x: CHAIRS[chair]![0], y: CHAIRS[chair]![1], sit: true },
      new Date(),
      f.w.deps,
    );
  const entry = (f: Fighter) => f.w.deps.store.get(f.w.orgId, f.w.room, f.id);
  const listed = async (f: Fighter) => {
    const r = await listRoomPositions(
      pool,
      f.w.scope,
      f.sub,
      "user",
      f.w.room,
      new Date(),
      f.w.deps,
    );
    if (!r.ok) throw new Error(r.code);
    return r.value.positions;
  };

  it("two bets at once give seats 1 and 2 and both sit; the banker sits, an onlooker does not", async () => {
    const { all } = await chairWorld(4);
    const [banker, a, b, other] = all as [Fighter, Fighter, Fighter, Fighter];
    const id = await opened(banker);
    const rs = await Promise.all([bet(a, id), bet(b, id)]);
    rs.forEach(roundOf);
    await enlarge(banker);
    const { rows } = await pool.query(
      "select member_id, seat from xidach_hands where round_id = $1 order by seat",
      [id],
    );
    expect(rows.map((r) => r.seat)).toEqual([1, 2]);
    const [one_, two] = rows[0].member_id === a.id ? [a, b] : [b, a];
    expect(await sit(one_!, 2)).toEqual(REFUSED);
    expect(await sit(other, 0)).toEqual(REFUSED);
    expect(await sit(other, 6)).toEqual(REFUSED);
    const both = await Promise.all([sit(one_!, 1), sit(two!, 2)]);
    expect(both.every((r) => r.ok)).toBe(true);
    expect((await sit(banker, 0)).ok).toBe(true);
    expect(await listed(other)).toHaveLength(3);
  });

  it("a new round over old sitters: the new owners get the chairs, the others stand beside them", async () => {
    const { all } = await chairWorld(4);
    const [a, b, c, d] = all as [Fighter, Fighter, Fighter, Fighter];
    await enlarge(a);
    await addFinishedRound(a, b, a.w.room, 9_000);
    expect((await sit(a, 0)).ok).toBe(true);
    expect((await sit(b, 1)).ok).toBe(true);
    // A round that ended later is the room's current one, though the first is still in its reveal.
    await addFinishedRound(c, d, c.w.room, 1_000);
    const seatOne = entry(b)!;
    b.w.deps.store.clear(b.w.orgId, b.w.room, b.id);
    expect(await sit(b, 1)).toEqual(REFUSED);
    b.w.deps.store.set(b.w.orgId, b.w.room, seatOne);
    expect((await sit(c, 0)).ok).toBe(true);
    expect((await sit(d, 1)).ok).toBe(true);
    for (const [f, chair] of [
      [a, 0],
      [b, 1],
    ] as const) {
      const e = entry(f)!;
      expect(e).toMatchObject({ sit: false });
      expect(e.chair).toBeUndefined();
      expect(Math.abs(e.x - CHAIRS[chair][0]) + Math.abs(e.y - CHAIRS[chair][1])).toBe(1);
    }
    expect(await listed(a)).toHaveLength(4);
  });

  it("after a cancel the sitter stays and nobody else sits", async () => {
    const { all } = await chairWorld(2);
    const [banker, other] = all as [Fighter, Fighter];
    const id = await opened(banker);
    await enlarge(banker);
    expect((await sit(banker, 0)).ok).toBe(true);
    roundOf(await cancel(banker, id));
    expect(await sit(other, 0)).toEqual(REFUSED);
    expect((await sit(banker, 0)).ok).toBe(true);
    expect(entry(banker)).toMatchObject({ sit: true, chair: { index: 0 } });
  });

  it.each([
    [9_000, true],
    [11_000, false],
  ])("a round that ended %i ms ago: may sit is %s", async (ago, ok) => {
    const { all } = await chairWorld(2);
    const [a, b] = all as [Fighter, Fighter];
    await enlarge(a);
    await addFinishedRound(a, b, a.w.room, ago);
    expect((await sit(a, 0)).ok).toBe(ok);
    expect((await sit(b, 1)).ok).toBe(ok);
  });

  it("the round of another room or another org gives no chair; another org cannot reach the room", async () => {
    const { w, all } = await chairWorld(2);
    const [a, b] = all as [Fighter, Fighter];
    await enlarge(a);
    const other = await addTable(w, "X02");
    await addFinishedRound(a, b, other, 1_000);
    expect(await sit(a, 0)).toEqual(REFUSED);
    expect(await sit(b, 1)).toEqual(REFUSED);

    await addFinishedRound(a, b, w.room, 1_000);
    // Another org's live round stored for the same room id must not hide this org's round.
    const x = await chairWorld(1);
    await pool.query(
      `insert into xidach_rounds (org_id, room_id, banker_id, min_bet, max_bet, bank, request_id, deadline_at)
       values ($1, $2, $3, 1, 50, 100, gen_random_uuid(), now() + interval '1 minute')`,
      [x.w.orgId, w.room, x.all[0]!.id],
    );
    expect((await sit(a, 0)).ok).toBe(true);
    expect((await sit(b, 1)).ok).toBe(true);
    expect(await sit(x.all[0]!, 0, w.room)).toMatchObject({ status: 404 });
  });

  it("check-out, a table move and a removal empty the chairs; the round, hands and ledger stay", async () => {
    const { w, all } = await chairWorld(3);
    const [banker, a, b] = all as [Fighter, Fighter, Fighter];
    const id = await opened(banker);
    roundOf(await bet(a, id));
    roundOf(await bet(b, id));
    await enlarge(banker);
    for (const [f, chair] of [
      [banker, 0],
      [a, 1],
      [b, 2],
    ] as const)
      expect((await sit(f, chair)).ok).toBe(true);
    const stored = async () => ({
      round: (await pool.query("select * from xidach_rounds where id = $1", [id])).rows,
      hands: (
        await pool.query("select * from xidach_hands where round_id = $1 order by seat", [id])
      ).rows,
      ledger: await xidachLedger(w),
      counts: await xidachCounts(w),
    });
    const before = await stored();

    await checkOut(b);
    expect((await listed(a)).map((p) => p.memberId).sort()).toEqual([banker.id, a.id].sort());
    // Moved two tiles left: the banker's old tile is now seat 2's chair, so nobody keeps a place.
    await saveRoom(a, [largeSet(2, 4)]);
    expect(await listed(a)).toEqual([]);
    await saveRoom(a, [largeSet()]);
    expect((await sit(banker, 0)).ok).toBe(true);
    expect((await sit(a, 1)).ok).toBe(true);
    await saveRoom(a, []);
    expect(await listed(a)).toEqual([]);
    expect(await stored()).toEqual(before);
  });
});
