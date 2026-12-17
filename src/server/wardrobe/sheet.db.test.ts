import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WARDROBE_LIMITS, type UploadSlot } from "@/lib/wardrobe/types";
import type { OrgDrive } from "@/server/drive/drive";
import { filledSheet } from "@/test/wardrobe-sheet-fixtures";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { unlockItem } from "@/server/points/unlock";
import { updateWardrobeItem } from "./edit";
import { createWardrobeItem, getWardrobeSheet, replaceWardrobeSheet } from "./sheet";
import { listWardrobeItems } from "./wardrobe";

vi.mock("server-only", () => ({}));

let pool: pg.Pool;
const SUB = randomUUID();
const png = new Uint8Array(filledSheet("top"));
const V = { slot: "top", name: "Polo", recolourable: true, hairMode: null } as const;

function fakeDrive() {
  const calls: string[] = [];
  const names: string[] = [];
  const orgs: string[] = [];
  let n = 0;
  const drive: OrgDrive = {
    async uploadOrgFile(org, f) {
      n++;
      orgs.push(org);
      names.push(f.name);
      calls.push(`upload:file_${n}_abcdefghij`);
      return { id: `file_${n}_abcdefghij`, size: f.bytes.length, mimeType: f.mimeType };
    },
    async getFile(id) {
      calls.push(`get:${id}`);
      return { bytes: png, contentType: "image/png" };
    },
    openFile: () => Promise.reject(new Error("not used")),
    async deleteFile(id) {
      calls.push(`delete:${id}`);
    },
  };
  return { calls, names, orgs, getDrive: () => drive };
}

const seeded = async () => {
  const org = newOrg();
  await addMember(pool, org.orgId);
  return org;
};
const fill = (orgId: string, slot: UploadSlot, count: number) =>
  pool.query(
    `insert into wardrobe_items (org_id, slot, image_drive_file_id, image_version, name, hair_mode, hidden, sort)
     select $1, $2, 'filler_' || g || '_abcdef', 1, 'Filler ' || g,
       case when $2 = 'headwear' then 'full' end, true, 1000 + g
     from generate_series(1, $3::int) g`,
    [orgId, slot, count],
  );
const count = async (orgId: string, slot: string) =>
  (
    await pool.query(
      "select count(*)::int as n from wardrobe_items where org_id = $1 and slot = $2",
      [orgId, slot],
    )
  ).rows[0].n as number;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("wardrobe sheet (db)", () => {
  it("create inserts version 1, no builtin key, sort max+1, visible, with the token org", async () => {
    const org = await seeded();
    const d = fakeDrive();
    const a = await createWardrobeItem(pool, d.getDrive, org.scope, SUB, V, png);
    const b = await createWardrobeItem(
      pool,
      d.getDrive,
      org.scope,
      SUB,
      { ...V, name: "Two" },
      png,
    );
    expect(a).toMatchObject({
      ok: true,
      value: { slot: "top", name: "Polo", builtinKey: null, recolourable: true, hidden: false },
    });
    if (!a.ok || !b.ok) throw new Error("create failed");
    const rows = (
      await pool.query(
        `select id, org_id, builtin_key, image_drive_file_id as f, image_version as v, sort, hidden
         from wardrobe_items where id = any($1)  order by sort`,
        [[a.value.id, b.value.id]],
      )
    ).rows;
    expect(rows.map((r) => [r.org_id, r.builtin_key, r.f, r.v, r.hidden])).toEqual([
      [org.orgId, null, "file_1_abcdefghij", 1, false],
      [org.orgId, null, "file_2_abcdefghij", 1, false],
    ]);
    expect(rows[1].sort).toBe(rows[0].sort + 1);
    expect(d.orgs).toEqual([org.orgId, org.orgId]);
    expect(d.names[0]).toMatch(new RegExp(`^wardrobe-${a.value.id}-[0-9a-f-]{36}\\.png$`));
    expect(d.calls.some((c) => c.startsWith("delete:"))).toBe(false);
  });

  it("create writes one wardrobe_item.create audit row with the licence confirmation", async () => {
    const org = await seeded();
    const d = fakeDrive();
    const r = await createWardrobeItem(pool, d.getDrive, org.scope, SUB, V, png);
    if (!r.ok) throw new Error("create failed");
    const rows = (
      await pool.query(
        `select actor_sub, entity, entity_id, meta, created_at from audit_log
         where org_id = $1 and action = 'wardrobe_item.create'`,
        [org.orgId],
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actor_sub: SUB,
      entity: "wardrobe_item",
      entity_id: r.value.id,
    });
    expect(rows[0].created_at).toBeInstanceOf(Date);
    expect(rows[0].meta).toEqual({
      slot: "top",
      recolourable: true,
      hairMode: null,
      version: 1,
      bytes: png.byteLength,
      licenceConfirmed: true,
    });
  });

  it("the cap counts hidden items; concurrent creates one below the cap let exactly one win", async () => {
    const org = await seeded();
    const have = await count(org.orgId, "top");
    await fill(org.orgId, "top", WARDROBE_LIMITS.perSlot - have);
    const d = fakeDrive();
    const r = await createWardrobeItem(pool, d.getDrive, org.scope, SUB, V, png);
    expect(r).toMatchObject({ ok: false, status: 409, code: "option_limit" });
    expect(d.calls).toEqual([]);
    await pool.query(
      "delete from wardrobe_items where id = (select id from wardrobe_items where org_id = $1 and slot = 'top' limit 1)",
      [org.orgId],
    );
    const [x, y] = await Promise.all([
      createWardrobeItem(pool, d.getDrive, org.scope, SUB, V, png),
      createWardrobeItem(pool, d.getDrive, org.scope, SUB, { ...V, name: "Other" }, png),
    ]);
    expect([x.ok, y.ok].sort()).toEqual([false, true]);
    expect(await count(org.orgId, "top")).toBe(WARDROBE_LIMITS.perSlot);
    // The loser either is refused by the pre-check (no upload) or by the locked re-count (upload deleted).
    const kept =
      d.calls.filter((c) => c.startsWith("upload:")).length -
      d.calls.filter((c) => c.startsWith("delete:")).length;
    expect(kept).toBe(1);
  });

  it("headwear stores hair_mode; the item is not listed in another org", async () => {
    const org = await seeded();
    const other = await seeded();
    const d = fakeDrive();
    const r = await createWardrobeItem(
      pool,
      d.getDrive,
      org.scope,
      SUB,
      { slot: "headwear", name: "Mũ", recolourable: false, hairMode: "trim" },
      png,
    );
    if (!r.ok) throw new Error("create failed");
    expect(r.value).toMatchObject({ slot: "headwear", hairMode: "trim", name: "Mũ" });
    const mine = (await listWardrobeItems(pool, org.scope)).items.headwear;
    const theirs = (await listWardrobeItems(pool, other.scope)).items.headwear;
    expect(mine.some((i) => i.id === r.value.id)).toBe(true);
    expect(theirs.some((i) => i.id === r.value.id)).toBe(false);
  });

  it("get: another org's item and a builtin item are 404 with no Drive call; hidden uploaded is served", async () => {
    const org = await seeded();
    const other = await seeded();
    const d = fakeDrive();
    const getDrive = vi.fn(d.getDrive);
    const r = await createWardrobeItem(pool, d.getDrive, org.scope, SUB, V, png);
    if (!r.ok) throw new Error("create failed");
    const id = r.value.id;
    const nf = { ok: false, status: 404, code: "not_found" };
    expect(await getWardrobeSheet(pool, getDrive, other.scope, id, null)).toEqual(nf);
    const builtin = (
      await pool.query(
        "select id from wardrobe_items where org_id = $1 and builtin_key is not null limit 1",
        [org.orgId],
      )
    ).rows[0].id;
    expect(await getWardrobeSheet(pool, getDrive, org.scope, builtin, null)).toEqual(nf);
    expect(getDrive).not.toHaveBeenCalled();

    await pool.query("update wardrobe_items set hidden = true where id = $1", [id]);
    const etag = `"${id}-1"`;
    expect(await getWardrobeSheet(pool, getDrive, org.scope, id, etag)).toEqual({
      ok: true,
      value: { kind: "not_modified", etag },
    });
    expect(await getWardrobeSheet(pool, getDrive, org.scope, id, null)).toMatchObject({
      ok: true,
      value: { kind: "bytes", etag },
    });
    expect(d.calls.filter((c) => c.startsWith("get:"))).toEqual(["get:file_1_abcdefghij"]);
  });
});

describe("replace wardrobe sheet (db)", () => {
  const PLAIN = { ...V, recolourable: false };
  const made = async () => {
    const org = await seeded();
    const d = fakeDrive();
    const r = await createWardrobeItem(pool, d.getDrive, org.scope, SUB, PLAIN, png);
    if (!r.ok) throw new Error("create failed");
    return { org, d, id: r.value.id };
  };
  const row = async (id: string) =>
    (
      await pool.query(
        "select image_drive_file_id as f, image_version as v, name, slot, hidden, sort, recolourable, hair_mode from wardrobe_items where id = $1",
        [id],
      )
    ).rows[0];

  it("bumps image_version, swaps the file id and deletes the old file after commit", async () => {
    const { org, d, id } = await made();
    const r = await replaceWardrobeSheet(pool, d.getDrive, org.scope, SUB, id, png);
    expect(r).toMatchObject({ ok: true, value: { id, slot: "top", name: "Polo" } });
    expect(await row(id)).toMatchObject({ f: "file_2_abcdefghij", v: 2 });
    expect(d.calls.slice(1)).toEqual(["upload:file_2_abcdefghij", "delete:file_1_abcdefghij"]);
    await replaceWardrobeSheet(pool, d.getDrive, org.scope, SUB, id, png);
    expect(await row(id)).toMatchObject({ f: "file_3_abcdefghij", v: 3 });
  });

  it("keeps name, slot, hidden, sort, recolourable and hair_mode", async () => {
    const { org, d, id } = await made();
    await pool.query("update wardrobe_items set hidden = true where id = $1", [id]);
    const before = await row(id);
    await replaceWardrobeSheet(pool, d.getDrive, org.scope, SUB, id, png);
    const { f, v, ...rest } = await row(id);
    const { f: f0, v: v0, ...rest0 } = before;
    expect(rest).toEqual(rest0);
    expect([f === f0, v - v0]).toEqual([false, 1]);
  });

  it("another org's item is 404 with no Drive call and the row is untouched", async () => {
    const { id } = await made();
    const other = await seeded();
    const d = fakeDrive();
    const r = await replaceWardrobeSheet(pool, d.getDrive, other.scope, SUB, id, png);
    expect(r).toEqual({ ok: false, status: 404, code: "not_found" });
    expect(d.calls).toEqual([]);
    expect(await row(id)).toMatchObject({ f: "file_1_abcdefghij", v: 1 });
  });

  it("a builtin item is 422 not_allowed with no Drive call and the row unchanged", async () => {
    const org = await seeded();
    const d = fakeDrive();
    const builtin = (
      await pool.query(
        "select id from wardrobe_items where org_id = $1 and builtin_key is not null limit 1",
        [org.orgId],
      )
    ).rows[0].id;
    const before = await row(builtin);
    const r = await replaceWardrobeSheet(pool, d.getDrive, org.scope, SUB, builtin, png);
    expect(r).toMatchObject({ ok: false, status: 422, code: "not_allowed" });
    expect(d.calls).toEqual([]);
    expect(await row(builtin)).toEqual(before);
  });

  it("loses the compare-and-set when the file id changed after the read: 409, new file deleted", async () => {
    const { org, d, id } = await made();
    const racing: OrgDrive = {
      uploadOrgFile: async (o, f) => {
        await pool.query(
          "update wardrobe_items set image_drive_file_id = 'raced_file_abcdef' where id = $1",
          [id],
        );
        return d.getDrive().uploadOrgFile(o, f);
      },
      getFile: (x) => d.getDrive().getFile(x),
      openFile: () => Promise.reject(new Error("not used")),
      deleteFile: (x) => d.getDrive().deleteFile(x),
    };
    const r = await replaceWardrobeSheet(pool, () => racing, org.scope, SUB, id, png);
    expect(r).toEqual({ ok: false, status: 409, code: "image_changed" });
    expect(await row(id)).toMatchObject({ f: "raced_file_abcdef", v: 1 });
    expect(d.calls).toEqual([
      "upload:file_1_abcdefghij",
      "upload:file_2_abcdefghij",
      "delete:file_2_abcdefghij",
    ]);
  });

  it("writes one wardrobe_item.sheet_replace audit row with licenceConfirmed true", async () => {
    const { org, d, id } = await made();
    await replaceWardrobeSheet(pool, d.getDrive, org.scope, SUB, id, png);
    const rows = (
      await pool.query(
        `select actor_sub, entity, entity_id, meta, created_at from audit_log
         where org_id = $1 and action = 'wardrobe_item.sheet_replace'`,
        [org.orgId],
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_sub: SUB, entity: "wardrobe_item", entity_id: id });
    expect(rows[0].created_at).toBeInstanceOf(Date);
    expect(rows[0].meta).toEqual({
      slot: "top",
      recolourable: false,
      version: 2,
      bytes: png.byteLength,
      licenceConfirmed: true,
    });
  });
});

describe("uploaded pets (db)", () => {
  const petPng = new Uint8Array(filledSheet("pet"));
  const PV = { slot: "pet", name: "Mèo cam", recolourable: false, hairMode: null } as const;
  const create = async (
    org: Awaited<ReturnType<typeof seeded>>,
    d = fakeDrive(),
    name = PV.name,
  ) => {
    const r = await createWardrobeItem(pool, d.getDrive, org.scope, SUB, { ...PV, name }, petPng);
    if (!r.ok) throw new Error(`create failed: ${r.code}`);
    return { r: r.value, d };
  };
  const row = async (id: string) =>
    (
      await pool.query(
        "select slot, builtin_key, hair_mode, recolourable, image_version as v, image_drive_file_id as f, sort from wardrobe_items where id = $1",
        [id],
      )
    ).rows[0];

  it("create pet: version 1, builtin_key null, hair_mode null, not recolourable, sort after the starter pets", async () => {
    const org = await seeded();
    const { r } = await create(org);
    expect(r).toMatchObject({ slot: "pet", name: "Mèo cam", builtinKey: null, imageVersion: 1 });
    expect(await row(r.id)).toMatchObject({
      slot: "pet",
      builtin_key: null,
      hair_mode: null,
      recolourable: false,
      v: 1,
    });
    const max = (
      await pool.query(
        "select max(sort)::int as m from wardrobe_items where org_id = $1 and slot = 'pet' and id <> $2",
        [org.orgId, r.id],
      )
    ).rows[0].m;
    expect((await row(r.id)).sort).toBeGreaterThan(max);
  });

  it("create pet writes one wardrobe_item.create audit row with slot pet and licenceConfirmed", async () => {
    const org = await seeded();
    const { r } = await create(org);
    const rows = (
      await pool.query(
        "select entity_id, meta from audit_log where org_id = $1 and action = 'wardrobe_item.create'",
        [org.orgId],
      )
    ).rows;
    expect(rows).toHaveLength(1);
    expect(rows[0].entity_id).toBe(r.id);
    expect(rows[0].meta).toMatchObject({ slot: "pet", licenceConfirmed: true, version: 1 });
  });

  it("the pet cap counts the starter pets", async () => {
    const org = await seeded();
    const starters = await count(org.orgId, "pet");
    expect(starters).toBeGreaterThan(0);
    await fill(org.orgId, "pet", WARDROBE_LIMITS.perSlot - starters);
    const d = fakeDrive();
    const r = await createWardrobeItem(pool, d.getDrive, org.scope, SUB, PV, petPng);
    expect(r).toMatchObject({ ok: false, status: 409, code: "option_limit" });
    expect(d.calls).toEqual([]);
  });

  it("replace pet bumps the version, deletes the old file and audits wardrobe_item.sheet_replace with slot pet", async () => {
    const org = await seeded();
    const { r, d } = await create(org);
    const res = await replaceWardrobeSheet(pool, d.getDrive, org.scope, SUB, r.id, petPng);
    expect(res).toMatchObject({ ok: true, value: { id: r.id, slot: "pet", imageVersion: 2 } });
    expect(await row(r.id)).toMatchObject({ v: 2, f: "file_2_abcdefghij" });
    expect(d.calls.slice(1)).toEqual(["upload:file_2_abcdefghij", "delete:file_1_abcdefghij"]);
    const au = (
      await pool.query(
        "select meta from audit_log where org_id = $1 and action = 'wardrobe_item.sheet_replace'",
        [org.orgId],
      )
    ).rows;
    expect(au).toHaveLength(1);
    expect(au[0].meta).toMatchObject({ slot: "pet", version: 2, licenceConfirmed: true });
  });

  it("replace of another org's uploaded pet is 404 with no Drive call; replace of a builtin pet stays 422 not_allowed", async () => {
    const { r } = await create(await seeded());
    const other = await seeded();
    const d = fakeDrive();
    expect(await replaceWardrobeSheet(pool, d.getDrive, other.scope, SUB, r.id, petPng)).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    const builtin = (
      await pool.query(
        "select id from wardrobe_items where org_id = $1 and slot = 'pet' and builtin_key is not null limit 1",
        [other.orgId],
      )
    ).rows[0].id;
    expect(
      await replaceWardrobeSheet(pool, d.getDrive, other.scope, SUB, builtin, petPng),
    ).toMatchObject({ ok: false, status: 422, code: "not_allowed" });
    expect(d.calls).toEqual([]);
  });

  it("an uploaded pet is priced, hidden and shown through updateWardrobeItem, listed in slot pet, and a member unlocks it (points on)", async () => {
    const org = await seeded();
    const { r } = await create(org);
    const upd = (p: Parameters<typeof updateWardrobeItem>[4]) =>
      updateWardrobeItem(pool, org.scope, SUB, r.id, p);
    expect(await upd({ price: 300 })).toMatchObject({ ok: true, value: { price: 300 } });
    expect(await upd({ hidden: true })).toMatchObject({ ok: true, value: { hidden: true } });
    expect(await upd({ hidden: false })).toMatchObject({ ok: true, value: { hidden: false } });
    const list = await listWardrobeItems(pool, org.scope);
    expect(list.items.pet.find((i) => i.id === r.id)).toMatchObject({ slot: "pet", price: 300 });

    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [
      org.orgId,
    ]);
    const mid = (await pool.query("select id, sub from members where org_id = $1", [org.orgId]))
      .rows[0];
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       values ($1, $2, 400, 'grant', $3, 'seed', 'system')`,
      [org.orgId, mid.id, randomUUID()],
    );
    const u = await unlockItem(pool, org.scope, { sub: mid.sub, access: "member" }, r.id, {
      requestId: randomUUID(),
      expectedPrice: 300,
    });
    expect(u).toMatchObject({ ok: true, status: 201 });
  });
});
