import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { initEditor, savePayload } from "@/lib/layout-editor/editor-state";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { MAP_ITEM_LIMITS } from "@/lib/map-items/types";
import { catalogSpecs, isCustomKey, registrySpecs } from "@/lib/sprites/item-spec";
import { buildDrawList } from "@/lib/sprites/placement";
import type { SpriteManifest } from "@/lib/sprites/types";
import { walkGrid } from "@/lib/sprites/walk-path";
import { parseLayoutSave } from "@/lib/validate/layout";
import type { OrgDrive } from "@/server/drive/drive";
import { resetMapItem, setMapItemArt, updateMapItem } from "@/server/map-items/edit";
import { getMapItemImage, removeMapItemImage, setMapItemImage } from "@/server/map-items/image";
import { listMapItems } from "@/server/map-items/map-items";
import { addRoom, addSeat, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { getRoomLayout } from "./layout";
import { saveRoomLayout } from "./save";

vi.mock("server-only", () => ({}));

let pool: pg.Pool;
type Org = ReturnType<typeof newOrg> & { roomId: string };

const manifest = JSON.parse(
  readFileSync(new URL("../../../public/sprites/office.json", import.meta.url), "utf8"),
) as SpriteManifest;
const SUB = randomUUID();
const run = (sql: string, values: unknown[] = []) => pool.query(sql, values);
const one = async (sql: string, values: unknown[] = []) => (await run(sql, values)).rows[0];

function makePng(w: number, h: number): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(
      [...type].map((c) => c.charCodeAt(0)),
      4,
    );
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const hd = new Uint8Array(13);
  new DataView(hd.buffer).setUint32(0, w);
  new DataView(hd.buffer).setUint32(4, h);
  hd.set([8, 6, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", hd),
    chunk("IDAT", new Uint8Array(deflateSync(Buffer.alloc((w * 4 + 1) * h)))),
    chunk("IEND", new Uint8Array(0)),
  ];
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}
const png = makePng(32, 32);
const drive: OrgDrive = {
  async uploadOrgFile() {
    throw new Error("unused");
  },
  async getFile() {
    return { bytes: png, contentType: "image/png" };
  },
  openFile: () => Promise.reject(new Error("not used")),
  async deleteFile() {},
};
const getDrive = () => drive;

type CustomOpts = {
  name?: string;
  kind: "furniture" | "wall" | "floor";
  blocks: boolean;
  directional: boolean;
  w?: number;
  h?: number;
  sprite?: string;
  file?: string;
  hidden?: boolean;
};
/** Rows bypass the SIM-140.4 allocator, so the test bumps the counter itself. */
async function insertCustom(orgId: string, n: number, o: CustomOpts) {
  await run(
    `insert into map_items (org_id, builtin_key, name, group_name, w, h, hidden, origin, kind, blocks, directional, created_by,
       art_s_sprite, art_s_drive_file_id, art_s_image_version)
     values ($1, $2, $3, 'custom', $4, $5, $6, 'custom', $7, $8, $9, $10, $11, $12, $13)`,
    [
      orgId,
      `custom.${n}`,
      o.name ?? `Custom ${n}`,
      o.w ?? 1,
      o.h ?? 1,
      o.hidden ?? false,
      o.kind,
      o.blocks,
      o.directional,
      randomUUID(),
      o.sprite ?? null,
      o.file ?? null,
      o.file ? 1 : 0,
    ],
  );
  await run(
    "update map_item_catalogs set custom_seq = greatest(custom_seq, $2) where org_id = $1",
    [orgId, n],
  );
}

async function newOrgWithRoom(): Promise<Org> {
  const o = newOrg();
  const roomId = await addRoom(pool, o.orgId, "C302", { seatCounter: 0 });
  await run("select map_items_seed($1)", [o.orgId]);
  return { ...o, roomId };
}
/** Org A: custom.1 furniture blocking 2x1, custom.2 directional non-blocking wall, custom.3 floor with an image. */
async function orgA(): Promise<Org> {
  const o = await newOrgWithRoom();
  await insertCustom(o.orgId, 1, {
    kind: "furniture",
    blocks: true,
    directional: false,
    w: 2,
    sprite: "plant.large",
  });
  await insertCustom(o.orgId, 2, { kind: "wall", blocks: false, directional: true });
  await insertCustom(o.orgId, 3, {
    kind: "floor",
    blocks: false,
    directional: false,
    file: "file_a_abcdefghij",
  });
  return o;
}

const body = (over: Record<string, unknown> = {}, baseVersion = 0) => ({
  baseVersion,
  w: 10,
  h: 8,
  floors: [],
  seats: [],
  fixtures: [],
  ...over,
});
const fx = (sprite: string, x: number, y: number, rotation = 0) => ({ sprite, x, y, rotation });
const versionOf = async (o: Org) =>
  (await one("select layout_version from rooms where id = $1", [o.roomId]))
    .layout_version as number;

/** The route's pre-check, then the service. */
async function save(o: Org, b: unknown) {
  const v = parseLayoutSave(b, registrySpecs, { defer: isCustomKey });
  if (!v.ok) return { ok: false as const, status: 422, code: v.code };
  return saveRoomLayout(pool, o.scope, SUB, o.roomId, v.value);
}
async function read(o: Org) {
  const r = await getRoomLayout(pool, o.scope, SUB, o.roomId, "admin");
  if (!r.ok) throw new Error("expected ok");
  return r.value;
}
const codeOf = (r: { ok: boolean; code?: string }) => (r.ok ? null : r.code);

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("custom map items (db)", () => {
  it("C1 list: custom rows carry their columns, library rows do not; hidden is Admin only", async () => {
    const o = await orgA();
    await insertCustom(o.orgId, 4, {
      kind: "wall",
      blocks: true,
      directional: false,
      hidden: true,
    });
    const all = await listMapItems(pool, o.scope, { includeHidden: true });
    const byKey = Object.fromEntries(all.value.items.map((i) => [i.builtinKey, i]));
    expect(byKey["custom.1"]).toMatchObject({
      kind: "fixture",
      directional: false,
      fixedSize: false,
      w: 2,
      custom: { kind: "furniture", blocks: true, directional: false },
    });
    expect(byKey["custom.2"]).toMatchObject({
      kind: "fixture",
      directional: true,
      fixedSize: false,
      custom: { kind: "wall", blocks: false, directional: true },
    });
    expect(byKey["custom.3"]).toMatchObject({
      kind: "floor",
      fixedSize: true,
      custom: { kind: "floor" },
    });
    expect(byKey["custom.3"]!.art.s.hasImage).toBe(true);
    expect("custom" in byKey["door"]!).toBe(false);
    expect(Object.keys(byKey["custom.1"]!)).not.toContain("created_by");
    const shown = await listMapItems(pool, o.scope, { includeHidden: false });
    const keys = shown.value.items.map((i) => i.builtinKey);
    expect(keys).toContain("custom.1");
    expect(keys).not.toContain("custom.4");
  });

  it("C2 save and read: custom fixtures and floors round trip with their items", async () => {
    const o = await orgA();
    const r = await save(
      o,
      body({
        fixtures: [fx("custom.1", 1, 1), fx("custom.2", 5, 5, 90)],
        floors: [{ sprite: "custom.3", x: 0, y: 0, w: 3, h: 2 }],
      }),
    );
    expect(r.ok).toBe(true);
    const v = await read(o);
    expect(v.layout.fixtures.map((f) => [f.sprite, f.x, f.y, f.rotation]).sort()).toEqual([
      ["custom.1", 1, 1, 0],
      ["custom.2", 5, 5, 90],
    ]);
    expect(v.layout.floors).toEqual([{ sprite: "custom.3", x: 0, y: 0, w: 3, h: 2 }]);
    expect(v.items.map((i) => i.builtinKey).sort()).toEqual(["custom.1", "custom.2", "custom.3"]);
    expect(v.items.every((i) => i.custom !== undefined)).toBe(true);
  });

  it("C7 round trip (R-I): the editor re-saves custom fixtures and floors unchanged", async () => {
    const o = await orgA();
    const first = await save(
      o,
      body({
        fixtures: [fx("custom.1", 1, 1), fx("custom.2", 5, 5, 90)],
        floors: [{ sprite: "custom.3", x: 0, y: 0, w: 3, h: 2 }],
      }),
    );
    expect(first.ok).toBe(true);
    const before = await read(o);
    const palette = (await listMapItems(pool, o.scope, { includeHidden: true })).value.items;
    const state = initEditor(
      {
        layout: before.layout,
        seatViews: {},
        seatDevices: before.seatDevices,
        seatShapes: before.seatShapes,
        items: before.items,
        unplaced: before.unplaced,
        truncated: before.truncated,
        saved: true,
        version: before.version,
        empty: false,
      },
      palette,
    );
    const drafted = state.history.present.items.filter((i) => i.kind === "fixture");
    expect(drafted.map((i) => i.sprite).sort()).toEqual(["custom.1", "custom.2"]);
    const p = savePayload(state);
    if (!p.ok) throw new Error(`payload refused: ${p.reason}`);
    expect((await save(o, p.value)).ok).toBe(true);
    const after = await read(o);
    const shape = (v: typeof before) => ({
      fixtures: v.layout.fixtures.map((f) => [f.sprite, f.x, f.y, f.rotation]).sort(),
      floors: v.layout.floors,
    });
    expect(shape(after)).toEqual(shape(before));
  });

  it("C3 rules come from the columns", async () => {
    const o = await orgA();
    const refusals: [unknown, string][] = [
      [body({ fixtures: [fx("custom.1", 1, 1), fx("custom.1", 2, 1)] }), "layout_overlap"],
      [body({ fixtures: [fx("custom.1", 1, 1, 90)] }), "layout_bad_rotation"],
      [body({ fixtures: [fx("custom.3", 1, 1)] }), "layout_unknown_sprite"],
      [body({ floors: [{ sprite: "custom.1", x: 0, y: 0, w: 1, h: 1 }] }), "layout_unknown_sprite"],
      [body({ fixtures: [fx("custom.9", 1, 1)] }), "layout_unknown_sprite"],
    ];
    for (const [b, code] of refusals) {
      expect(codeOf(await save(o, b)), code).toBe(code);
      expect(await versionOf(o)).toBe(0);
    }
    expect(
      (await save(o, body({ fixtures: [fx("custom.2", 1, 1), fx("custom.2", 1, 1)] }))).ok,
    ).toBe(true);
    const seat = await addSeat(pool, o.orgId, o.roomId, "C302", 1);
    const asSeat = body({ seats: [{ id: seat, sprite: "custom.1", x: 0, y: 0, rotation: 0 }] });
    expect(codeOf(await save(o, asSeat))).toBe("layout_unknown_sprite");
  });

  it("C4 a custom fixture on a desk tile is refused", async () => {
    const o = await orgA();
    const seat = await addSeat(pool, o.orgId, o.roomId, "C302", 1);
    const r = await save(
      o,
      body({
        seats: [{ id: seat, sprite: "desk.single", x: 2, y: 2, rotation: 0 }],
        fixtures: [fx("custom.2", 2, 2)],
      }),
    );
    expect(codeOf(r)).toBe("layout_fixture_on_desk");
  });

  it("C5 walk: a blocking custom item blocks its tiles, the others stay walkable", async () => {
    const o = await orgA();
    await save(
      o,
      body({
        fixtures: [fx("custom.1", 1, 1), fx("custom.2", 5, 5)],
        floors: [{ sprite: "custom.3", x: 3, y: 3, w: 2, h: 2 }],
      }),
    );
    const v = await read(o);
    const grid = walkGrid(v.layout, catalogSpecs(v.items, registrySpecs));
    const at = (x: number, y: number) => grid.blocked[y * v.layout.w + x];
    expect([at(1, 1), at(2, 1)]).toEqual([1, 1]);
    expect(at(5, 5)).toBe(0);
    expect([at(3, 3), at(4, 4)]).toEqual([0, 0]);
  });

  it("C6 draw: the default lookup draws custom rows by the LAY-06 rules", async () => {
    const o = await orgA();
    await save(
      o,
      body({
        fixtures: [fx("custom.1", 1, 1), fx("custom.2", 5, 5, 90)],
        floors: [{ sprite: "custom.3", x: 3, y: 3, w: 2, h: 1 }],
      }),
    );
    const v = await read(o);
    const list = buildDrawList(v.layout, v.seatViews, manifest, {}, undefined, {
      items: v.items,
      image: (key) => (key === "custom.3" ? { w: 32, h: 32 } : null),
    });
    expect(list.unknown).toEqual([]);
    expect(
      list.ops.some(
        (p) => p.type === "frame" && p.key === "plant.large" && p.layer === "furniture",
      ),
    ).toBe(true);
    expect(list.ops.some((p) => p.type === "placeholder" && p.layer === "wall")).toBe(true);
    expect(
      list.ops.filter((p) => p.type === "image" && p.layer === "floor").length,
    ).toBeGreaterThan(0);
  });

  it("C8 R6: another org's custom key is refused; the same key reads per org", async () => {
    const a = await orgA();
    const b = await newOrgWithRoom();
    await insertCustom(b.orgId, 1, { kind: "wall", blocks: false, directional: false });
    const before = await versionOf(b);
    expect(codeOf(await save(b, body({ fixtures: [fx("custom.2", 1, 1)] })))).toBe(
      "layout_unknown_sprite",
    );
    expect(await versionOf(b)).toBe(before);
    expect(
      (await one("select count(*)::int as n from layout_fixtures where org_id = $1", [b.orgId])).n,
    ).toBe(0);
    expect(
      (await save(b, body({ fixtures: [fx("custom.1", 1, 1), fx("custom.1", 1, 1)] }))).ok,
    ).toBe(true);
    expect(
      codeOf(await save(a, body({ fixtures: [fx("custom.1", 1, 1), fx("custom.1", 1, 1)] }))),
    ).toBe("layout_overlap");
    const img = await getMapItemImage(pool, getDrive, b.scope, "custom.3", "s", null);
    expect(img).toMatchObject({ ok: false, status: 404 });
  });

  it("C9 hidden rule: stored custom and library floors are seen by the lookup", async () => {
    const o = await orgA();
    const floors = [
      { sprite: "custom.3", x: 0, y: 0, w: 1, h: 1 },
      { sprite: "floor.mint", x: 2, y: 0, w: 1, h: 1 },
    ];
    expect((await save(o, body({ floors }))).ok).toBe(true);
    await run(
      "update map_items set hidden = true where org_id = $1 and builtin_key = 'floor.mint'",
      [o.orgId],
    );
    expect((await save(o, body({ floors }, 1))).ok).toBe(true);
    expect(
      codeOf(
        await save(
          o,
          body({ floors: [...floors, { sprite: "floor.mint", x: 5, y: 5, w: 1, h: 1 }] }, 2),
        ),
      ),
    ).toBe(null);
    // custom fixtures: a hidden key may stay but not be added
    await run(
      "update map_items set hidden = false where org_id = $1 and builtin_key = 'floor.mint'",
      [o.orgId],
    );
    expect((await save(o, body({ fixtures: [fx("custom.2", 1, 1)] }, await versionOf(o)))).ok).toBe(
      true,
    );
    await run("update map_items set hidden = true where org_id = $1 and builtin_key = 'custom.2'", [
      o.orgId,
    ]);
    expect((await save(o, body({ fixtures: [fx("custom.2", 1, 1)] }, await versionOf(o)))).ok).toBe(
      true,
    );
    const two = body(
      { fixtures: [fx("custom.2", 1, 1), fx("custom.2", 3, 3)] },
      await versionOf(o),
    );
    expect(codeOf(await save(o, two))).toBe("layout_item_hidden");
  });

  it("C10 image GET serves a custom key's image; no image, other direction or no row is 404", async () => {
    const o = await orgA();
    const r = await getMapItemImage(pool, getDrive, o.scope, "custom.3", "s", null);
    expect(r).toMatchObject({ ok: true, value: { kind: "bytes" } });
    const etag = (r as { value: { etag: string } }).value.etag;
    const other = await getMapItemImage(pool, getDrive, newOrg().scope, "custom.3", "s", null);
    expect(other).toMatchObject({ ok: false, status: 404 });
    expect(etag).toMatch(/^"/);
    expect(await getMapItemImage(pool, getDrive, o.scope, "custom.3", "n", null)).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(await getMapItemImage(pool, getDrive, o.scope, "custom.9", "s", null)).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it("C11 list limit: 77+ library rows and 200 custom rows are all listed", async () => {
    const o = newOrg();
    await run("select map_items_seed($1)", [o.orgId]);
    for (let n = 1; n <= MAP_ITEM_LIMITS.customMax; n++) {
      await insertCustom(o.orgId, n, {
        name: `Z custom ${String(n).padStart(3, "0")}`,
        kind: "furniture",
        blocks: n % 2 === 0,
        directional: false,
        hidden: n % 7 === 0,
      });
    }
    const r = await listMapItems(pool, o.scope, { includeHidden: true });
    const total = (
      await one("select count(*)::int as n from map_items where org_id = $1", [o.orgId])
    ).n;
    expect(r.value.items).toHaveLength(LIBRARY_ITEMS.length + MAP_ITEM_LIMITS.customMax);
    // total - 1: the kiosk.lottery row, seeded by SIM-214 ahead of the registry, is not listed (SIM-218 removes this)
    expect(r.value.items).toHaveLength(total - 1);
    const keys = new Set(r.value.items.map((i) => i.builtinKey));
    for (let n = 1; n <= MAP_ITEM_LIMITS.customMax; n++) expect(keys.has(`custom.${n}`)).toBe(true);
  });

  it("C12 writes stay closed: edit and art writes on a custom key are 404 and change nothing", async () => {
    const o = await orgA();
    const snap = async () =>
      JSON.stringify(
        await one("select * from map_items where org_id = $1 and builtin_key = 'custom.1'", [
          o.orgId,
        ]),
      );
    const before = await snap();
    const notFound = { ok: false, status: 404, code: "not_found" };
    expect(await updateMapItem(pool, o.scope, SUB, "custom.1", { name: "x" })).toMatchObject(
      notFound,
    );
    expect(await setMapItemArt(pool, o.scope, SUB, "custom.1", "s", "plant.large")).toMatchObject(
      notFound,
    );
    expect(await resetMapItem(pool, o.scope, SUB, "custom.1")).toMatchObject(notFound);
    const fit = { width: 64, height: 32 };
    expect(
      await setMapItemImage(pool, getDrive, o.scope, SUB, "custom.1", "s", png, fit),
    ).toMatchObject(notFound);
    expect(await removeMapItemImage(pool, getDrive, o.scope, SUB, "custom.1", "s")).toMatchObject(
      notFound,
    );
    expect(await snap()).toBe(before);
  });
});
