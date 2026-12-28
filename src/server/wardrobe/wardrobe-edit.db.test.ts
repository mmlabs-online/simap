import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import {
  WARDROBE_SLOTS,
  type WardrobeItemPatchValue,
  type WardrobeSlot,
} from "@/lib/wardrobe/types";
import { characterOptionConflict } from "@/server/character-options/pg-error";
import { listCharacterOptions } from "@/server/character-options/character-options";
import { reorderWardrobeItems, updateWardrobeItem } from "./edit";
import { listWardrobeItems } from "./wardrobe";

let pool: pg.Pool;
type Org = ReturnType<typeof newOrg>;

const SUB = randomUUID();
const run = (sql: string, values: unknown[] = []) => pool.query(sql, values);

const seeded = async (): Promise<Org> => {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
};
function ok<T>(r: { ok: true; value: T } | { ok: false }): T {
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r)}`);
  return r.value;
}
const refused = (r: { ok: boolean }, status: number, code: string) =>
  expect(r).toMatchObject({ ok: false, status, code });
const audits = (org: string, action?: string) =>
  run(
    `select action, entity, entity_id, meta from audit_log
     where org_id = $1 and ($2::text is null or action = $2) order by created_at`,
    [org, action ?? null],
  ).then((r) => r.rows);
const upd = (o: Org, id: string, p: WardrobeItemPatchValue) =>
  updateWardrobeItem(pool, o.scope, SUB, id, p);
const bySlot = async (o: Org, slot: WardrobeSlot) =>
  (await listWardrobeItems(pool, o.scope)).items[slot];
const ids = async (o: Org, slot: WardrobeSlot) => (await bySlot(o, slot)).map((i) => i.id);
const rowState = async (org: string) =>
  (
    await run(
      "select id, name, hidden, price, sort, updated_at from wardrobe_items where org_id = $1 order by id",
      [org],
    )
  ).rows;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("wardrobe items edit (db)", () => {
  it("list: four slot keys, top empty, outfit 6 / headwear 4 / face 2 in sort order; hidden flagged", async () => {
    const o = await seeded();
    const first = (await ids(o, "face"))[0]!;
    await run("update wardrobe_items set hidden = true where id = $1 and org_id = $2", [
      first,
      o.orgId,
    ]);
    const l = await listWardrobeItems(pool, o.scope);
    expect(Object.keys(l.items).sort()).toEqual([...WARDROBE_SLOTS].sort());
    expect(l.items.top).toEqual([]);
    expect(l.items.outfit.map((i) => i.builtinKey)).toEqual([
      "uniform-red",
      "uniform-orange",
      "casual",
      "ao-dai-red",
      "ao-dai-men",
      "ao-dai-colour",
    ]);
    expect(l.items.headwear.map((i) => i.builtinKey)).toEqual([
      "peaked-cap",
      "baseball-cap",
      "khan-dong",
      "khan-man",
    ]);
    expect(l.items.face.map((i) => i.builtinKey)).toEqual(["glasses", "sunglasses"]);
    expect(l.items.face[0]).toEqual({
      id: first,
      slot: "face",
      builtinKey: "glasses",
      name: "Glasses",
      hairMode: null,
      recolourable: false,
      hidden: true,
      imageVersion: null,
      price: null,
    });
    expect(l.items.headwear[0]!.hairMode).toBe("trim");
    expect(l.items.outfit[2]!.recolourable).toBe(true);
  });

  it("rename: new name and one audit row with from/to; blank raw value hits the DB check -> 422", async () => {
    const o = await seeded();
    const id = (await ids(o, "face"))[0]!;
    expect(ok(await upd(o, id, { name: "Specs" })).name).toBe("Specs");
    const au = await audits(o.orgId, "wardrobe_item.update");
    expect(au).toHaveLength(1);
    expect(au[0]).toMatchObject({ entity: "wardrobe_item", entity_id: id });
    expect(au[0].meta).toEqual({
      slot: "face",
      builtinKey: "glasses",
      fields: ["name"],
      name: { from: "Glasses", to: "Specs" },
    });
    refused(await upd(o, id, { name: "   " }), 422, "invalid_option");
    expect((await bySlot(o, "face"))[0]!.name).toBe("Specs");
    expect(
      characterOptionConflict({ code: "23514", constraint: "wardrobe_items_name_check" }),
    ).toEqual({ status: 422, code: "invalid_option" });
  });

  it("hide and show: audited once each, repeat is a no-op, hidden row still listed, hiding a whole slot is allowed", async () => {
    const o = await seeded();
    const id = (await ids(o, "face"))[0]!;
    expect(ok(await upd(o, id, { hidden: true })).hidden).toBe(true);
    ok(await upd(o, id, { hidden: true }));
    expect(await audits(o.orgId, "wardrobe_item.update")).toHaveLength(1);
    expect((await bySlot(o, "face")).map((i) => i.id)).toContain(id);
    expect(ok(await upd(o, id, { hidden: false })).hidden).toBe(false);
    const au = await audits(o.orgId, "wardrobe_item.update");
    expect(au).toHaveLength(2);
    expect(au[1].meta).toMatchObject({ fields: ["hidden"], hidden: false });
    for (const i of await ids(o, "face")) ok(await upd(o, i, { hidden: true }));
    expect((await bySlot(o, "face")).every((i) => i.hidden)).toBe(true);
  });

  it("reorder per slot: new order, one audit row; no-op repeat writes none; bad sets -> 422", async () => {
    const o = await seeded();
    const rev = (await ids(o, "outfit")).reverse();
    expect(
      ok(await reorderWardrobeItems(pool, o.scope, SUB, "outfit", rev)).map((i) => i.id),
    ).toEqual(rev);
    const au = await audits(o.orgId, "wardrobe_item.reorder");
    expect(au).toHaveLength(1);
    expect(au[0].meta).toEqual({ slot: "outfit", count: 6, order: rev });
    ok(await reorderWardrobeItems(pool, o.scope, SUB, "outfit", rev));
    expect(await audits(o.orgId, "wardrobe_item.reorder")).toHaveLength(1);
    const face = await ids(o, "face");
    for (const bad of [
      rev.slice(1),
      [...rev, randomUUID()],
      [...rev.slice(1), face[0]!],
      [...rev, face[0]!],
    ]) {
      refused(await reorderWardrobeItems(pool, o.scope, SUB, "outfit", bad), 422, "invalid_order");
    }
    expect(await ids(o, "outfit")).toEqual(rev);
    expect(await ids(o, "face")).toEqual(face);
  });

  it("org isolation: another org's ids are 404 or invalid_order; its rows are unchanged; no audit", async () => {
    const a = await seeded();
    const b = await seeded();
    const bFace = await ids(b, "face");
    const snapshot = await rowState(b.orgId);
    refused(await upd(a, bFace[0]!, { hidden: true }), 404, "not_found");
    refused(await upd(a, bFace[0]!, { name: "Hacked" }), 404, "not_found");
    refused(await reorderWardrobeItems(pool, a.scope, SUB, "face", bFace), 422, "invalid_order");
    const aFace = await ids(a, "face");
    refused(
      await reorderWardrobeItems(pool, a.scope, SUB, "face", [bFace[0]!, aFace[1]!]),
      422,
      "invalid_order",
    );
    expect(await rowState(b.orgId)).toEqual(snapshot);
    expect(await audits(a.orgId)).toHaveLength(0);
    expect(await audits(b.orgId)).toHaveLength(0);
    expect(JSON.stringify(await listWardrobeItems(pool, a.scope))).not.toContain(bFace[0]!);
  });

  it("an unknown uuid and a colour id -> 404", async () => {
    const o = await seeded();
    refused(await upd(o, randomUUID(), { hidden: true }), 404, "not_found");
    const colour = Object.values((await listCharacterOptions(pool, o.scope)).colours).flat()[0]!;
    refused(await upd(o, colour.id, { hidden: true }), 404, "not_found");
  });

  it("set price: DTO and list carry it; one audit row, fields [price], meta.price {from: null, to: 250}", async () => {
    const o = await seeded();
    const id = (await ids(o, "face"))[0]!;
    expect(ok(await upd(o, id, { price: 250 })).price).toBe(250);
    expect((await bySlot(o, "face"))[0]!.price).toBe(250);
    const au = await audits(o.orgId, "wardrobe_item.update");
    expect(au).toHaveLength(1);
    expect(au[0].meta).toEqual({
      slot: "face",
      builtinKey: "glasses",
      fields: ["price"],
      price: { from: null, to: 250 },
    });
  });

  it("change then clear: audit meta.price {250 -> 10} then {10 -> null}; DB price null", async () => {
    const o = await seeded();
    const id = (await ids(o, "face"))[0]!;
    ok(await upd(o, id, { price: 250 }));
    ok(await upd(o, id, { price: 10 }));
    expect(ok(await upd(o, id, { price: null })).price).toBeNull();
    const au = await audits(o.orgId, "wardrobe_item.update");
    expect(au.map((a) => a.meta.price)).toEqual([
      { from: null, to: 250 },
      { from: 250, to: 10 },
      { from: 10, to: null },
    ]);
    const { rows } = await run("select price from wardrobe_items where id = $1", [id]);
    expect(rows[0].price).toBeNull();
  });

  it("same price again: unchanged row, no new audit row, updated_at unchanged", async () => {
    const o = await seeded();
    const id = (await ids(o, "face"))[0]!;
    ok(await upd(o, id, { price: 30 }));
    const before = await rowState(o.orgId);
    ok(await upd(o, id, { price: 30 }));
    ok(await upd(o, (await ids(o, "face"))[1]!, { price: null }));
    expect(await rowState(o.orgId)).toEqual(before);
    expect(await audits(o.orgId, "wardrobe_item.update")).toHaveLength(1);
  });

  it("name + price in one PATCH: fields [name, price], both in meta", async () => {
    const o = await seeded();
    const id = (await ids(o, "face"))[0]!;
    ok(await upd(o, id, { name: "Specs", price: 5 }));
    const au = await audits(o.orgId, "wardrobe_item.update");
    expect(au[0].meta).toMatchObject({
      fields: ["name", "price"],
      name: { from: "Glasses", to: "Specs" },
      price: { from: null, to: 5 },
    });
  });

  it("rename leaves price as it is; price on a hidden item allowed", async () => {
    const o = await seeded();
    const id = (await ids(o, "face"))[0]!;
    ok(await upd(o, id, { hidden: true }));
    expect(ok(await upd(o, id, { price: 40 })).price).toBe(40);
    const r = ok(await upd(o, id, { name: "Specs" }));
    expect(r).toMatchObject({ name: "Specs", price: 40, hidden: true });
  });

  it("price on another org's item -> 404 not_found; row and audit unchanged", async () => {
    const a = await seeded();
    const b = await seeded();
    const bId = (await ids(b, "face"))[0]!;
    const snapshot = await rowState(b.orgId);
    refused(await upd(a, bId, { price: 9 }), 404, "not_found");
    expect(await rowState(b.orgId)).toEqual(snapshot);
    expect(await audits(a.orgId)).toHaveLength(0);
    expect(await audits(b.orgId)).toHaveLength(0);
  });

  it("a price change leaves an existing unlock row untouched", async () => {
    const o = await seeded();
    const member = await addMember(pool, o.orgId);
    const id = (await ids(o, "face"))[0]!;
    ok(await upd(o, id, { price: 250 }));
    const { rows: l } = await run(
      `insert into points_ledger (org_id, member_id, amount, source, ref, actor, earn_month)
       values ($1, $2, -250, 'purchase', 'req-1', 'system', '2000-01-01') returning id`,
      [o.orgId, member],
    );
    await run(
      "insert into wardrobe_unlocks (org_id, member_id, item_id, ledger_id) values ($1, $2, $3, $4)",
      [o.orgId, member, id, l[0].id],
    );
    const read = () =>
      run("select * from wardrobe_unlocks where org_id = $1", [o.orgId]).then((r) => r.rows);
    const before = await read();
    expect(before).toHaveLength(1);
    ok(await upd(o, id, { price: 5 }));
    ok(await upd(o, id, { price: null }));
    expect(await read()).toEqual(before);
  });
});
