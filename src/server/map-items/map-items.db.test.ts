import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { getOrCreateMember } from "@/server/members/members";
import { listMapItems } from "./map-items";

let pool: pg.Pool;

type Org = ReturnType<typeof newOrg>;

const one = async (sql: string, values: unknown[]) => (await pool.query(sql, values)).rows[0];
const itemCount = async (orgId: string) =>
  (await one("select count(*)::int as n from map_items where org_id = $1", [orgId])).n as number;

/** An org that has a member, so the insert trigger has seeded its catalog. */
async function seeded(): Promise<Org> {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
}
const list = async (o: Org, includeHidden = false) => {
  const r = await listMapItems(pool, o.scope, { includeHidden });
  return r.value.items;
};
const setName = (o: Org, key: string, name: string) =>
  pool.query("update map_items set name = $3 where org_id = $1 and builtin_key = $2", [
    o.orgId,
    key,
    name,
  ]);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("map-items (db)", () => {
  it("a new member's first visit seeds the library catalog once; a second member adds none", async () => {
    const o = newOrg();
    const who = (n: string) => ({ sub: randomUUID(), email: `${n}@simap.example` });
    expect((await getOrCreateMember(pool, o.scope, who("a"))).ok).toBe(true);
    expect(await itemCount(o.orgId)).toBe(LIBRARY_ITEMS.length);
    expect(
      (await one("select count(*)::int as n from map_item_catalogs where org_id = $1", [o.orgId]))
        .n,
    ).toBe(1);
    await getOrCreateMember(pool, o.scope, who("b"));
    expect(await itemCount(o.orgId)).toBe(LIBRARY_ITEMS.length);
  });

  it("list: all library items with library defaults, hidden false, empty art", async () => {
    const items = await list(await seeded());
    expect(items).toHaveLength(LIBRARY_ITEMS.length);
    for (const i of items) {
      const lib = LIBRARY_ITEMS.find((l) => l.builtinKey === i.builtinKey)!;
      expect([i.name, i.group, i.w, i.h]).toEqual([lib.name, lib.group, lib.w, lib.h]);
      expect([i.kind, i.directional, i.fixedSize]).toEqual([
        lib.kind,
        lib.directional,
        lib.fixedSize,
      ]);
      expect(i.hidden).toBe(false);
      for (const d of ["n", "e", "s", "w"] as const) {
        expect(i.art[d]).toEqual({ sprite: null, hasImage: false, imageVersion: 0 });
      }
    }
  });

  it("list order does not depend on the database locale", async () => {
    const o = await seeded();
    const [k1, k2, k3] = LIBRARY_ITEMS.map((l) => l.builtinKey).slice(0, 3) as [
      string,
      string,
      string,
    ];
    // Under a locale collation spaces and hyphens are ignored, so "!!ab" would not sort last of these three.
    await setName(o, k1, "!!ab");
    await setName(o, k2, "!!a b");
    await setName(o, k3, "!!a-c");
    const keys = (await list(o)).map((i) => i.builtinKey);
    expect(keys.slice(0, 3)).toEqual([k2, k3, k1]);
  });

  it("list is ordered by lower(name), then builtin_key", async () => {
    const o = await seeded();
    await setName(o, "wall.base", "Aaa wall");
    await setName(o, "door", "ZZZ door");
    const items = await list(o);
    expect(items[0]!.builtinKey).toBe("wall.base");
    expect(items.at(-1)!.builtinKey).toBe("door");
    const names = items.map((i) => i.name.toLowerCase());
    // The "C" code-point rule the SQL enforces.
    expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  it("hidden rows: left out with includeHidden false, listed with hidden true when includeHidden true", async () => {
    const o = await seeded();
    await pool.query(
      "update map_items set hidden = true where org_id = $1 and builtin_key = 'door'",
      [o.orgId],
    );
    expect((await list(o, false)).map((i) => i.builtinKey)).not.toContain("door");
    expect(await list(o, false)).toHaveLength(LIBRARY_ITEMS.length - 1);
    const all = await list(o, true);
    expect(all).toHaveLength(LIBRARY_ITEMS.length);
    expect(all.find((i) => i.builtinKey === "door")!.hidden).toBe(true);
  });

  it("a second map_items_seed call keeps an edited row and does not restore a deleted one", async () => {
    const o = await seeded();
    await setName(o, "door", "Front door");
    await pool.query("delete from map_items where org_id = $1 and builtin_key = 'sofa'", [o.orgId]);
    await pool.query("select map_items_seed($1)", [o.orgId]);
    const items = await list(o);
    expect(items).toHaveLength(LIBRARY_ITEMS.length - 1);
    expect(items.find((i) => i.builtinKey === "door")!.name).toBe("Front door");
    expect(items.map((i) => i.builtinKey)).not.toContain("sofa");
  });

  it("list returns only the caller's org rows", async () => {
    const a = await seeded();
    const b = await seeded();
    await setName(a, "door", "Only in A");
    expect((await list(a)).find((i) => i.builtinKey === "door")!.name).toBe("Only in A");
    expect((await list(b)).find((i) => i.builtinKey === "door")!.name).toBe("door");
    expect(await itemCount(a.orgId)).toBe(LIBRARY_ITEMS.length);
    expect(await itemCount(b.orgId)).toBe(LIBRARY_ITEMS.length);
    expect((await list(newOrg())).length).toBe(0);
  });

  it("art: a Drive id set by SQL shows as hasImage/imageVersion for that direction; the id is not in the JSON", async () => {
    const o = await seeded();
    await pool.query(
      `update map_items set art_w_drive_file_id = 'DriveFileId_1234', art_w_image_version = 3,
         art_e_sprite = 'door.east' where org_id = $1 and builtin_key = 'door'`,
      [o.orgId],
    );
    const door = (await list(o)).find((i) => i.builtinKey === "door")!;
    expect(door.art.w).toEqual({ sprite: null, hasImage: true, imageVersion: 3 });
    expect(door.art.e).toEqual({ sprite: "door.east", hasImage: false, imageVersion: 0 });
    expect(JSON.stringify(door)).not.toContain("DriveFileId_1234");
  });

  it("a row with a builtin_key not in the library is not listed", async () => {
    const o = await seeded();
    await pool.query(
      "insert into map_items (org_id, builtin_key, name, group_name, w, h) values ($1, 'future.thing', 'Future', 'prop', 1, 1)",
      [o.orgId],
    );
    expect(await itemCount(o.orgId)).toBe(LIBRARY_ITEMS.length + 1);
    const items = await list(o);
    expect(items).toHaveLength(LIBRARY_ITEMS.length);
    expect(items.map((i) => i.builtinKey)).not.toContain("future.thing");
  });

  it("a new org gets the SIM-042 rows with library name, group and size", async () => {
    const items = await list(await seeded());
    const want: Record<string, [string, string, number, number]> = {
      "bin.trash": ["bin trash", "bin", 1, 1],
      "chart.flip": ["chart flip", "chart", 1, 1],
      "clock.wall": ["clock wall", "clock", 1, 1],
      "cooler.water": ["cooler water", "cooler", 1, 1],
      "lamp.desk": ["lamp desk", "lamp", 1, 1],
      "screen.projector": ["screen projector", "screen", 2, 1],
    };
    for (const [key, [name, group, w, h]] of Object.entries(want)) {
      const i = items.find((x) => x.builtinKey === key)!;
      expect([i.name, i.group, i.w, i.h]).toEqual([name, group, w, h]);
    }
  });

  it("GAME-026: a new org gets chair.public (name, group seating, 1x1, not hidden, fixture, directional, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "chair.public")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "chair public",
      "seating",
      1,
      1,
      false,
      "fixture",
      true,
      true,
    ]);
  });

  it("GAME-026 backfill adds chair.public once to an org seeded without it; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync(
      "db/migrations/20261207150000_map_items_chair_public.sql",
      "utf8",
    );
    const backfill = migration.slice(
      migration.indexOf("insert into map_items", migration.indexOf("-- 2.")),
    );
    const o = await seeded();
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("delete from map_items where org_id = $1 and builtin_key = 'chair.public'", [
        o.orgId,
      ]);
      await c.query(backfill);
      await c.query(backfill);
      const once = await c.query(
        "select name from map_items where org_id = $1 and builtin_key = 'chair.public'",
        [o.orgId],
      );
      expect(once.rows).toEqual([{ name: "chair public" }]);
      await c.query("delete from map_items where org_id = $1 and builtin_key = 'chair.public'", [
        o.orgId,
      ]);
      await c.query(
        "update map_items set name = 'Chair Public' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      const clash = await c.query(
        "select name from map_items where org_id = $1 and builtin_key = 'chair.public'",
        [o.orgId],
      );
      expect(clash.rows).toEqual([{ name: "chair public (built-in)" }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("SIM-153: a new org gets jukebox (name jukebox, group music, 1x1, not hidden, fixture, not directional, not fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "jukebox")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "jukebox",
      "music",
      1,
      1,
      false,
      "fixture",
      false,
      false,
    ]);
  });

  it("SIM-218/SIM-224: a new org lists kiosk.lottery (name kiosk lottery, group games, 2x1, not hidden, fixture, not directional, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "kiosk.lottery")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "kiosk lottery",
      "games",
      2,
      1,
      false,
      "fixture",
      false,
      true,
    ]);
  });

  it("SIM-260: a new org lists arena.pet (group games, 3x2, not hidden, fixture, not directional, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "arena.pet")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "arena pet",
      "games",
      3,
      2,
      false,
      "fixture",
      false,
      true,
    ]);
  });

  it("SIM-260 backfill adds arena.pet once to an org seeded without it; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261223120000_pet_battles.sql", "utf8");
    const from = migration.indexOf("insert into map_items", migration.indexOf("-- 6."));
    const backfill = migration.slice(from, migration.indexOf(";", from));
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = 'arena.pet'", [o.orgId]);
    const names = async () =>
      (
        await c.query(
          "select name from map_items where org_id = $1 and builtin_key = 'arena.pet'",
          [o.orgId],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "arena pet" }]);
      await del();
      await c.query(
        "update map_items set name = ' Arena Pet ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "arena pet (built-in)" }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("SIM-280: a new org lists table.xidach (group games, 3x2, not hidden, fixture, not directional, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "table.xidach")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "table xidach",
      "games",
      3,
      2,
      false,
      "fixture",
      false,
      true,
    ]);
  });

  it("SIM-280 backfill adds table.xidach once to an org seeded without it; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261229100000_xidach.sql", "utf8");
    const from = migration.indexOf("insert into map_items", migration.indexOf("-- 6."));
    const backfill = migration.slice(from, migration.indexOf(";", from));
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = 'table.xidach'", [
        o.orgId,
      ]);
    const names = async () =>
      (
        await c.query(
          "select name from map_items where org_id = $1 and builtin_key = 'table.xidach'",
          [o.orgId],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "table xidach" }]);
      await del();
      await c.query(
        "update map_items set name = ' Table Xidach ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "table xidach (built-in)" }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("SIM-302: a new org lists table.xidach.large (games, 7x5, shown, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "table.xidach.large")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "table xidach large",
      "games",
      7,
      5,
      false,
      "fixture",
      false,
      true,
    ]);
  });

  it("SIM-302 backfill adds the row once, gives a name clash (built-in) and leaves it shown when the old table is hidden", async () => {
    const migration = readFileSync(
      "db/migrations/20261229140000_map_items_xidach_large.sql",
      "utf8",
    );
    const from = migration.indexOf("insert into map_items", migration.indexOf("-- 3."));
    const backfill = migration.slice(from, migration.indexOf(";", from));
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = 'table.xidach.large'", [
        o.orgId,
      ]);
    const rows = async () =>
      (
        await c.query(
          "select name, hidden from map_items where org_id = $1 and builtin_key = 'table.xidach.large'",
          [o.orgId],
        )
      ).rows;
    try {
      await c.query("begin");
      await c.query(
        "update map_items set hidden = true where org_id = $1 and builtin_key = 'table.xidach'",
        [o.orgId],
      );
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect(await rows()).toEqual([{ name: "table xidach large", hidden: false }]);
      await del();
      await c.query(
        "update map_items set name = ' Table Xidach  Large ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect(await rows()).toEqual([{ name: "table xidach large (built-in)", hidden: false }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("SIM-302: only the large table may be 7x5 and it has no other size (23514 map_items_size_check)", async () => {
    const o = await seeded();
    const size = (key: string, w: number, h: number) =>
      pool.query("update map_items set w = $3, h = $4 where org_id = $1 and builtin_key = $2", [
        o.orgId,
        key,
        w,
        h,
      ]);
    const refused = { code: "23514", constraint: "map_items_size_check" };
    await expect(size("plant.large", 5, 4)).rejects.toMatchObject(refused);
    await expect(size("plant.large", 7, 5)).rejects.toMatchObject(refused);
    await expect(size("table.xidach.large", 3, 3)).rejects.toMatchObject(refused);
    await expect(
      pool.query(
        `insert into map_items (org_id, builtin_key, name, group_name, w, h, origin, kind, blocks,
           directional, created_by)
         values ($1, 'custom.1', 'Big thing', 'prop', 5, 5, 'custom', 'furniture', true, false, gen_random_uuid())`,
        [o.orgId],
      ),
    ).rejects.toMatchObject(refused);
  });

  it("SIM-297: a new org lists scene.tet as Tết corner (decor, 3x2, not hidden, fixture, not directional, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "scene.tet")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "Tết corner",
      "decor",
      3,
      2,
      false,
      "fixture",
      false,
      true,
    ]);
  });

  it("SIM-297 backfill adds scene.tet once to an org seeded without it; a second run adds none; a name clash with diacritics gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261229120000_map_items_scene_tet.sql", "utf8");
    const from = migration.indexOf("insert into map_items", migration.indexOf("-- 2."));
    const backfill = migration.slice(from, migration.indexOf(";", from));
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = 'scene.tet'", [o.orgId]);
    const names = async () =>
      (
        await c.query(
          "select name from map_items where org_id = $1 and builtin_key = 'scene.tet'",
          [o.orgId],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "Tết corner" }]);
      await del();
      await c.query(
        "update map_items set name = ' TẾT  Corner ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "Tết corner (built-in)" }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("SIM-300: a new org lists scene.tet.bench as Tết bamboo bench (decor, 3x2, not hidden, fixture, not directional, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "scene.tet.bench")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "Tết bamboo bench",
      "decor",
      3,
      2,
      false,
      "fixture",
      false,
      true,
    ]);
  });

  it("SIM-300 backfill adds scene.tet.bench once to an org seeded without it; a second run adds none; a name clash with diacritics gets (built-in)", async () => {
    const migration = readFileSync(
      "db/migrations/20261229130000_map_items_scene_tet_bench.sql",
      "utf8",
    );
    const from = migration.indexOf("insert into map_items", migration.indexOf("-- 2."));
    const backfill = migration.slice(from, migration.indexOf(";", from));
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = 'scene.tet.bench'", [
        o.orgId,
      ]);
    const names = async () =>
      (
        await c.query(
          "select name from map_items where org_id = $1 and builtin_key = 'scene.tet.bench'",
          [o.orgId],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "Tết bamboo bench" }]);
      await del();
      await c.query(
        "update map_items set name = ' TẾT  Bamboo Bench ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "Tết bamboo bench (built-in)" }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("SIM-290: a new org lists machine.tug (group games, 2x1, not hidden, fixture, not directional, fixed size)", async () => {
    const i = (await list(await seeded())).find((x) => x.builtinKey === "machine.tug")!;
    expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize]).toEqual([
      "machine tug",
      "games",
      2,
      1,
      false,
      "fixture",
      false,
      true,
    ]);
  });

  it("SIM-290 backfill adds machine.tug once to an org seeded without it; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261229110000_tug.sql", "utf8");
    const from = migration.indexOf("insert into map_items", migration.indexOf("-- 4."));
    const backfill = migration.slice(from, migration.indexOf(";", from));
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = 'machine.tug'", [o.orgId]);
    const names = async () =>
      (
        await c.query(
          "select name from map_items where org_id = $1 and builtin_key = 'machine.tug'",
          [o.orgId],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "machine tug" }]);
      await del();
      await c.query(
        "update map_items set name = ' Machine Tug ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect(await names()).toEqual([{ name: "machine tug (built-in)" }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  it("SIM-153 backfill adds jukebox once to an org seeded without it; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261208170000_music.sql", "utf8");
    const backfill = migration.slice(
      migration.indexOf("insert into map_items", migration.indexOf("-- 2.")),
    );
    const o = await seeded();
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("delete from map_items where org_id = $1 and builtin_key = 'jukebox'", [
        o.orgId,
      ]);
      await c.query(backfill);
      await c.query(backfill);
      const once = await c.query(
        "select name from map_items where org_id = $1 and builtin_key = 'jukebox'",
        [o.orgId],
      );
      expect(once.rows).toEqual([{ name: "jukebox" }]);
      await c.query("delete from map_items where org_id = $1 and builtin_key = 'jukebox'", [
        o.orgId,
      ]);
      await c.query(
        "update map_items set name = ' Jukebox ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      const clash = await c.query(
        "select name from map_items where org_id = $1 and builtin_key = 'jukebox'",
        [o.orgId],
      );
      expect(clash.rows).toEqual([{ name: "jukebox (built-in)" }]);
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  const SIM_167 = [
    ["counter.coffee", "counter coffee", "counter", 1, 1, false],
    ["picture.wall", "picture wall", "picture", 1, 1, true],
    ["plant.cactus", "plant cactus", "plant", 1, 1, false],
    ["plant.tall", "plant tall", "plant", 1, 1, false],
    ["rug", "rug", "rug", 2, 1, false],
  ] as const;

  it("SIM-178: a new org gets rug, picture.wall, plant.cactus, plant.tall, counter.coffee (name, group, w, h, not hidden, fixture, directional, not fixed size)", async () => {
    const items = await list(await seeded());
    for (const [key, name, group, w, h, directional] of SIM_167) {
      const i = items.find((x) => x.builtinKey === key)!;
      expect(
        [i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize],
        key,
      ).toEqual([name, group, w, h, false, "fixture", directional, false]);
    }
  });

  it("SIM-178 backfill adds the five rows once to an org seeded without them; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261209140000_map_items_decor.sql", "utf8");
    const backfill = migration.slice(
      migration.indexOf("insert into map_items", migration.indexOf("-- 2.")),
    );
    const keys = SIM_167.map((r) => r[0]);
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = any($2)", [o.orgId, keys]);
    const names = async () =>
      (
        await c.query(
          "select builtin_key, name from map_items where org_id = $1 and builtin_key = any($2) order by builtin_key",
          [o.orgId, keys],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect(await names()).toEqual([...SIM_167].map((r) => ({ builtin_key: r[0], name: r[1] })));
      await del();
      await c.query(
        "update map_items set name = ' Rug ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      const rug = (await names()).find((r) => r.builtin_key === "rug");
      expect(rug.name).toBe("rug (built-in)");
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  const SIM_250 = [
    ["decor.xmas.santa", "decor xmas santa", "decor", 1, 1, false],
    ["decor.xmas.snowman", "decor xmas snowman", "decor", 1, 1, false],
    ["decor.xmas.snowqueen", "decor xmas snowqueen", "decor", 1, 1, false],
    ["decor.xmas.tree", "decor xmas tree", "decor", 2, 2, true],
  ] as const;

  it("SIM-250: a new org gets decor.xmas.santa, snowman, snowqueen, tree (name, group decor, w, h, not hidden, fixture, not directional, fixedSize tree only)", async () => {
    const items = await list(await seeded());
    for (const [key, name, group, w, h, fixedSize] of SIM_250) {
      const i = items.find((x) => x.builtinKey === key)!;
      expect(
        [i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize],
        key,
      ).toEqual([name, group, w, h, false, "fixture", false, fixedSize]);
    }
  });

  it("SIM-250 backfill adds the four rows once to an org seeded without them; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261217200100_map_items_xmas.sql", "utf8");
    const backfill = migration.slice(
      migration.indexOf("insert into map_items", migration.indexOf("-- 2.")),
    );
    const keys = SIM_250.map((r) => r[0]);
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = any($2)", [o.orgId, keys]);
    const names = async () =>
      (
        await c.query(
          "select builtin_key, name from map_items where org_id = $1 and builtin_key = any($2) order by builtin_key",
          [o.orgId, keys],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect((await names()).map((r) => r.builtin_key)).toEqual([...keys].sort());
      expect((await names()).find((r) => r.builtin_key === "decor.xmas.tree").name).toBe(
        "decor xmas tree",
      );
      await del();
      await c.query(
        "update map_items set name = ' Decor Xmas Tree ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect((await names()).find((r) => r.builtin_key === "decor.xmas.tree").name).toBe(
        "decor xmas tree (built-in)",
      );
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  const SIM_255 = [
    ["decor.tet.dao", "decor tet dao", "decor", 2, 2, true],
    ["decor.tet.goat", "decor tet goat", "decor", 1, 1, false],
    ["decor.tet.mai", "decor tet mai", "decor", 2, 2, true],
    ["decor.tet.mam", "decor tet mam", "decor", 1, 1, false],
    ["decor.tet.phao", "decor tet phao", "decor", 1, 1, false],
    ["decor.tet.quat", "decor tet quat", "decor", 1, 1, false],
  ] as const;

  it("SIM-255: a new org gets the six Tết items", async () => {
    const items = await list(await seeded());
    for (const [key, name, group, w, h, fixedSize] of SIM_255) {
      const i = items.find((x) => x.builtinKey === key)!;
      expect(
        [i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional, i.fixedSize],
        key,
      ).toEqual([name, group, w, h, false, "fixture", false, fixedSize]);
    }
  });

  it("SIM-255 backfill adds the six rows once; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261223110000_map_items_tet.sql", "utf8");
    const backfill = migration.slice(
      migration.indexOf("insert into map_items", migration.indexOf("-- 2.")),
    );
    const keys = SIM_255.map((r) => r[0]);
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = any($2)", [o.orgId, keys]);
    const names = async () =>
      (
        await c.query(
          "select builtin_key, name from map_items where org_id = $1 and builtin_key = any($2) order by builtin_key",
          [o.orgId, keys],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect((await names()).map((r) => r.builtin_key)).toEqual([...keys]);
      expect((await names()).find((r) => r.builtin_key === "decor.tet.mai").name).toBe(
        "decor tet mai",
      );
      await del();
      await c.query(
        "update map_items set name = ' Decor Tet Mai ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect((await names()).find((r) => r.builtin_key === "decor.tet.mai").name).toBe(
        "decor tet mai (built-in)",
      );
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  const SIM_255_1 = [
    ["decor.tet.banhchung", "decor tet banhchung", "decor", "fixture", false, false],
    ["decor.tet.caudoi", "decor tet caudoi", "decor", "fixture", true, false],
    ["decor.tet.lantern", "decor tet lantern", "decor", "fixture", true, false],
    ["floor.tet.blossom", "floor tet blossom", "floor", "floor", false, true],
    ["floor.tet.red", "floor tet red", "floor", "floor", false, true],
  ] as const;

  it("SIM-255.1: a new org gets the five items and still gets arena.pet", async () => {
    const items = await list(await seeded());
    for (const [key, name, group, kind, directional, fixedSize] of SIM_255_1) {
      const i = items.find((x) => x.builtinKey === key)!;
      expect([i.name, i.group, i.w, i.h, i.hidden, i.kind, i.directional], key).toEqual([
        name,
        group,
        1,
        1,
        false,
        kind,
        directional,
      ]);
      if (!directional) expect(i.fixedSize, key).toBe(fixedSize);
    }
    expect(items.map((i) => i.builtinKey)).toContain("arena.pet");
  });

  it("SIM-255.1 backfill adds the five rows once; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync("db/migrations/20261223130000_map_items_tet_more.sql", "utf8");
    const backfill = migration.slice(
      migration.indexOf("insert into map_items", migration.indexOf("-- 2.")),
    );
    const keys = SIM_255_1.map((r) => r[0]);
    const o = await seeded();
    const c = await pool.connect();
    const del = () =>
      c.query("delete from map_items where org_id = $1 and builtin_key = any($2)", [o.orgId, keys]);
    const names = async () =>
      (
        await c.query(
          "select builtin_key, name from map_items where org_id = $1 and builtin_key = any($2) order by builtin_key",
          [o.orgId, keys],
        )
      ).rows;
    try {
      await c.query("begin");
      await del();
      await c.query(backfill);
      await c.query(backfill);
      expect((await names()).map((r) => r.builtin_key)).toEqual([...keys]);
      expect((await names()).find((r) => r.builtin_key === "decor.tet.lantern").name).toBe(
        "decor tet lantern",
      );
      await del();
      await c.query(
        "update map_items set name = ' Decor Tet Lantern ' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      await c.query(backfill);
      expect((await names()).find((r) => r.builtin_key === "decor.tet.lantern").name).toBe(
        "decor tet lantern (built-in)",
      );
    } finally {
      await c.query("rollback");
      c.release();
    }
  });

  const SIM_135 = LIBRARY_ITEMS.filter((i) =>
    /^floor\.(mint|sky|sand|peach|grey|xmas\.|newyear\.|winter\.)/.test(i.builtinKey),
  );

  it("a new org gets the SIM-135 floors with library name, group floor, 1x1, hidden false, no art", async () => {
    expect(SIM_135).toHaveLength(18);
    const o = await seeded();
    const items = await list(o);
    expect(items).toHaveLength(LIBRARY_ITEMS.length);
    for (const lib of SIM_135) {
      const i = items.find((x) => x.builtinKey === lib.builtinKey)!;
      expect([i.name, i.group, i.w, i.h, i.hidden, i.kind]).toEqual([
        lib.name,
        "floor",
        1,
        1,
        false,
        "floor",
      ]);
      expect(i.art.n.hasImage).toBe(false);
    }
  });

  it("the SIM-135 backfill adds the 18 floors once to an org seeded without them; a second run adds none; a name clash gets (built-in)", async () => {
    const migration = readFileSync(
      "db/migrations/20261206120000_map_items_more_floors.sql",
      "utf8",
    );
    const backfill = migration.slice(
      migration.indexOf("insert into map_items", migration.indexOf("-- 2.")),
    );
    const o = await seeded();
    const keys = SIM_135.map((i) => i.builtinKey);
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query("delete from map_items where org_id = $1 and builtin_key = any($2)", [
        o.orgId,
        keys,
      ]);
      await c.query(
        "update map_items set name = 'floor mint' where org_id = $1 and builtin_key = 'plant.small'",
        [o.orgId],
      );
      const before = (
        await c.query("select count(*)::int as n from map_items where org_id = $1", [o.orgId])
      ).rows[0].n;
      await c.query(backfill);
      await c.query(backfill);
      const after = await c.query("select builtin_key, name from map_items where org_id = $1", [
        o.orgId,
      ]);
      expect(before).toBe(88);
      expect(after.rows).toHaveLength(106);
      expect(after.rows.find((r) => r.builtin_key === "floor.mint").name).toBe(
        "floor mint (built-in)",
      );
      expect(after.rows.find((r) => r.builtin_key === "floor.sky").name).toBe("floor sky");
      expect(after.rows.find((r) => r.builtin_key === "plant.small").name).toBe("floor mint");
    } finally {
      await c.query("rollback");
      c.release();
    }
  });
});
