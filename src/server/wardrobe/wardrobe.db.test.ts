import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { SEED_WARDROBE_ITEMS } from "@/lib/wardrobe/seed";
import { listWardrobeItems } from "./wardrobe";

let pool: pg.Pool;

const seeded = async () => {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
};
/** Every item of the org, pets included. */
const allItems = async (org: string) =>
  (await pool.query("select * from wardrobe_items where org_id = $1 order by slot, sort", [org]))
    .rows;
/** The clothing items of the org: the GAME-017 seed of 7 (pets are GAME-037, see pets.db.test.ts). */
const items = async (org: string) => (await allItems(org)).filter((r) => r.slot !== "pet");
const nColours = async (org: string) =>
  (await pool.query("select count(*)::int as n from character_colours where org_id = $1", [org]))
    .rows[0].n as number;
const insertItem = (org: string, c: Record<string, unknown>) => {
  const v = {
    slot: "face",
    builtin_key: "x-1",
    image_drive_file_id: null,
    hair_mode: null,
    recolourable: false,
    name: "N",
    ...c,
  };
  return pool.query(
    `insert into wardrobe_items (org_id, slot, builtin_key, image_drive_file_id, name, hair_mode, recolourable, sort)
     values ($1, $2, $3, $4, $5, $6, $7, 99)`,
    [org, v.slot, v.builtin_key, v.image_drive_file_id, v.name, v.hair_mode, v.recolourable],
  );
};
const refusedWith = async (p: Promise<unknown>, code: string, constraint?: string) => {
  const e = await p.then(
    () => null,
    (err) => err as { code?: string; constraint?: string },
  );
  expect(e?.code).toBe(code);
  if (constraint) expect(e?.constraint).toBe(constraint);
};

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("wardrobe items (db)", () => {
  it("listWardrobeItems: an uploaded item has imageVersion = image_version, a builtin item null", async () => {
    const o = await seeded();
    await pool.query(
      `insert into wardrobe_items (org_id, slot, image_drive_file_id, image_version, name, sort)
       values ($1, 'face', 'file_list_abcdefghij', 4, 'Mask', 99)`,
      [o.orgId],
    );
    const face = (await listWardrobeItems(pool, o.scope)).items.face;
    expect(face.filter((i) => i.builtinKey === null).map((i) => i.imageVersion)).toEqual([4]);
    expect(face.filter((i) => i.builtinKey !== null).every((i) => i.imageVersion === null)).toBe(
      true,
    );
  });

  it("seeds a new org on its first member: rows equal SEED_WARDROBE_ITEMS, all visible, marker set", async () => {
    const o = await seeded();
    const rows = await items(o.orgId);
    const got = rows
      .map((r) => ({
        builtinKey: r.builtin_key,
        slot: r.slot,
        name: r.name,
        hairMode: r.hair_mode,
        recolourable: r.recolourable,
        sort: r.sort,
      }))
      .sort((a, b) => a.builtinKey.localeCompare(b.builtinKey));
    const want = [...SEED_WARDROBE_ITEMS].sort((a, b) => a.builtinKey.localeCompare(b.builtinKey));
    expect(got).toEqual(want);
    expect(rows.every((r) => r.hidden === false)).toBe(true);
    const m = await pool.query(
      "select wardrobe_seeded_at from character_option_catalogs where org_id = $1",
      [o.orgId],
    );
    expect(m.rows[0].wardrobe_seeded_at).not.toBeNull();
  });

  it("a member insert with only the old columns succeeds and seeds colours and items", async () => {
    const o = newOrg();
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, gen_random_uuid(), 'old@simap.example', 'Old')",
      [o.orgId],
    );
    expect(await nColours(o.orgId)).toBe(23);
    expect(await items(o.orgId)).toHaveLength(7);
  });

  it("an org seeded before this migration (marker present, wardrobe_seeded_at null) is seeded; colours stay 23", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set wardrobe_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await items(o.orgId)).toHaveLength(7);
    expect(await nColours(o.orgId)).toBe(23);
  });

  it("an org with no marker: wardrobe_items_seed seeds 23 colours, 7 styles and 7 items", async () => {
    const o = newOrg();
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await nColours(o.orgId)).toBe(23);
    const s = await pool.query(
      "select count(*)::int as n from character_hair_styles where org_id = $1",
      [o.orgId],
    );
    expect(s.rows[0].n).toBe(7);
    expect(await items(o.orgId)).toHaveLength(7);
  });

  it("re-seeding is a no-op: a hidden, renamed, resorted item stays; the colour seed never touches items", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set hidden = true, name = 'Renamed', sort = 50 where org_id = $1 and builtin_key = 'casual'",
      [o.orgId],
    );
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    await pool.query("select character_options_seed($1)", [o.orgId]);
    const rows = await items(o.orgId);
    expect(rows).toHaveLength(7);
    expect(rows.find((r) => r.builtin_key === "casual")).toMatchObject({
      hidden: true,
      name: "Renamed",
      sort: 50,
    });
  });

  it("seed race: two concurrent listWardrobeItems on a fresh org -> 7 clothing items and 19 pets, 23 colours", async () => {
    const o = newOrg();
    const [a, b] = await Promise.all([
      listWardrobeItems(pool, o.scope),
      listWardrobeItems(pool, o.scope),
    ]);
    expect(Object.values(a.items).flat()).toHaveLength(26);
    expect(Object.values(b.items).flat()).toHaveLength(26);
    expect(await items(o.orgId)).toHaveLength(7);
    expect(await nColours(o.orgId)).toBe(23);
  });

  it("org scope: each org has its own 7 clothing items and 19 pets and the list returns only its rows", async () => {
    const a = await seeded();
    const b = await seeded();
    const l = await listWardrobeItems(pool, a.scope);
    const ids = Object.values(l.items)
      .flat()
      .map((i) => i.id);
    const aIds = (await allItems(a.orgId)).map((r) => r.id);
    const bIds = (await allItems(b.orgId)).map((r) => r.id);
    expect(bIds).toHaveLength(26);
    expect([...ids].sort()).toEqual([...aIds].sort());
    expect(ids.some((i) => bIds.includes(i))).toBe(false);
  });

  it("constraints refuse bad rows with their SQLSTATE and name", async () => {
    const o = await seeded();
    const c = (code: string, name: string, v: Record<string, unknown>) =>
      refusedWith(insertItem(o.orgId, v), code, name);
    await c("23514", "wardrobe_items_slot_check", { slot: "hat" });
    await c("23514", "wardrobe_items_slot_check", { slot: "Pet" });
    await c("23514", "wardrobe_items_builtin_key_check", { builtin_key: "Bad_Key" });
    for (const k of ["_x", "a__b", "a_", "a.b", "a-_b"])
      await c("23514", "wardrobe_items_builtin_key_check", { builtin_key: k });
    await c("23514", "wardrobe_items_source_check", { builtin_key: null });
    await c("23514", "wardrobe_items_source_check", { image_drive_file_id: "f1" });
    await c("23514", "wardrobe_items_slot_hair_mode_check", { hair_mode: "trim" });
    await c("23514", "wardrobe_items_slot_hair_mode_check", { slot: "headwear" });
    await c("23514", "wardrobe_items_hair_mode_check", { slot: "headwear", hair_mode: "bald" });
    await c("23514", "wardrobe_items_recolour_check", {
      slot: "headwear",
      hair_mode: "full",
      recolourable: true,
    });
    await c("23514", "wardrobe_items_recolour_check", { recolourable: true });
    await c("23514", "wardrobe_items_name_check", { name: "  " });
    await c("23514", "wardrobe_items_name_check", { name: "x".repeat(41) });
    await c("23505", "wardrobe_items_org_builtin_key", { builtin_key: "glasses" });
    await insertItem(o.orgId, { builtin_key: null, image_drive_file_id: "drive-1" });
    await insertItem(o.orgId, { slot: "pet", builtin_key: "ferret_grey" });
    await insertItem(o.orgId, { builtin_key: "cat_orange2" });
  });
});
