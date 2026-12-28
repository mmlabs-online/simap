import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLOUR_KINDS, type ColourKind } from "@/lib/character-options/types";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { listCharacterOptions } from "./character-options";
import {
  createColour,
  reorderColours,
  reorderHairStyles,
  updateColour,
  updateHairStyle,
} from "./edit";

let pool: pg.Pool;
type Org = ReturnType<typeof newOrg>;

const SUB = randomUUID();
const run = (sql: string, values: unknown[] = []) => pool.query(sql, values);

async function seeded(): Promise<Org> {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
}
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
const create = (o: Org, kind: ColourKind, name: string, hex = "#123456") =>
  createColour(pool, o.scope, SUB, { kind, name, hex });
const upd = (o: Org, id: string, p: { name?: string; hidden?: boolean }) =>
  updateColour(pool, o.scope, SUB, id, p);
const updStyle = (o: Org, id: string, p: { name?: string; hidden?: boolean }) =>
  updateHairStyle(pool, o.scope, SUB, id, p);
const ids = async (o: Org, kind: ColourKind) =>
  (await listCharacterOptions(pool, o.scope)).colours[kind].map((c) => c.id);
const styleIds = async (o: Org) =>
  (await listCharacterOptions(pool, o.scope)).hairStyles.map((s) => s.id);
const rowState = async (org: string) =>
  (
    await run(
      `select 'c' as t, id, name, hidden, sort, updated_at from character_colours where org_id = $1
       union all select 's', id, name, hidden, sort, updated_at from character_hair_styles where org_id = $1
       order by 1, 2`,
      [org],
    )
  ).rows;
/** Hides every visible row of a kind except `keep` ids. */
const hideAllBut = (org: string, kind: ColourKind, keep: string[]) =>
  run(
    "update character_colours set hidden = true where org_id = $1 and kind = $2 and id <> all($3::uuid[])",
    [org, kind, keep],
  );

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("character options edit (db)", () => {
  it("list: a seeded org returns 4/6/7/6 colours and 7 styles with tones; hidden rows flagged", async () => {
    const o = await seeded();
    const first = (await ids(o, "skin"))[0]!;
    await run("update character_colours set hidden = true where id = $1 and org_id = $2", [
      first,
      o.orgId,
    ]);
    const l = await listCharacterOptions(pool, o.scope);
    expect(COLOUR_KINDS.map((k) => l.colours[k].length)).toEqual([4, 6, 7, 6]);
    expect(l.hairStyles).toHaveLength(7);
    expect(l.colours.skin[0]).toMatchObject({ id: first, hidden: true });
    expect(l.colours.skin[0]!.tones.mid).toMatch(/^#[0-9a-f]{6}$/);
    expect(l.hairStyles.map((s) => s.styleKey)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("create: lowercase hex, builtinKey null, visible, last; one audit row", async () => {
    const o = await seeded();
    const c = ok(await create(o, "hair", "Teal", "#00AA99".toLowerCase()));
    expect(c).toMatchObject({ kind: "hair", builtinKey: null, hex: "#00aa99", hidden: false });
    const order = await ids(o, "hair");
    expect(order[order.length - 1]).toBe(c.id);
    const a = await audits(o.orgId, "character_colour.create");
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      entity: "character_colour",
      entity_id: c.id,
      meta: { kind: "hair", name: "Teal", hex: "#00aa99" },
    });
  });

  it("create: duplicate name in a kind -> 409; allowed in another kind and another org", async () => {
    const o = await seeded();
    ok(await create(o, "skin", "Red"));
    refused(await create(o, "skin", "RED"), 409, "option_name_taken");
    expect((await ids(o, "skin")).length).toBe(5);
    expect(await audits(o.orgId, "character_colour.create")).toHaveLength(1);
    ok(await create(o, "hair", "Red"));
    const p = await seeded();
    ok(await create(p, "skin", "Red"));
  });

  it("create: the 101st colour of a kind -> 409 option_limit; other kinds unaffected", async () => {
    const o = await seeded();
    const have = (await ids(o, "pants")).length;
    await run(
      `insert into character_colours (org_id, kind, name, hex, sort)
       select $1, 'pants', 'P ' || g, '#010101', 100 + g from generate_series(1, $2::int) g`,
      [o.orgId, 100 - have],
    );
    refused(await create(o, "pants", "One more"), 409, "option_limit");
    ok(await create(o, "shirt", "Fine"));
  });

  it("rename: case change allowed; another colour's name -> 409; hair styles may share a name", async () => {
    const o = await seeded();
    const [a, b] = await ids(o, "skin");
    const before = (await listCharacterOptions(pool, o.scope)).colours.skin[0]!.name;
    ok(await upd(o, a!, { name: before.toUpperCase() }));
    const au = await audits(o.orgId, "character_colour.update");
    expect(au).toHaveLength(1);
    expect(au[0].meta).toMatchObject({
      fields: ["name"],
      name: { from: before, to: before.toUpperCase() },
    });
    const bName = (await listCharacterOptions(pool, o.scope)).colours.skin[1]!.name;
    refused(await upd(o, a!, { name: ` ${bName.toLowerCase()} ` }), 409, "option_name_taken");
    expect(await audits(o.orgId, "character_colour.update")).toHaveLength(1);
    expect(b).toBeDefined();
    const [s1, s2] = await styleIds(o);
    ok(await updStyle(o, s1!, { name: "Same" }));
    ok(await updStyle(o, s2!, { name: "Same" }));
  });

  it("hide and show: audited once, repeat is a no-op, hidden row still listed", async () => {
    const o = await seeded();
    const [a] = await ids(o, "shirt");
    expect(ok(await upd(o, a!, { hidden: true })).hidden).toBe(true);
    ok(await upd(o, a!, { hidden: true }));
    const au = await audits(o.orgId, "character_colour.update");
    expect(au).toHaveLength(1);
    expect(au[0].meta).toMatchObject({ fields: ["hidden"], hidden: true });
    expect(await ids(o, "shirt")).toContain(a);
    expect(ok(await upd(o, a!, { hidden: false })).hidden).toBe(false);
    expect(await audits(o.orgId, "character_colour.update")).toHaveLength(2);
  });

  it("last_option: hiding the only visible row of each kind and of styles -> 409, no audit", async () => {
    const o = await seeded();
    for (const k of COLOUR_KINDS) {
      const [keep, other] = await ids(o, k);
      await hideAllBut(o.orgId, k, [keep!]);
      refused(await upd(o, keep!, { hidden: true }), 409, "last_option");
      ok(await upd(o, keep!, { name: `Renamed ${k}` }));
      ok(await upd(o, other!, { hidden: false }));
      ok(await upd(o, keep!, { hidden: true }));
    }
    const [s, ...rest] = await styleIds(o);
    await run("update character_hair_styles set hidden = true where org_id = $1 and id <> $2", [
      o.orgId,
      s,
    ]);
    const before = await audits(o.orgId);
    refused(await updStyle(o, s!, { hidden: true }), 409, "last_option");
    expect(await audits(o.orgId)).toHaveLength(before.length);
    ok(await updStyle(o, rest[0]!, { hidden: false }));
    ok(await updStyle(o, s!, { hidden: true }));
  });

  it("last_option under concurrency: two Admins hiding the last two visible rows", async () => {
    const o = await seeded();
    const [x, y] = await ids(o, "skin");
    await hideAllBut(o.orgId, "skin", [x!, y!]);
    const holder = await pool.connect();
    let results: unknown[];
    try {
      await holder.query("begin");
      await holder.query(
        "select org_id from character_option_catalogs where org_id = $1 for update",
        [o.orgId],
      );
      const both = Promise.all([upd(o, x!, { hidden: true }), upd(o, y!, { hidden: true })]);
      let waiting = 0;
      const deadline = Date.now() + 5000;
      while (waiting < 2 && Date.now() < deadline) {
        const { rows } = await pool.query(
          `select count(distinct pid)::int as n from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`,
        );
        waiting = rows[0].n;
        if (waiting < 2) await new Promise((r) => setTimeout(r, 25));
      }
      expect(waiting).toBeGreaterThanOrEqual(2);
      await holder.query("commit");
      results = await both;
    } finally {
      holder.release();
    }
    const rs = results as { ok: boolean; code?: string; status?: number }[];
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.find((r) => !r.ok)).toMatchObject({ status: 409, code: "last_option" });
    const { rows } = await run(
      "select count(*)::int as n from character_colours where org_id = $1 and kind = 'skin' and not hidden",
      [o.orgId],
    );
    expect(rows[0].n).toBe(1);
    expect(await audits(o.orgId, "character_colour.update")).toHaveLength(1);
  });

  it("reorder colours: reversed full list in the new order; no-op repeat; bad sets -> 422", async () => {
    const o = await seeded();
    const cur = await ids(o, "hair");
    const rev = [...cur].reverse();
    const out = ok(await reorderColours(pool, o.scope, SUB, "hair", rev));
    expect(out.map((c) => c.id)).toEqual(rev);
    const { rows } = await run(
      "select sort from character_colours where org_id = $1 and kind = 'hair' order by sort",
      [o.orgId],
    );
    expect(rows.map((r) => r.sort)).toEqual(rev.map((_, i) => i));
    const au = await audits(o.orgId, "character_colour.reorder");
    expect(au).toHaveLength(1);
    expect(au[0].meta).toEqual({ kind: "hair", count: rev.length, order: rev });
    ok(await reorderColours(pool, o.scope, SUB, "hair", rev));
    expect(await audits(o.orgId, "character_colour.reorder")).toHaveLength(1);
    for (const bad of [rev.slice(1), [...rev, randomUUID()], [rev[0]!, ...rev.slice(0, -1)]]) {
      refused(await reorderColours(pool, o.scope, SUB, "hair", bad), 422, "invalid_order");
    }
    expect(await ids(o, "hair")).toEqual(rev);
    expect(await audits(o.orgId, "character_colour.reorder")).toHaveLength(1);
  });

  it("reorder hair styles: same cases", async () => {
    const o = await seeded();
    const rev = (await styleIds(o)).reverse();
    expect(ok(await reorderHairStyles(pool, o.scope, SUB, rev)).map((s) => s.id)).toEqual(rev);
    const au = await audits(o.orgId, "character_hair_style.reorder");
    expect(au[0].meta).toEqual({ count: rev.length, order: rev });
    ok(await reorderHairStyles(pool, o.scope, SUB, rev));
    expect(await audits(o.orgId, "character_hair_style.reorder")).toHaveLength(1);
    for (const bad of [rev.slice(1), [...rev, randomUUID()], [rev[0]!, ...rev.slice(0, -1)]]) {
      refused(await reorderHairStyles(pool, o.scope, SUB, bad), 422, "invalid_order");
    }
    expect(await styleIds(o)).toEqual(rev);
  });

  it("org isolation: another org's ids are 404 or invalid_order; its rows are unchanged", async () => {
    const a = await seeded();
    const b = await seeded();
    const bColour = (await ids(b, "skin"))[0]!;
    const bStyle = (await styleIds(b))[0]!;
    const snapshot = await rowState(b.orgId);
    refused(await upd(a, bColour, { hidden: true }), 404, "not_found");
    refused(await upd(a, bColour, { name: "Hacked" }), 404, "not_found");
    refused(await updStyle(a, bStyle, { name: "Hacked" }), 404, "not_found");
    refused(await reorderColours(pool, a.scope, SUB, "skin", [bColour]), 422, "invalid_order");
    const aSkin = await ids(a, "skin");
    refused(
      await reorderColours(pool, a.scope, SUB, "skin", [bColour, ...aSkin.slice(1)]),
      422,
      "invalid_order",
    );
    const aStyles = await styleIds(a);
    refused(
      await reorderHairStyles(pool, a.scope, SUB, [bStyle, ...aStyles.slice(1)]),
      422,
      "invalid_order",
    );
    expect(await rowState(b.orgId)).toEqual(snapshot);
    expect(await audits(a.orgId)).toHaveLength(0);
    expect(await audits(b.orgId)).toHaveLength(0);
    const l = JSON.stringify(await listCharacterOptions(pool, a.scope));
    expect(l).not.toContain(bColour);
    expect(l).not.toContain(bStyle);
  });

  it("a colour id used as a hair-style id -> 404", async () => {
    const o = await seeded();
    refused(await updStyle(o, (await ids(o, "skin"))[0]!, { hidden: true }), 404, "not_found");
    refused(await upd(o, (await styleIds(o))[0]!, { hidden: true }), 404, "not_found");
  });

  it("org without a marker row: createColour seeds it first", async () => {
    const o = newOrg();
    const c = ok(await create(o, "skin", "Solo"));
    expect(c.name).toBe("Solo");
    expect((await listCharacterOptions(pool, o.scope)).hairStyles).toHaveLength(7);
  });

  it("org without a marker row: listCharacterOptions seeds it (23 colours, 7 styles) and the org has 12 clothing items and 19 pets", async () => {
    const o = newOrg();
    const l = await listCharacterOptions(pool, o.scope);
    expect(Object.values(l.colours).flat()).toHaveLength(23);
    expect(l.hairStyles).toHaveLength(7);
    const n = await run(
      `select count(*) filter (where slot <> 'pet')::int as clothing,
              count(*) filter (where slot = 'pet')::int as pets
         from wardrobe_items where org_id = $1`,
      [o.orgId],
    );
    expect(n.rows[0]).toEqual({ clothing: 12, pets: 19 });
  });
});
