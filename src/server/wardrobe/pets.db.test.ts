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
      `select * from wardrobe_items where org_id = $1 and (slot = 'pet') = $2 order by slot, sort`,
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
const MIGRATION = readFileSync(
  new URL("../../../db/migrations/20261217140000_wardrobe_pets_more.sql", import.meta.url),
  "utf8",
);
const NEW_KEYS = ["butterfly", "snake", "snowman"];
// Run the migration file as the migrator does: one transaction.
const runMigration = () => pool.query(`begin;\n${MIGRATION}\ncommit;`);
const dropNew = (org: string) =>
  pool.query("delete from wardrobe_items where org_id = $1 and builtin_key = any($2)", [
    org,
    NEW_KEYS,
  ]);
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
  it("a new org's first member seeds 7 pets equal to SEED_PET_ITEMS (price 500, not recolourable, visible) and pets_seeded_at", async () => {
    const o = await seeded();
    const got = await pets(o.orgId);
    expect(got.map(shape)).toEqual(SEED_PET_ITEMS);
    expect(got.every((r) => r.hidden === false && r.image_drive_file_id === null)).toBe(true);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
    expect((await dtoPets(o)).map((p) => p.builtinKey)).toEqual(
      SEED_PET_ITEMS.map((p) => p.builtinKey),
    );
  });

  it("a previous-image member insert (old columns only) seeds 7 clothing items and 7 pets", async () => {
    const o = newOrg();
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, gen_random_uuid(), 'old@simap.example', 'Old')",
      [o.orgId],
    );
    expect(await clothing(o.orgId)).toHaveLength(SEED_WARDROBE_ITEMS.length);
    expect(await pets(o.orgId)).toHaveLength(N);
  });

  it("pre-migration org: delete pets and set pets_seeded_at null, then wardrobe_items_seed adds exactly 7 pets; clothing rows (incl. an edited one) unchanged", async () => {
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

  it("idempotent: both seed functions twice keep 7 pets; a renamed, hidden, repriced or price-cleared pet keeps its edits", async () => {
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

  it("marker reset with pets present: pets_seeded_at null, then seed gives still 7 rows (on conflict)", async () => {
    const o = await seeded();
    await pool.query(
      "update character_option_catalogs set pets_seeded_at = null where org_id = $1",
      [o.orgId],
    );
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await pets(o.orgId)).toHaveLength(N);
    expect(await petsAt(o.orgId)).toBeInstanceOf(Date);
  });

  it("wardrobe_pets_seed alone on a bare org, then wardrobe_items_seed gives 7 + 7, colours 23", async () => {
    const o = newOrg();
    await pool.query("select wardrobe_pets_seed($1)", [o.orgId]);
    expect(await pets(o.orgId)).toHaveLength(N);
    expect(await clothing(o.orgId)).toHaveLength(0);
    await pool.query("select wardrobe_items_seed($1)", [o.orgId]);
    expect(await clothing(o.orgId)).toHaveLength(7);
    expect(await pets(o.orgId)).toHaveLength(N);
    expect(await nColours(o.orgId)).toBe(23);
  });

  it("seed race: two concurrent listWardrobeItems on a fresh org give 7 pets", async () => {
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

  it("backfill: an org in the pre-GAME-045 state (4 starters, marker set, a renamed and hidden shiba) gets exactly the 3 new pets at sort 4..6; starters and clothing unchanged", async () => {
    const o = await seeded();
    await pool.query(
      "update wardrobe_items set name = 'Rex', hidden = true where org_id = $1 and builtin_key = 'shiba'",
      [o.orgId],
    );
    await dropNew(o.orgId);
    const starters = await pets(o.orgId);
    const cl = await clothing(o.orgId);
    expect(starters).toHaveLength(4);
    await runMigration();
    const got = await pets(o.orgId);
    expect(got).toHaveLength(N);
    expect(got.slice(0, 4)).toEqual(starters);
    expect(got.slice(4).map(shape)).toEqual(SEED_PET_ITEMS.slice(4));
    expect(got.slice(4).every((r) => r.hidden === false)).toBe(true);
    expect(await clothing(o.orgId)).toEqual(cl);
  });

  it("re-running the migration file adds nothing: pet rows of the org deep-equal before and after", async () => {
    const o = await seeded();
    await dropNew(o.orgId);
    await runMigration();
    const before = await pets(o.orgId);
    await runMigration();
    expect(await pets(o.orgId)).toEqual(before);
  });

  it("an org with an Admin-edited snake and no butterfly: the migration adds butterfly and snowman only; snake keeps every edit", async () => {
    const o = await seeded();
    await dropNew(o.orgId);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort, hidden)
       values ($1, 'pet', 'snake', 'Python', false, 50, 9, true)`,
      [o.orgId],
    );
    await runMigration();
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
    for (const o of [a, b]) await dropNew(o.orgId);
    await pool.query(
      `insert into wardrobe_items (org_id, slot, builtin_key, name, recolourable, price, sort)
       values ($1, 'pet', 'snake', 'Python', false, 50, 9)`,
      [a.orgId],
    );
    await runMigration();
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
