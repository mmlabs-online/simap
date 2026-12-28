import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { SEED_WARDROBE_ITEMS } from "@/lib/wardrobe/seed";
import { updateWardrobeItem } from "./edit";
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
/** The clothing items of the org: the GAME-017 seed of 7 plus the 5 of GAME-058 (pets are GAME-037, see pets.db.test.ts). */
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

const TET = ["ao-dai-red", "ao-dai-men", "ao-dai-colour", "khan-dong", "khan-man"];
const TET_SQL = readFileSync(
  new URL("../../../db/migrations/20261228100000_wardrobe_tet_clothing.sql", import.meta.url),
  "utf8",
);
/** Runs the GAME-058 file as the migrator does: one transaction. */
const runTet = () => pool.query(`begin;\n${TET_SQL}\ncommit;`);
const dropTet = (org: string) =>
  pool.query("delete from wardrobe_items where org_id = $1 and builtin_key = any($2)", [org, TET]);
const isTet = (r: { builtin_key: string | null }) => TET.includes(r.builtin_key ?? "");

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
        price: r.price,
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
    expect(await items(o.orgId)).toHaveLength(12);
  });

  it("an org seeded before this migration (marker present, wardrobe_seeded_at null) is seeded; colours stay 23", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set wardrobe_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await items(o.orgId)).toHaveLength(12);
    expect(await nColours(o.orgId)).toBe(23);
  });

  it("an org with no marker: wardrobe_items_seed seeds 23 colours, 7 styles and 12 items", async () => {
    const o = newOrg();
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await nColours(o.orgId)).toBe(23);
    const s = await pool.query(
      "select count(*)::int as n from character_hair_styles where org_id = $1",
      [o.orgId],
    );
    expect(s.rows[0].n).toBe(7);
    expect(await items(o.orgId)).toHaveLength(12);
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
    expect(rows).toHaveLength(12);
    expect(rows.find((r) => r.builtin_key === "casual")).toMatchObject({
      hidden: true,
      name: "Renamed",
      sort: 50,
    });
  });

  it("seed race: two concurrent listWardrobeItems on a fresh org -> 12 clothing items and 19 pets, 23 colours", async () => {
    const o = newOrg();
    const [a, b] = await Promise.all([
      listWardrobeItems(pool, o.scope),
      listWardrobeItems(pool, o.scope),
    ]);
    expect(Object.values(a.items).flat()).toHaveLength(31);
    expect(Object.values(b.items).flat()).toHaveLength(31);
    expect(await items(o.orgId)).toHaveLength(12);
    expect(await nColours(o.orgId)).toBe(23);
  });

  it("org scope: each org has its own 12 clothing items and 19 pets and the list returns only its rows", async () => {
    const a = await seeded();
    const b = await seeded();
    const l = await listWardrobeItems(pool, a.scope);
    const ids = Object.values(l.items)
      .flat()
      .map((i) => i.id);
    const aIds = (await allItems(a.orgId)).map((r) => r.id);
    const bIds = (await allItems(b.orgId)).map((r) => r.id);
    expect(bIds).toHaveLength(31);
    expect([...ids].sort()).toEqual([...aIds].sort());
    expect(ids.some((i) => bIds.includes(i))).toBe(false);
  });

  it("GAME-058 backfill: a seeded org gets exactly the five Tết items at 200, visible; every other row (edited, uploaded, pets) is unchanged; a re-run adds nothing", async () => {
    const o = await seeded();
    await dropTet(o.orgId);
    await pool.query(
      "update wardrobe_items set hidden = true, name = 'Kept', price = 40 where org_id = $1 and builtin_key = 'casual'",
      [o.orgId],
    );
    await pool.query(
      `insert into wardrobe_items (org_id, slot, image_drive_file_id, image_version, name, sort)
       values ($1, 'outfit', 'file_tet_abcdefghijk', 1, 'Uploaded suit', 3)`,
      [o.orgId],
    );
    const before = await allItems(o.orgId);
    await runTet();
    const after = await allItems(o.orgId);
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect(after.filter((r) => !isTet(r)).sort(byId)).toEqual(before.sort(byId));
    const added = after.filter(isTet);
    expect(added).toHaveLength(5);
    expect(added.every((r) => r.price === 200 && r.hidden === false)).toBe(true);
    const shape = added.map((r) => ({
      builtinKey: r.builtin_key,
      slot: r.slot,
      name: r.name,
      hairMode: r.hair_mode,
      recolourable: r.recolourable,
      sort: r.sort,
      price: r.price,
    }));
    const want = SEED_WARDROBE_ITEMS.filter((i) => TET.includes(i.builtinKey));
    expect(shape).toHaveLength(want.length);
    expect(shape).toEqual(expect.arrayContaining(want));
    await runTet();
    expect((await allItems(o.orgId)).sort(byId)).toEqual(after.sort(byId));
  });

  it("GAME-058 an org with an Admin-edited ao-dai-red keeps every edit and gets the other four", async () => {
    const o = await seeded();
    await dropTet(o.orgId);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, price, sort, hidden)
       values ($1, 'outfit', 'ao-dai-red', 'Lucky', 50, 9, true)`,
      [o.orgId],
    );
    const edited = (await items(o.orgId)).filter(isTet);
    await runTet();
    const got = (await items(o.orgId)).filter(isTet);
    expect(got).toHaveLength(5);
    expect(got.filter((r) => r.builtin_key === "ao-dai-red")).toEqual(edited);
  });

  it("GAME-058 an unmarked org gets all 12 from the migration's union and its marker set", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1 and slot <> 'pet'", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set wardrobe_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await runTet();
    expect(await items(o.orgId)).toHaveLength(12);
    const m = await pool.query(
      "select wardrobe_seeded_at from character_option_catalogs where org_id = $1",
      [o.orgId],
    );
    expect(m.rows[0].wardrobe_seeded_at).not.toBeNull();
  });

  it("GAME-058 R6: B gets its own five rows, does not list A's and cannot PATCH A's ao-dai-red (404)", async () => {
    const a = await seeded();
    const b = await seeded();
    for (const o of [a, b]) await dropTet(o.orgId);
    await runTet();
    const aRed = (await items(a.orgId)).find((r) => r.builtin_key === "ao-dai-red")!;
    const bIds = Object.values((await listWardrobeItems(pool, b.scope)).items)
      .flat()
      .map((i) => i.id);
    expect((await items(b.orgId)).filter(isTet)).toHaveLength(5);
    expect(bIds).not.toContain(aRed.id);
    const r = await updateWardrobeItem(pool, b.scope, randomUUID(), aRed.id, { name: "Hijack" });
    expect(r).toMatchObject({ ok: false, status: 404, code: "not_found" });
    expect((await items(a.orgId)).find((x) => x.id === aRed.id)).toEqual(aRed);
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
