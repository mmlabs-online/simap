import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { derivedCharacter } from "@/lib/character-look/resolve";
import { spawnTile } from "@/lib/presence/spawn";
import { toMapView } from "@/lib/sprites/map-view";
import { catalogSpecs, registrySpecs } from "@/lib/sprites/item-spec";
import { walkGrid } from "@/lib/sprites/walk-path";
import { readLookOptions } from "@/server/character-options/look-options";
import { getRoomLayout } from "@/server/layout/layout";
import { addMember, addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { sendEmote } from "@/server/emotes/emotes";
import { checkKioskReach } from "@/server/lottery/near";
import { deactivateMember } from "@/server/members/manage";
import { addToLounge } from "@/server/music/lounge";
import { createLoungeStore } from "@/server/music/lounge-store";
import { createPlaybackStore, createRoomQueue } from "@/server/music/playback-store";
import { createEmoteLimiter, createEmoteStore, type Emotes } from "@/server/realtime/emotes";
import { listRoomPositions, setOwnPosition } from "@/server/positions/positions";
import {
  createGridCache,
  createMoveLimiter,
  createPositionStore,
  type Positions,
} from "@/server/realtime/positions";
import { disableRoom, getDisableImpact } from "@/server/rooms/disable";
import { deleteRoom } from "@/server/rooms/rooms";
import { getMyPresence, setPresenceStatus } from "./presence";
import { listRoomPresence } from "./read";
import { lobbySpawn } from "./spawn";

// SIM-227: presence reads the room from presence.room_id; a seatless row in a lobby is active (PRE-16).
let pool: pg.Pool;
const NOW = new Date();
const TODAY = workDateUtc7(NOW);

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const count = async (sql: string, values: unknown[]) =>
  (await one(`select count(*)::int as n from ${sql}`, values)).n as number;
const subOf = async (id: string) =>
  (await one("select sub from members where id = $1", [id])).sub as string;
const audits = (orgId: string, action: string) =>
  pool
    .query("select entity_id, meta from audit_log where org_id = $1 and action = $2", [
      orgId,
      action,
    ])
    .then((r) => r.rows);

/** Org with a seated room R1 (member x holds R1-01, checked in), a lobby L1, a plain room P1 and members y (lobby), z (plain). */
async function world() {
  const o = newOrg();
  const r1 = await addRoom(pool, o.orgId, "R1", { seatCounter: 1 });
  const lobby = await addRoom(pool, o.orgId, "L1");
  const plain = await addRoom(pool, o.orgId, "P1");
  await pool.query("update rooms set lobby = true where id = $1", [lobby]);
  const [x, y, z, admin] = [
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
    await addMember(pool, o.orgId),
  ];
  const s1 = await addSeat(pool, o.orgId, r1, "R1", 1, { occupantId: x });
  return {
    ...o,
    r1,
    lobby,
    plain,
    x,
    y,
    z,
    admin,
    s1,
    ySub: await subOf(y),
    zSub: await subOf(z),
    xSub: await subOf(x),
    adminSub: await subOf(admin),
  };
}
type W = Awaited<ReturnType<typeof world>>;

const seatless = async (orgId: string, member: string, room: string, day = TODAY) =>
  (
    await one(
      `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
       values ($1, $2, null, $3, $4::date, now(), 'self') returning id`,
      [orgId, member, room, day],
    )
  ).id as string;
const seated = async (orgId: string, member: string, seat: string) =>
  (
    await one(
      `insert into presence (org_id, member_id, seat_id, room_id, work_date, checked_in_at, source)
       values ($1, $2, $3, (select room_id from seats where org_id = $1 and id = $3), $4::date, now(), 'self') returning id`,
      [orgId, member, seat, TODAY],
    )
  ).id as string;
const row = (id: string) => one("select * from presence where id = $1", [id]);

const emotes = (): Emotes => {
  const now = () => Date.now();
  return { store: createEmoteStore({ now }), limiter: createEmoteLimiter({ now }) };
};

const positionDeps = (): Positions => ({
  store: createPositionStore({ now: () => Date.now() }),
  limiter: createMoveLimiter({ now: () => Date.now() }),
  grids: createGridCache(),
});

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("presence reads (db): lobby rows", () => {
  it("L1 lobby seatless row is active: getMyPresence returns the lobby, seat fields null; recent lists it", async () => {
    const w = await world();
    await seatless(w.orgId, w.y, w.lobby);
    const r = await getMyPresence(pool, w.scope, w.ySub, NOW);
    expect(r.presence).toMatchObject({
      roomId: w.lobby,
      roomCode: "L1",
      seatId: null,
      seatCode: null,
    });
    expect(r.recent.map((x) => x.roomId)).toEqual([w.lobby]);
  });

  it("L2 listRoomPresence(lobby) lists the member with null seat fields; a seated room's list is unchanged", async () => {
    const w = await world();
    await seatless(w.orgId, w.y, w.lobby);
    await seated(w.orgId, w.x, w.s1);
    const lob = await listRoomPresence(pool, w.scope, "user", w.lobby, NOW);
    expect(lob.ok && lob.value.members).toMatchObject([
      { memberId: w.y, seatId: null, seatCode: null },
    ]);
    const look = derivedCharacter(w.y, await readLookOptions(pool, w.scope));
    expect(lob.ok && lob.value.members[0]!.character).toEqual(look);
    const r1 = await listRoomPresence(pool, w.scope, "user", w.r1, NOW);
    expect(r1.ok && r1.value.members).toMatchObject([
      { memberId: w.x, seatId: w.s1, seatCode: "R1-01" },
    ]);
    expect(r1.ok && r1.value.members.every((m) => !("character" in m) && !("pet" in m))).toBe(true);
  });

  it("L3 seatless row in a non-lobby room is never active", async () => {
    const w = await world();
    await seatless(w.orgId, w.z, w.plain);
    expect((await getMyPresence(pool, w.scope, w.zSub, NOW)).presence).toBeNull();
    const list = await listRoomPresence(pool, w.scope, "user", w.plain, NOW);
    expect(list.ok && list.value.members).toEqual([]);
    const impact = await getDisableImpact(pool, w.scope, w.plain);
    expect(impact.ok && impact.value.activeCheckIns).toBe(0);
    expect(await setPresenceStatus(pool, w.scope, w.zSub, "busy", NOW)).toMatchObject({
      ok: false,
      status: 409,
      code: "not_checked_in",
    });
    expect(
      await sendEmote(pool, w.scope, w.zSub, "member", "user", w.plain, "wave", NOW, emotes()),
    ).toMatchObject({ ok: false, status: 409, code: "not_checked_in" });
  });

  it("L4 deactivateMember ends the lobby row with system and audits it with seat null", async () => {
    const w = await world();
    const id = await seatless(w.orgId, w.y, w.lobby);
    const r = await deactivateMember(pool, w.scope, w.adminSub, w.y, true);
    expect(r.ok).toBe(true);
    const p = await row(id);
    expect(p.checked_out_at).not.toBeNull();
    expect(p.checked_out_by).toBe("system");
    const a = await audits(w.orgId, "presence.system_check_out");
    expect(a).toHaveLength(1);
    expect(a[0].meta).toMatchObject({ reason: "member_deactivated", seat: null });
  });

  it("L5 getDisableImpact counts the lobby check-in, then disableRoom ends it with system", async () => {
    const w = await world();
    const id = await seatless(w.orgId, w.y, w.lobby);
    const impact = await getDisableImpact(pool, w.scope, w.lobby);
    expect(impact.ok && impact.value.activeCheckIns).toBe(1);
    expect((await disableRoom(pool, w.scope, w.adminSub, w.lobby)).ok).toBe(true);
    expect((await row(id)).checked_out_by).toBe("system");
    const a = await audits(w.orgId, "presence.system_check_out");
    expect(a).toHaveLength(1);
    expect(a[0].meta).toMatchObject({ reason: "room_disabled", seat: null });
  });

  it("L6 deleteRoom(force) on the lobby audits the system check-out and the row is gone by cascade", async () => {
    const w = await world();
    const id = await seatless(w.orgId, w.y, w.lobby);
    expect((await deleteRoom(pool, w.scope, w.adminSub, w.lobby, true)).ok).toBe(true);
    const a = await audits(w.orgId, "presence.system_check_out");
    expect(a).toHaveLength(1);
    expect(a[0].meta).toMatchObject({ reason: "room_deleted", seat: null });
    expect(await row(id)).toBeUndefined();
  });

  it("L7 setPresenceStatus on a lobby row sets the status and returns seatId null; null clears it", async () => {
    const w = await world();
    const id = await seatless(w.orgId, w.y, w.lobby);
    const set = await setPresenceStatus(pool, w.scope, w.ySub, "busy", NOW);
    expect(set).toMatchObject({ ok: true, value: { seatId: null, status: "busy" } });
    expect((await row(id)).status_key).toBe("busy");
    const clear = await setPresenceStatus(pool, w.scope, w.ySub, null, NOW);
    expect(clear).toMatchObject({ ok: true, value: { seatId: null, status: null } });
    expect((await row(id)).status_key).toBeNull();
  });

  it("L8 sendEmote, setOwnPosition and listRoomPositions accept the lobby member; another room is 422", async () => {
    const w = await world();
    await seatless(w.orgId, w.y, w.lobby);
    await pool.query("select map_items_seed($1)", [w.orgId]);
    const emote = (room: string) =>
      sendEmote(pool, w.scope, w.ySub, "member", "user", room, "wave", NOW, emotes());
    expect(await emote(w.lobby)).toMatchObject({ ok: true });
    expect(await emote(w.r1)).toMatchObject({
      ok: false,
      status: 422,
      code: "not_checked_in_here",
    });

    const deps = positionDeps();
    const move = (room: string, x: number, y: number) =>
      setOwnPosition(
        pool,
        w.scope,
        w.ySub,
        "member",
        "user",
        room,
        { kind: "move", x, y },
        NOW,
        deps,
      );
    // A tile on the empty default layout; the grid decides whether it is free, so try a few.
    let placed = false;
    for (let x = 0; x < 4 && !placed; x++) placed = (await move(w.lobby, x, 1)).ok;
    expect(placed).toBe(true);
    const list = await listRoomPositions(pool, w.scope, w.ySub, "user", w.lobby, NOW, deps);
    expect(list.ok && list.value.positions.map((p) => p.memberId)).toEqual([w.y]);
    expect(await move(w.r1, 1, 1)).toMatchObject({
      ok: false,
      status: 422,
      code: "not_checked_in_here",
    });
  });

  it("L9 lounge gate does not refuse a seatless lobby member", async () => {
    const w = await world();
    await seatless(w.orgId, w.y, w.lobby);
    await pool.query("update rooms set music_lounge = true where id = $1", [w.lobby]);
    const deps = { store: createPlaybackStore(), queue: createRoomQueue(), now: Date.now };
    const r = await addToLounge(
      pool,
      w.scope,
      w.ySub,
      "member",
      "user",
      w.lobby,
      randomUUID(),
      { requestId: null, expectedPrice: null },
      deps,
      createLoungeStore(),
    );
    // The check-in gate passed: the missing track is the refusal.
    expect(r).toMatchObject({ ok: false, status: 404, code: "not_found" });
  });

  it("K1 kiosk reach for a lobby member with no stored position uses the spawn tile", async () => {
    const w = await world();
    await seatless(w.orgId, w.y, w.lobby);
    const c = await pool.connect();
    try {
      const spawn = (await lobbySpawn(c as never, w.scope, w.ySub, w.lobby, w.y))!;
      expect(spawn).not.toBeNull();
      const reach = (tileX: number, tileY: number) =>
        checkKioskReach(
          c as never,
          w.scope,
          w.ySub,
          "user",
          w.y,
          {
            roomId: w.lobby,
            roomCode: "L1",
            roomName: "Room L1",
            tileX,
            tileY,
            w: 1,
            h: 1,
            roomDisabled: false,
          },
          NOW,
          positionDeps(),
        );
      expect(await reach(spawn.x, spawn.y)).toEqual({ ok: true });
      // A kiosk 3 or more tiles away (either side along x; the default lobby is wider than 3).
      const farX = spawn.x >= 3 ? spawn.x - 3 : spawn.x + 3;
      expect(await reach(farX, spawn.y)).toMatchObject({ ok: false, status: 422, code: "too_far" });
    } finally {
      c.release();
    }
  });

  it("L10 R6: another org's lobby row is never read", async () => {
    const a = await world();
    const b = await world();
    await seatless(b.orgId, b.y, b.lobby);
    const list = await listRoomPresence(pool, a.scope, "user", b.lobby, NOW);
    expect(list).toMatchObject({ ok: false, status: 404 });
    const own = await listRoomPresence(pool, a.scope, "user", a.lobby, NOW);
    expect(own.ok && own.value.members).toEqual([]);
    const impact = await getDisableImpact(pool, a.scope, a.lobby);
    expect(impact.ok && impact.value.activeCheckIns).toBe(0);
    expect((await getMyPresence(pool, a.scope, b.ySub, NOW)).presence).toBeNull();
  });

  it("L11 a seated row whose seat is now occupied by someone else is not active", async () => {
    const w = await world();
    await seated(w.orgId, w.x, w.s1);
    await pool.query("update seats set occupant_id = $1 where id = $2", [w.z, w.s1]);
    expect((await getMyPresence(pool, w.scope, w.xSub, NOW)).presence).toBeNull();
    const list = await listRoomPresence(pool, w.scope, "user", w.r1, NOW);
    expect(list.ok && list.value.members).toEqual([]);
    expect(await count("presence where org_id = $1", [w.orgId])).toBe(1);
  });

  it("L12 client spawn parity: the GET layout answer builds the grid whose spawn tile equals lobbySpawn", async () => {
    const w = await world();
    await pool.query("select map_items_seed($1)", [w.orgId]);
    await pool.query("update rooms set grid_w = 12, grid_h = 8, layout_version = 1 where id = $1", [
      w.lobby,
    ]);
    const fixture = (key: string, x: number, y: number, rot: number) =>
      pool.query(
        `insert into layout_fixtures (org_id, room_id, kind, tile_x, tile_y, tile_rotation, sprite_key)
         values ($1, $2, null, $3, $4, $5, $6)`,
        [w.orgId, w.lobby, x, y, rot, key],
      );
    await fixture("door", 10, 2, 90);
    await fixture("door", 0, 5, 270);
    await fixture("plant.large", 4, 4, 0);
    await pool.query(
      "update map_items set hidden = true where org_id = $1 and builtin_key = 'plant.large'",
      [w.orgId],
    );
    const ids = [w.x, w.y, w.z, w.admin, randomUUID(), randomUUID()];
    const c = await pool.connect();
    try {
      const res = await getRoomLayout(pool as never, w.scope, w.ySub, w.lobby, "user");
      expect(res.ok).toBe(true);
      const view = toMapView(JSON.parse(JSON.stringify(res.ok ? res.value : null)))!;
      const grid = walkGrid(view.layout, catalogSpecs(view.items, registrySpecs), view.seatShapes);
      for (const id of ids) {
        const server = await lobbySpawn(c as never, w.scope, w.ySub, w.lobby, id);
        expect(server).not.toBeNull();
        expect(spawnTile(grid, id)).toEqual(server);
      }
    } finally {
      c.release();
    }
  });

  it("L13 R6: a lobby member's character uses only the token org's look options", async () => {
    const a = await world();
    const b = await world();
    await seatless(a.orgId, a.y, a.lobby);
    const read = async () => {
      const r = await listRoomPresence(pool, a.scope, "user", a.lobby, NOW);
      return r.ok ? r.value.members[0]!.character : undefined;
    };
    const before = await read();
    expect(before).toEqual(derivedCharacter(a.y, await readLookOptions(pool, a.scope)));
    await pool.query("select character_options_seed($1)", [b.orgId]);
    await pool.query("update character_colours set hidden = true where org_id = $1", [b.orgId]);
    expect(await read()).toEqual(before);
  });

  it("L14 a seatless row carries its pet; a seated row never does; no pet, an unknown id or another org's pet id has no pet key", async () => {
    const a = await world();
    const b = await world();
    const colour = async (orgId: string, key: string) =>
      (
        await one("select id from character_colours where org_id = $1 and builtin_key = $2", [
          orgId,
          key,
        ])
      ).id as string;
    const petOf = async (orgId: string) =>
      (
        await one(
          "select id from wardrobe_items where org_id = $1 and builtin_key = 'cat_orange'",
          [orgId],
        )
      ).id as string;
    const base = {
      skin: await colour(a.orgId, "skin.3"),
      hair: await colour(a.orgId, "hair.1"),
      shirt: await colour(a.orgId, "shirt.2"),
      pants: await colour(a.orgId, "pants.1"),
      style: (
        await one("select id from character_hair_styles where org_id = $1 and style_key = 5", [
          a.orgId,
        ])
      ).id as string,
    };
    const set = (member: string, v: object) =>
      pool.query("update members set pixel_look_v2 = $2::jsonb where id = $1", [
        member,
        JSON.stringify(v),
      ]);
    await seatless(a.orgId, a.y, a.lobby);
    await seated(a.orgId, a.x, a.s1);
    const lobbyRow = async () => {
      const r = await listRoomPresence(pool, a.scope, "user", a.lobby, NOW);
      return r.ok ? r.value.members[0]! : (undefined as never);
    };
    await set(a.y, base);
    const plain = await lobbyRow();
    expect(plain).not.toHaveProperty("pet");
    await set(a.y, { ...base, pet: await petOf(a.orgId) });
    const withPet = await lobbyRow();
    expect(withPet.pet).toBe("pet.cat_orange");
    expect(withPet.character).toEqual(plain.character);
    await set(a.x, { ...base, pet: await petOf(a.orgId) });
    const r1 = await listRoomPresence(pool, a.scope, "user", a.r1, NOW);
    expect(r1.ok && r1.value.members.every((m) => !("pet" in m) && !("character" in m))).toBe(true);
    await set(a.y, { ...base, pet: "00000000-0000-4000-8000-0000000fffff" });
    expect(await lobbyRow()).not.toHaveProperty("pet");
    await set(a.y, { ...base, pet: await petOf(b.orgId) });
    expect(await lobbyRow()).not.toHaveProperty("pet");
  });
});
