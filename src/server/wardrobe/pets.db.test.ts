import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { SEED_PET_ITEMS, SEED_WARDROBE_ITEMS } from "@/lib/wardrobe/seed";
import { seedIfMissing } from "@/server/character-options/character-options";
import { unlockItem } from "@/server/points/unlock";
import type { OrgDrive } from "@/server/drive/drive";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { reorderWardrobeItems, updateWardrobeItem } from "./edit";
import { replaceWardrobeSheet } from "./sheet";
import { listWardrobeItems } from "./wardrobe";

vi.mock("server-only", () => ({}));

let pool: pg.Pool;
type Org = ReturnType<typeof newOrg>;
const SUB = randomUUID();

const seeded = async (): Promise<Org> => {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
};
const rows = async (org: string, pet: boolean) =>
  (
    await pool.query(
      `select * from wardrobe_items where org_id = $1 and (slot = 'pet') = $2 order by slot, sort, builtin_key`,
      [org, pet],
    )
  ).rows;
const pets = (org: string) => rows(org, true);
const clothing = (org: string) => rows(org, false);
const petsAt = async (org: string) =>
  (
    await pool.query("select pets_seeded_at from character_option_catalogs where org_id = $1", [
      org,
    ])
  ).rows[0]?.pets_seeded_at as Date | null | undefined;
const nColours = async (org: string) =>
  (await pool.query("select count(*)::int as n from character_colours where org_id = $1", [org]))
    .rows[0].n as number;
const seedFns = (org: string) =>
  pool.query("select wardrobe_items_seed($1), wardrobe_pets_seed($1), character_options_seed($1)", [
    org,
  ]);
const N = SEED_PET_ITEMS.length;
// Replay the chain, newest last: re-running only an older file would put its seed body back (the function is replaced).
const PET_MIGRATIONS = [
  "20261217140000_wardrobe_pets_more.sql",
  "20261217180000_wardrobe_pets_boys.sql",
  "20261218120000_wardrobe_pets_snake_white.sql",
  "20261222100000_wardrobe_pets_girls_suit.sql",
  "20261223100000_wardrobe_pets_six.sql",
].map((f) => readFileSync(new URL(`../../../db/migrations/${f}`, import.meta.url), "utf8"));
const KEYS_045 = ["butterfly", "snake", "snowman"];
const BOYS = ["chibi_boy", "coat_boy"];
const WHITE = ["snake_white"];
const HUMANS = ["chibi_girl", "dress_girl", "suit_boy"];
const SIX = ["dino", "bell_cat", "bear_kid", "kungfu_kid", "detective_kid", "magician"];
// Run each migration file as the migrator does: one transaction per file.
const runMigrations = async () => {
  for (const m of PET_MIGRATIONS) await pool.query(`begin;\n${m}\ncommit;`);
};
// Only the newest file: a full replay marks unmarked orgs in an older file and would hide a broken union here.
const runLatest = () => pool.query(`begin;\n${PET_MIGRATIONS.at(-1)}\ncommit;`);
// GAME-053 and newer: the older file runs, then the newest puts the current seed body back.
const run053 = async () => {
  for (const m of PET_MIGRATIONS.slice(-2)) await pool.query(`begin;\n${m}\ncommit;`);
};
const dropKeys = (org: string, keys: string[]) =>
  pool.query("delete from wardrobe_items where org_id = $1 and builtin_key = any($2)", [org, keys]);
const dtoPets = async (o: Org) => (await listWardrobeItems(pool, o.scope)).items.pet;
function ok<T>(r: { ok: true; value: T } | { ok: false }): T {
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
  return r.value;
}
const refused = (r: { ok: boolean }, status: number, code: string) =>
  expect(r).toMatchObject({ ok: false, status, code });
const shape = (r: Record<string, unknown>) => ({
  builtinKey: r.builtin_key,
  slot: r.slot,
  name: r.name,
  hairMode: r.hair_mode,
  recolourable: r.recolourable,
  sort: r.sort,
  price: r.price,
});

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("starter pets (db)", () => {
  it("a new org's first member seeds 19 pets equal to SEED_PET_ITEMS (price 500, not recolourable, visible) and pets_seeded_at", async () => {
    const o = await seeded();
    const got = await pets(o.orgId);
    expect(got.map(shape)).toEqual(SEED_PET_ITEMS);
    expect(got.every((r) => r.hidden === false && r.image_drive_file_id === null)).toBe(true);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
    expect((await dtoPets(o)).map((p) => p.builtinKey)).toEqual(
      SEED_PET_ITEMS.map((p) => p.builtinKey),
    );
  });

  it("a previous-image member insert (old columns only) seeds 12 clothing items and 19 pets", async () => {
    const o = newOrg();
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, gen_random_uuid(), 'old@simap.example', 'Old')",
      [o.orgId],
    );
    expect(await clothing(o.orgId)).toHaveLength(SEED_WARDROBE_ITEMS.length);
    expect(await pets(o.orgId)).toHaveLength(N);
  });

  it("pre-migration org: delete pets and set pets_seeded_at null, then wardrobe_items_seed adds exactly 19 pets; clothing rows (incl. an edited one) unchanged", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set name = 'Renamed', hidden = true where org_id = $1 and builtin_key = 'casual'",
      [o.orgId],
    );
    const before = await clothing(o.orgId);
    await pool.query("delete from wardrobe_items where org_id = $1 and slot = 'pet'", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect((await pets(o.orgId)).map(shape)).toEqual(SEED_PET_ITEMS);
    expect(await clothing(o.orgId)).toEqual(before);
  });

  it("idempotent: both seed functions twice keep 19 pets; a renamed, hidden, repriced or price-cleared pet keeps its edits", async () => {
    const o = await seeded();
    await pool.query(
      `update wardrobe_items set name = 'Rex', hidden = true, price = 20 where org_id = $1 and builtin_key = 'shiba'`,
      [o.orgId],
    );
    await pool.query(
      `update wardrobe_items set price = null, sort = 9 where org_id = $1 and builtin_key = 'corgi'`,
      [o.orgId],
    );
    await seedFns(o.orgId);
    await seedFns(o.orgId);
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    expect(got.find((r) => r.builtin_key === "shiba")).toMatchObject({
      name: "Rex",
      hidden: true,
      price: 20,
    });
    expect(got.find((r) => r.builtin_key === "corgi")).toMatchObject({ price: null, sort: 9 });
  });

  it("marker reset with pets present: pets_seeded_at null, then seed gives still 19 rows (on conflict)", async () => {
    const o = await seeded();
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await pets(o.orgId)).toHaveLength(N);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
  });

  it("wardrobe_pets_seed alone on a bare org, then wardrobe_items_seed gives 12 + 19, colours 23", async () => {
    const o = newOrg();
    await pool.query("select wardrobe_pets_seed($1)", [o.orgId]);
    expect(await pets(o.orgId)).toHaveLength(N);
    expect(await clothing(o.orgId)).toHaveLength(0);
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await clothing(o.orgId)).toHaveLength(12);
    expect(await pets(o.orgId)).toHaveLength(N);
    expect(await nColours(o.orgId)).toBe(23);
  });

  it("seed race: two concurrent listWardrobeItems on a fresh org give 19 pets", async () => {
    const o = newOrg();
    const [a, b] = await Promise.all([
      listWardrobeItems(pool, o.scope),
      listWardrobeItems(pool, o.scope),
    ]);
    expect(a.items.pet).toHaveLength(N);
    expect(b.items.pet).toHaveLength(N);
    expect(await pets(o.orgId)).toHaveLength(N);
  });

  it("seedIfMissing seeds pets when wardrobe_seeded_at is set but pets_seeded_at is null", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1 and slot = 'pet'", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await seedIfMissing(pool, o.scope);
    expect(await pets(o.orgId)).toHaveLength(N);
  });

  it("Admin renames, reorders (slot pet), hides and prices / clears the price of a pet; audit rows written", async () => {
    const o = await seeded();
    const list = await dtoPets(o);
    const [cat, , shiba] = list;
    const upd = (id: string, p: Parameters<typeof updateWardrobeItem>[4]) =>
      updateWardrobeItem(pool, o.scope, SUB, id, p);
    expect(ok(await upd(cat!.id, { name: "Tom" })).name).toBe("Tom");
    expect(ok(await upd(cat!.id, { hidden: true })).hidden).toBe(true);
    expect(ok(await upd(shiba!.id, { price: 750 })).price).toBe(750);
    expect(ok(await upd(shiba!.id, { price: null })).price).toBeNull();
    const rev = list.map((p) => p.id).reverse();
    expect(ok(await reorderWardrobeItems(pool, o.scope, SUB, "pet", rev)).map((p) => p.id)).toEqual(
      rev,
    );
    expect((await dtoPets(o)).map((p) => p.id)).toEqual(rev);
    const au = await pool.query(
      "select action from audit_log where org_id = $1 and action like 'wardrobe_item.%'",
      [o.orgId],
    );
    expect(au.rows.map((r) => r.action).sort()).toEqual([
      "wardrobe_item.reorder",
      "wardrobe_item.update",
      "wardrobe_item.update",
      "wardrobe_item.update",
      "wardrobe_item.update",
    ]);
  });

  it("backfill: an org in the pre-GAME-045 state (16 pets, marker set, a renamed and hidden shiba) gets exactly the 3 new pets at sort 4..6; starters and clothing unchanged", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set name = 'Rex', hidden = true where org_id = $1 and builtin_key = 'shiba'",
      [o.orgId],
    );
    await dropKeys(o.orgId, KEYS_045);
    const starters = await pets(o.orgId);
    const cl = await clothing(o.orgId);
    expect(starters).toHaveLength(N - KEYS_045.length);
    await runMigrations();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    expect(got.filter((r) => !KEYS_045.includes(r.builtin_key as string))).toEqual(starters);
    const added = got.filter((r) => KEYS_045.includes(r.builtin_key as string));
    expect(added.map(shape)).toEqual(SEED_PET_ITEMS.filter((p) => KEYS_045.includes(p.builtinKey)));
    expect(added.every((r) => r.hidden === false)).toBe(true);
    expect(await clothing(o.orgId)).toEqual(cl);
  });

  it("re-running the migration file adds nothing: pet rows of the org deep-equal before and after", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, KEYS_045);
    await runMigrations();
    const before = await pets(o.orgId);
    await runMigrations();
    expect(await pets(o.orgId)).toEqual(before);
  });

  it("an org with an Admin-edited snake and no butterfly: the migration adds butterfly and snowman only; snake keeps every edit", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, KEYS_045);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
       values ($1, 'pet', 'snake', 'Python', false, 50, 9, true)`,
      [o.orgId],
    );
    await runMigrations();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    const snakes = got.filter((r) => r.builtin_key === "snake");
    expect(snakes).toHaveLength(1);
    expect(snakes[0]).toMatchObject({ name: "Python", price: 50, sort: 9, hidden: true });
    expect(got.filter((r) => r.builtin_key === "butterfly")).toHaveLength(1);
    expect(got.filter((r) => r.builtin_key === "snowman")).toHaveLength(1);
  });

  it("R6 backfill: A's edited snake survives, B gets its own 3 rows, B cannot see or PATCH A's butterfly or reorder with A's ids", async () => {
    const a = await seeded();
    const b = await seeded();
    for (const o of [a, b]) await dropKeys(o.orgId, KEYS_045);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort)
       values ($1, 'pet', 'snake', 'Python', false, 50, 9)`,
      [a.orgId],
    );
    await runMigrations();
    expect(await pets(b.orgId)).toHaveLength(N);
    expect((await pets(a.orgId)).find((r) => r.builtin_key === "snake")).toMatchObject({
      name: "Python",
    });
    const aIds = (await dtoPets(a)).map((p) => p.id);
    expect((await dtoPets(b)).some((p) => aIds.includes(p.id))).toBe(false);
    const aButterfly = (await dtoPets(a)).find((p) => p.builtinKey === "butterfly")!;
    refused(
      await updateWardrobeItem(pool, b.scope, SUB, aButterfly.id, { name: "Hijack" }),
      404,
      "not_found",
    );
    refused(await reorderWardrobeItems(pool, b.scope, SUB, "pet", aIds), 422, "invalid_order");
  });

  it("GAME-048 backfill: an org in the pre-GAME-048 state (17 pets, marker set, a renamed and hidden shiba) gets exactly chibi_boy and coat_boy at sort 7..8, price 500, visible, not recolourable; the other 17 pets and clothing unchanged", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set name = 'Rex', hidden = true where org_id = $1 and builtin_key = 'shiba'",
      [o.orgId],
    );
    await dropKeys(o.orgId, BOYS);
    const before = await pets(o.orgId);
    const cl = await clothing(o.orgId);
    expect(before).toHaveLength(N - BOYS.length);
    await runMigrations();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    expect(got.filter((r) => !BOYS.includes(r.builtin_key as string))).toEqual(before);
    const boys = got.filter((r) => BOYS.includes(r.builtin_key as string));
    expect(boys.map(shape)).toEqual(SEED_PET_ITEMS.filter((p) => BOYS.includes(p.builtinKey)));
    expect(boys.map((r) => r.sort)).toEqual([7, 8]);
    expect(boys.every((r) => r.hidden === false && r.recolourable === false)).toBe(true);
    expect(await clothing(o.orgId)).toEqual(cl);
  });

  it("GAME-048 re-running the migrations adds nothing: pet rows deep-equal before and after", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, BOYS);
    await runMigrations();
    const before = await pets(o.orgId);
    await runMigrations();
    expect(await pets(o.orgId)).toEqual(before);
  });

  it("GAME-048 an org with an Admin-edited coat_boy (renamed 'Trench', hidden, price 50, sort 9) and no chibi_boy: the migration adds chibi_boy only; coat_boy keeps every edit; one coat_boy row", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, BOYS);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
       values ($1, 'pet', 'coat_boy', 'Trench', false, 50, 9, true)`,
      [o.orgId],
    );
    await runMigrations();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    const coats = got.filter((r) => r.builtin_key === "coat_boy");
    expect(coats).toHaveLength(1);
    expect(coats[0]).toMatchObject({ name: "Trench", price: 50, sort: 9, hidden: true });
    expect(got.filter((r) => r.builtin_key === "chibi_boy")).toHaveLength(1);
  });

  it("GAME-048 an unmarked org (pets deleted, marker null) gets all 19 from the migration's union and its marker set", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1 and slot = 'pet'", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await runMigrations();
    expect((await pets(o.orgId)).map(shape)).toEqual(SEED_PET_ITEMS);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
  });

  it("GAME-048 R6 backfill: A's edited coat_boy survives, B gets its own 2 rows, B cannot see or PATCH A's chibi_boy or reorder with A's ids", async () => {
    const a = await seeded();
    const b = await seeded();
    for (const o of [a, b]) await dropKeys(o.orgId, BOYS);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort)
       values ($1, 'pet', 'coat_boy', 'Trench', false, 50, 9)`,
      [a.orgId],
    );
    await runMigrations();
    expect(await pets(b.orgId)).toHaveLength(N);
    expect((await pets(a.orgId)).find((r) => r.builtin_key === "coat_boy")).toMatchObject({
      name: "Trench",
    });
    const aIds = (await dtoPets(a)).map((p) => p.id);
    expect((await dtoPets(b)).some((p) => aIds.includes(p.id))).toBe(false);
    const aChibi = (await dtoPets(a)).find((p) => p.builtinKey === "chibi_boy")!;
    refused(
      await updateWardrobeItem(pool, b.scope, SUB, aChibi.id, { name: "Hijack" }),
      404,
      "not_found",
    );
    refused(await reorderWardrobeItems(pool, b.scope, SUB, "pet", aIds), 422, "invalid_order");
  });

  it("GAME-051 backfill: an org in the pre-GAME-051 state (18 pets, marker set, a renamed and hidden shiba) gets exactly snake_white at sort 9, price 500, visible, not recolourable; the other 18 pets and clothing unchanged", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set name = 'Rex', hidden = true where org_id = $1 and builtin_key = 'shiba'",
      [o.orgId],
    );
    await dropKeys(o.orgId, WHITE);
    const before = await pets(o.orgId);
    const cl = await clothing(o.orgId);
    expect(before).toHaveLength(N - WHITE.length);
    await runMigrations();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    expect(got.filter((r) => !WHITE.includes(r.builtin_key as string))).toEqual(before);
    const white = got.filter((r) => WHITE.includes(r.builtin_key as string));
    expect(white.map(shape)).toEqual(SEED_PET_ITEMS.filter((p) => WHITE.includes(p.builtinKey)));
    expect(white.map((r) => r.sort)).toEqual([9]);
    expect(white.every((r) => r.hidden === false && r.recolourable === false)).toBe(true);
    expect(await clothing(o.orgId)).toEqual(cl);
  });

  it("GAME-051 re-running the migrations adds nothing: pet rows deep-equal before and after", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, WHITE);
    await runMigrations();
    const before = await pets(o.orgId);
    await runMigrations();
    expect(await pets(o.orgId)).toEqual(before);
  });

  it("GAME-051 an org with an Admin-edited snake_white (renamed 'Pearl', hidden, price 50, sort 10): the migration keeps every edit; one snake_white row; 19 pets", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, WHITE);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
       values ($1, 'pet', 'snake_white', 'Pearl', false, 50, 10, true)`,
      [o.orgId],
    );
    await runMigrations();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    const whites = got.filter((r) => r.builtin_key === "snake_white");
    expect(whites).toHaveLength(1);
    expect(whites[0]).toMatchObject({ name: "Pearl", price: 50, sort: 10, hidden: true });
  });

  it("GAME-051 an unmarked org (pets deleted, marker null) gets all 19 from the migration's union and its marker set", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1 and slot = 'pet'", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await runMigrations();
    expect((await pets(o.orgId)).map(shape)).toEqual(SEED_PET_ITEMS);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
  });

  it("GAME-051 R6 backfill: A's edited snake_white survives, B gets its own row, B cannot see or PATCH A's snake_white or reorder with A's ids", async () => {
    const a = await seeded();
    const b = await seeded();
    for (const o of [a, b]) await dropKeys(o.orgId, WHITE);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort)
       values ($1, 'pet', 'snake_white', 'Pearl', false, 50, 10)`,
      [a.orgId],
    );
    await runMigrations();
    const bRows = await pets(b.orgId);
    expect(bRows).toHaveLength(N);
    const aWhite = (await pets(a.orgId)).find((r) => r.builtin_key === "snake_white");
    expect(aWhite).toMatchObject({ name: "Pearl" });
    const bWhite = bRows.filter((r) => r.builtin_key === "snake_white");
    expect(bWhite).toHaveLength(1);
    expect(bWhite[0]!.id).not.toBe(aWhite!.id);
    const aIds = (await dtoPets(a)).map((p) => p.id);
    expect((await dtoPets(b)).some((p) => aIds.includes(p.id))).toBe(false);
    const aSnake = (await dtoPets(a)).find((p) => p.builtinKey === "snake_white")!;
    refused(
      await updateWardrobeItem(pool, b.scope, SUB, aSnake.id, { name: "Hijack" }),
      404,
      "not_found",
    );
    refused(await reorderWardrobeItems(pool, b.scope, SUB, "pet", aIds), 422, "invalid_order");
  });

  it("GAME-053 backfill: exactly chibi_girl, dress_girl and suit_boy are added at sort 10..12, visible; other pets (an uploaded one included) and clothing unchanged; ties ordered by name", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set name = 'Rex', hidden = true where org_id = $1 and builtin_key = 'shiba'",
      [o.orgId],
    );
    await dropKeys(o.orgId, HUMANS);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, name, recolourable, price, sort, image_drive_file_id)
       values ($1, 'pet', 'Parrot', false, 100, 10, 'drive-file-1')`,
      [o.orgId],
    );
    const before = await pets(o.orgId);
    const cl = await clothing(o.orgId);
    expect(before).toHaveLength(N - HUMANS.length + 1);
    await run053();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N + 1);
    expect(got.filter((r) => !HUMANS.includes(r.builtin_key as string))).toEqual(before);
    const added = got.filter((r) => HUMANS.includes(r.builtin_key as string));
    expect(added.map(shape)).toEqual(SEED_PET_ITEMS.filter((p) => HUMANS.includes(p.builtinKey)));
    expect(added.map((r) => r.sort)).toEqual([10, 11, 12]);
    expect(added.every((r) => r.hidden === false && r.recolourable === false)).toBe(true);
    expect(await clothing(o.orgId)).toEqual(cl);
    // The shiba is hidden but still listed for management; "Chibi girl" sorts before the upload "Parrot" at sort 10.
    const tail = (await dtoPets(o)).slice(-4 - SIX.length, -SIX.length);
    expect(tail.map((p) => p.name)).toEqual(["Chibi girl", "Parrot", "Dress girl", "Suit boy"]);
  });

  it("GAME-053 re-running the migration adds nothing: pet rows deep-equal before and after", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, HUMANS);
    await run053();
    const before = await pets(o.orgId);
    await run053();
    expect(await pets(o.orgId)).toEqual(before);
  });

  it("GAME-053 an org with an Admin-edited dress_girl (renamed 'Rosa', hidden, price 50, sort 13): only chibi_girl and suit_boy are added; dress_girl keeps every edit; one dress_girl row", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, HUMANS);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
       values ($1, 'pet', 'dress_girl', 'Rosa', false, 50, 13, true)`,
      [o.orgId],
    );
    const edited = await pets(o.orgId);
    await run053();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    const dresses = got.filter((r) => r.builtin_key === "dress_girl");
    expect(dresses).toHaveLength(1);
    expect(dresses[0]).toEqual(edited.find((r) => r.builtin_key === "dress_girl"));
    expect(dresses[0]).toMatchObject({ name: "Rosa", price: 50, sort: 13, hidden: true });
    expect(got.filter((r) => r.builtin_key === "chibi_girl")).toHaveLength(1);
    expect(got.filter((r) => r.builtin_key === "suit_boy")).toHaveLength(1);
  });

  it("GAME-053 an unmarked org (pets deleted, marker null) gets all 19 from the migration's union and its marker set", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1 and slot = 'pet'", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await run053();
    expect((await pets(o.orgId)).map(shape)).toEqual(SEED_PET_ITEMS);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
  });

  it("GAME-053 R6 backfill: A's edited dress_girl survives, B gets its own 3 rows, B cannot see or PATCH A's dress_girl or reorder with A's ids", async () => {
    const a = await seeded();
    const b = await seeded();
    for (const o of [a, b]) await dropKeys(o.orgId, HUMANS);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort)
       values ($1, 'pet', 'dress_girl', 'Rosa', false, 50, 13)`,
      [a.orgId],
    );
    await run053();
    const bRows = await pets(b.orgId);
    expect(bRows).toHaveLength(N);
    expect(bRows.filter((r) => HUMANS.includes(r.builtin_key as string))).toHaveLength(3);
    expect((await pets(a.orgId)).find((r) => r.builtin_key === "dress_girl")).toMatchObject({
      name: "Rosa",
    });
    const aIds = (await dtoPets(a)).map((p) => p.id);
    expect((await dtoPets(b)).some((p) => aIds.includes(p.id))).toBe(false);
    const aDress = (await dtoPets(a)).find((p) => p.builtinKey === "dress_girl")!;
    refused(
      await updateWardrobeItem(pool, b.scope, SUB, aDress.id, { name: "Hijack" }),
      404,
      "not_found",
    );
    refused(await reorderWardrobeItems(pool, b.scope, SUB, "pet", aIds), 422, "invalid_order");
  });

  it("GAME-056 backfill: exactly the six D237 pets are added at sort 13..18, visible; other pets (an uploaded one included) and clothing unchanged; ties ordered by name", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set name = 'Rex', hidden = true where org_id = $1 and builtin_key = 'shiba'",
      [o.orgId],
    );
    await dropKeys(o.orgId, SIX);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, name, recolourable, price, sort, image_drive_file_id)
       values ($1, 'pet', 'Parrot', false, 100, 13, 'drive-file-1')`,
      [o.orgId],
    );
    const before = await pets(o.orgId);
    const cl = await clothing(o.orgId);
    expect(before).toHaveLength(N - SIX.length + 1);
    await runLatest();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N + 1);
    expect(got.filter((r) => !SIX.includes(r.builtin_key as string))).toEqual(before);
    const added = got.filter((r) => SIX.includes(r.builtin_key as string));
    expect(added.map(shape)).toEqual(SEED_PET_ITEMS.filter((p) => SIX.includes(p.builtinKey)));
    expect(added.map((r) => r.sort)).toEqual([13, 14, 15, 16, 17, 18]);
    expect(added.every((r) => r.hidden === false && r.recolourable === false)).toBe(true);
    expect(await clothing(o.orgId)).toEqual(cl);
    // The shiba is hidden but still listed for management; "Dino" sorts before the upload "Parrot" at sort 13.
    expect((await dtoPets(o)).slice(-7).map((p) => p.name)).toEqual([
      "Dino",
      "Parrot",
      "Bell cat",
      "Bear kid",
      "Kung fu kid",
      "Detective kid",
      "Magician",
    ]);
  });

  it("GAME-056 re-running the migration adds nothing: pet rows deep-equal before and after", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, SIX);
    await runLatest();
    const before = await pets(o.orgId);
    await runLatest();
    expect(await pets(o.orgId)).toEqual(before);
  });

  it("GAME-056 an org with an Admin-edited bell_cat (renamed 'Mimi', hidden, price 50, sort 19): only the other five are added; bell_cat keeps every edit; one bell_cat row", async () => {
    const o = await seeded();
    await dropKeys(o.orgId, SIX);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
       values ($1, 'pet', 'bell_cat', 'Mimi', false, 50, 19, true)`,
      [o.orgId],
    );
    const edited = await pets(o.orgId);
    await runLatest();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    const bells = got.filter((r) => r.builtin_key === "bell_cat");
    expect(bells).toHaveLength(1);
    expect(bells[0]).toEqual(edited.find((r) => r.builtin_key === "bell_cat"));
    expect(bells[0]).toMatchObject({ name: "Mimi", price: 50, sort: 19, hidden: true });
    const others = SIX.filter((k) => k !== "bell_cat");
    expect(got.map((r) => r.builtin_key).filter((k) => others.includes(k as string))).toEqual(
      others,
    );
  });

  it("GAME-056 an unmarked org (pets deleted, marker null) gets all 19 from the migration's union and its marker set", async () => {
    const o = await seeded();
    await pool.query("delete from wardrobe_items where org_id = $1 and slot = 'pet'", [o.orgId]);
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await runLatest();
    expect((await pets(o.orgId)).map(shape)).toEqual(SEED_PET_ITEMS);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
  });

  it("GAME-056 R6 backfill: A's edited bell_cat survives, B gets its own 6 rows, B cannot see or PATCH A's bell_cat or reorder with A's ids", async () => {
    const a = await seeded();
    const b = await seeded();
    for (const o of [a, b]) await dropKeys(o.orgId, SIX);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort)
       values ($1, 'pet', 'bell_cat', 'Mimi', false, 50, 19)`,
      [a.orgId],
    );
    await runLatest();
    const bRows = await pets(b.orgId);
    expect(bRows).toHaveLength(N);
    expect(bRows.filter((r) => SIX.includes(r.builtin_key as string))).toHaveLength(6);
    expect((await pets(a.orgId)).find((r) => r.builtin_key === "bell_cat")).toMatchObject({
      name: "Mimi",
    });
    const aIds = (await dtoPets(a)).map((p) => p.id);
    expect((await dtoPets(b)).some((p) => aIds.includes(p.id))).toBe(false);
    const aBell = (await dtoPets(a)).find((p) => p.builtinKey === "bell_cat")!;
    refused(
      await updateWardrobeItem(pool, b.scope, SUB, aBell.id, { name: "Hijack" }),
      404,
      "not_found",
    );
    refused(await reorderWardrobeItems(pool, b.scope, SUB, "pet", aIds), 422, "invalid_order");
  });

  it("R6: org B's list has none of A's pets; B PATCH of A's pet gives 404; B reorder with A's pet ids gives 422 invalid_order; B unlock of A's pet gives 404; A's rows unchanged", async () => {
    const a = await seeded();
    const b = await seeded();
    const aPets = await dtoPets(a);
    const aIds = aPets.map((p) => p.id);
    const bIds = (await dtoPets(b)).map((p) => p.id);
    expect(bIds.some((i) => aIds.includes(i))).toBe(false);
    const before = await pets(a.orgId);
    refused(
      await updateWardrobeItem(pool, b.scope, SUB, aIds[0]!, { name: "Hijack" }),
      404,
      "not_found",
    );
    refused(await reorderWardrobeItems(pool, b.scope, SUB, "pet", aIds), 422, "invalid_order");
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [b.orgId]);
    const bm = await addMember(pool, b.orgId);
    const bSub: string = (await pool.query("select sub from members where id = $1", [bm])).rows[0]
      .sub;
    const r = await unlockItem(pool, b.scope, { sub: bSub, access: "member" }, aIds[0]!, {
      requestId: randomUUID(),
      expectedPrice: 500,
    });
    expect(r).toMatchObject({ ok: false, status: 404, code: "not_found" });
    expect(await pets(a.orgId)).toEqual(before);
  });

  it("a member unlocks a pet (points on): one purchase row of -500 and one unlock", async () => {
    const o = await seeded();
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [o.orgId]);
    const mid = (await pool.query("select id, sub from members where org_id = $1", [o.orgId]))
      .rows[0];
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       values ($1, $2, 600, 'grant', $3, 'seed', 'system')`,
      [o.orgId, mid.id, randomUUID()],
    );
    const pet = (await dtoPets(o))[0]!;
    const r = await unlockItem(pool, o.scope, { sub: mid.sub, access: "member" }, pet.id, {
      requestId: randomUUID(),
      expectedPrice: 500,
    });
    expect(r).toMatchObject({ ok: true, status: 201 });
    const led = await pool.query(
      "select amount from points_ledger where org_id = $1 and source = 'purchase'",
      [o.orgId],
    );
    expect(led.rows).toEqual([{ amount: -500 }]);
    const u = await pool.query("select item_id from wardrobe_unlocks where org_id = $1", [o.orgId]);
    expect(u.rows).toEqual([{ item_id: pet.id }]);
  });

  it("replaceWardrobeSheet on a pet gives 422 not_allowed, no Drive call", async () => {
    const o = await seeded();
    const calls: string[] = [];
    const drive: OrgDrive = {
      uploadOrgFile: async () => {
        calls.push("upload");
        throw new Error("not used");
      },
      getFile: async () => {
        calls.push("get");
        throw new Error("not used");
      },
      openFile: () => Promise.reject(new Error("not used")),
      deleteFile: async () => {
        calls.push("delete");
      },
    };
    const pet = (await dtoPets(o))[0]!;
    const r = await replaceWardrobeSheet(
      pool,
      () => drive,
      o.scope,
      SUB,
      pet.id,
      new Uint8Array([1, 2, 3]),
    );
    expect(r).toMatchObject({ ok: false, status: 422, code: "not_allowed" });
    expect(calls).toEqual([]);
  });
});
