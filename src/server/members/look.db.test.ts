import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PixelLookV2 } from "@/lib/character-look/types";
import { assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { getOwnLook, resetOwnLook, saveOwnLook } from "./look";
import { getOrCreateMember } from "./members";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const NOT_ALLOWED = { ok: false, status: 422, code: "not_allowed" };

async function member(org = newOrg()) {
  const sub = randomUUID();
  await getOrCreateMember(pool, org.scope, { sub, email: "an.nguyen@simap.example" });
  return { ...org, sub };
}

/** Ids of the org's seeded rows by builtin key / style key. */
async function ids(orgId: string) {
  const c = await pool.query("select id, builtin_key from character_colours where org_id = $1", [
    orgId,
  ]);
  const s = await pool.query("select id, style_key from character_hair_styles where org_id = $1", [
    orgId,
  ]);
  const w = await pool.query("select id, builtin_key from wardrobe_items where org_id = $1", [
    orgId,
  ]);
  const by = new Map<string, string>();
  for (const r of c.rows) by.set(r.builtin_key, r.id);
  for (const r of s.rows) by.set(`style.${r.style_key}`, r.id);
  for (const r of w.rows) by.set(`item.${r.builtin_key}`, r.id);
  const look = (over: Partial<PixelLookV2> = {}): PixelLookV2 => ({
    skin: by.get("skin.1")!,
    hair: by.get("hair.2")!,
    style: by.get("style.4")!,
    shirt: by.get("shirt.3")!,
    pants: by.get("pants.1")!,
    ...over,
  });
  return { id: (k: string) => by.get(k)!, look };
}
const cols = async (orgId: string, sub: string) =>
  (
    await pool.query(
      "select pixel_look, pixel_look_v2 from members where org_id = $1 and sub = $2",
      [orgId, sub],
    )
  ).rows[0];
const updates = async (orgId: string) =>
  (
    await pool.query(
      "select actor_sub, meta from audit_log where org_id = $1 and action = 'member.update' order by created_at, id",
      [orgId],
    )
  ).rows;
const hide = (table: string, id: string) =>
  pool.query(`update ${table} set hidden = true where id = $1`, [id]);

describe("own look, reference form (db)", () => {
  it("save visible refs: v2 stored canonical, pixel_look untouched, one member.update audit with meta {fields, self, look}", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pool.query(
      'update members set pixel_look = \'{"skin":0,"hair":0,"style":1,"shirt":0}\' where org_id = $1',
      [m.orgId],
    );
    const want = look({
      top: id("item.casual"),
      headwear: id("item.peaked-cap"),
      face: id("item.glasses"),
    });
    expect(await saveOwnLook(pool, m.scope, m.sub, want)).toEqual({ ok: true, value: want });
    const c = await cols(m.orgId, m.sub);
    expect(c.pixel_look_v2).toEqual(want);
    expect(c.pixel_look).toEqual({ skin: 0, hair: 0, style: 1, shirt: 0 });
    const rows = await updates(m.orgId);
    expect(rows).toHaveLength(1);
    expect(rows[0].actor_sub).toBe(m.sub);
    expect(rows[0].meta).toEqual({ fields: ["pixelLook"], self: true, look: want });
  });

  it("same look again: no audit row", async () => {
    const m = await member();
    const { look } = await ids(m.orgId);
    await saveOwnLook(pool, m.scope, m.sub, look());
    await saveOwnLook(pool, m.scope, m.sub, look());
    expect(await updates(m.orgId)).toHaveLength(1);
  });

  it("hidden not worn -> 422 not_allowed; column and audit unchanged", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await hide("character_colours", id("skin.1"));
    expect(await saveOwnLook(pool, m.scope, m.sub, look())).toEqual(NOT_ALLOWED);
    await hide("wardrobe_items", id("item.glasses"));
    expect(
      await saveOwnLook(
        pool,
        m.scope,
        m.sub,
        look({ skin: id("skin.0"), face: id("item.glasses") }),
      ),
    ).toEqual(NOT_ALLOWED);
    expect((await cols(m.orgId, m.sub)).pixel_look_v2).toBeNull();
    expect(await updates(m.orgId)).toHaveLength(0);
  });

  it("hidden already worn (stored v2, same key) -> accepted", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    const first = look({ face: id("item.glasses") });
    await saveOwnLook(pool, m.scope, m.sub, first);
    await hide("character_colours", id("skin.1"));
    await hide("wardrobe_items", id("item.glasses"));
    const next = { ...first, hair: id("hair.4") };
    expect(await saveOwnLook(pool, m.scope, m.sub, next)).toEqual({ ok: true, value: next });
  });

  it("an index look alone no longer counts as worn: hidden ref -> 422 not_allowed", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pool.query(
      'update members set pixel_look = \'{"skin":1,"hair":2,"style":3,"shirt":3}\' where org_id = $1',
      [m.orgId],
    );
    await hide("character_colours", id("skin.1"));
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ skin: id("skin.1") }))).toEqual(
      NOT_ALLOWED,
    );
    // A stored v2 look still counts as worn.
    await pool.query("update members set pixel_look_v2 = $2::jsonb where org_id = $1", [
      m.orgId,
      JSON.stringify(look({ hair: id("hair.5") })),
    ]);
    await hide("character_colours", id("hair.5"));
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ hair: id("hair.5") }))).toMatchObject({
      ok: true,
    });
  });

  it("an id of another org's row (exists there) -> 422 not_allowed; a random uuid -> 422 not_allowed", async () => {
    const m = await member();
    const other = await member();
    const mine = await ids(m.orgId);
    const theirs = await ids(other.orgId);
    expect(
      await saveOwnLook(pool, m.scope, m.sub, mine.look({ skin: theirs.id("skin.1") })),
    ).toEqual(NOT_ALLOWED);
    expect(
      await saveOwnLook(pool, m.scope, m.sub, mine.look({ face: theirs.id("item.glasses") })),
    ).toEqual(NOT_ALLOWED);
    expect(await saveOwnLook(pool, m.scope, m.sub, mine.look({ style: randomUUID() }))).toEqual(
      NOT_ALLOWED,
    );
    expect((await cols(m.orgId, m.sub)).pixel_look_v2).toBeNull();
  });

  it("wrong kind and wrong slot -> 422 not_allowed", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ skin: id("hair.1") }))).toEqual(
      NOT_ALLOWED,
    );
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ top: id("item.glasses") }))).toEqual(
      NOT_ALLOWED,
    );
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ headwear: id("item.casual") }))).toEqual(
      NOT_ALLOWED,
    );
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ style: id("skin.0") }))).toEqual(
      NOT_ALLOWED,
    );
  });

  it("deactivated member -> 403 member_deactivated, nothing written; unknown sub -> 404", async () => {
    const m = await member();
    const { look } = await ids(m.orgId);
    await pool.query("update members set status = 'deactivated' where org_id = $1", [m.orgId]);
    expect(await saveOwnLook(pool, m.scope, m.sub, look())).toEqual({
      ok: false,
      status: 403,
      code: "member_deactivated",
    });
    expect(await resetOwnLook(pool, m.scope, m.sub)).toMatchObject({ ok: false, status: 403 });
    expect((await cols(m.orgId, m.sub)).pixel_look_v2).toBeNull();
    expect(await saveOwnLook(pool, m.scope, randomUUID(), look())).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
    expect(await getOwnLook(pool, m.scope, randomUUID())).toEqual({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });

  it("reset clears pixel_look_v2, leaves pixel_look, one audit; reset again writes none", async () => {
    const m = await member();
    const { look } = await ids(m.orgId);
    await pool.query(
      'update members set pixel_look = \'{"skin":0,"hair":0,"style":1,"shirt":0}\' where org_id = $1',
      [m.orgId],
    );
    await saveOwnLook(pool, m.scope, m.sub, look());
    expect(await resetOwnLook(pool, m.scope, m.sub)).toEqual({ ok: true, value: null });
    expect(await cols(m.orgId, m.sub)).toEqual({
      pixel_look: { skin: 0, hair: 0, style: 1, shirt: 0 },
      pixel_look_v2: null,
    });
    const rows = await updates(m.orgId);
    expect(rows).toHaveLength(2);
    expect(rows[1].meta).toEqual({ fields: ["pixelLook"], self: true, look: null });
    await resetOwnLook(pool, m.scope, m.sub);
    expect(await updates(m.orgId)).toHaveLength(2);
  });

  it("org isolation: the same sub in another org is untouched", async () => {
    const a = await member();
    const b = newOrg();
    await getOrCreateMember(pool, b.scope, { sub: a.sub, email: "an.nguyen@simap.example" });
    const { look } = await ids(a.orgId);
    await saveOwnLook(pool, a.scope, a.sub, look());
    expect((await cols(b.orgId, a.sub)).pixel_look_v2).toBeNull();
    expect(await updates(b.orgId)).toHaveLength(0);
  });

  it("save waits while another transaction holds the catalog row; that transaction hides the chosen colour and commits; the save then returns 422 not_allowed", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    const other = await pool.connect();
    try {
      await other.query("begin");
      await other.query(
        "select org_id from character_option_catalogs where org_id = $1 for update",
        [m.orgId],
      );
      let settled = false;
      const saving = saveOwnLook(pool, m.scope, m.sub, look()).then((r) => {
        settled = true;
        return r;
      });
      await new Promise((r) => setTimeout(r, 300));
      expect(settled).toBe(false);
      await other.query("update character_colours set hidden = true where id = $1", [id("skin.1")]);
      await other.query("commit");
      expect(await saving).toEqual(NOT_ALLOWED);
    } finally {
      other.release();
    }
    expect((await cols(m.orgId, m.sub)).pixel_look_v2).toBeNull();
  });

  it("unseeded org: save of unknown ids -> 422, no 500", async () => {
    const m = await member();
    const { look } = await ids(m.orgId);
    await pool
      .query("delete from character_option_catalogs where org_id = $1", [m.orgId])
      .catch(() => {});
    const r = await saveOwnLook(pool, m.scope, m.sub, look({ skin: randomUUID() }));
    expect(r).toEqual(NOT_ALLOWED);
  });

  it("getOwnLook: v2 -> refs; only an index look -> null; none -> null", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    expect(await getOwnLook(pool, m.scope, m.sub)).toEqual({ ok: true, value: null });
    await pool.query(
      'update members set pixel_look = \'{"skin":1,"hair":2,"style":2,"shirt":3}\' where org_id = $1',
      [m.orgId],
    );
    expect(await getOwnLook(pool, m.scope, m.sub)).toEqual({ ok: true, value: null });
    const v2 = look({ face: id("item.glasses") });
    await saveOwnLook(pool, m.scope, m.sub, v2);
    expect(await getOwnLook(pool, m.scope, m.sub)).toEqual({ ok: true, value: v2 });
  });
});

describe("own look, priced items (db)", () => {
  const LOCKED = { ok: false, status: 422, code: "item_locked" };
  const price = (itemId: string, p: number | null) =>
    pool.query("update wardrobe_items set price = $2 where id = $1", [itemId, p]);
  const pointsOn = (orgId: string, on = true) =>
    pool.query("insert into points_settings (org_id, enabled) values ($1, $2)", [orgId, on]);
  const unlockRow = async (orgId: string, sub: string, itemId: string) => {
    const mem = (
      await pool.query("select id from members where org_id = $1 and sub = $2", [orgId, sub])
    ).rows[0].id;
    const led = (
      await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
         values ($1, $2, -5, 'purchase', $3, 'system') returning id`,
        [orgId, mem, randomUUID()],
      )
    ).rows[0].id;
    await pool.query(
      "insert into wardrobe_unlocks (org_id, member_id, item_id, ledger_id) values ($1, $2, $3, $4)",
      [orgId, mem, itemId, led],
    );
  };

  it("priced item not unlocked, points on -> 422 item_locked; column and audit unchanged", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pointsOn(m.orgId);
    await price(id("item.glasses"), 10);
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ face: id("item.glasses") }))).toEqual(
      LOCKED,
    );
    expect((await cols(m.orgId, m.sub)).pixel_look_v2).toBeNull();
    expect(await updates(m.orgId)).toHaveLength(0);
  });

  it("priced item unlocked -> saved", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pointsOn(m.orgId);
    await price(id("item.glasses"), 10);
    await unlockRow(m.orgId, m.sub, id("item.glasses"));
    const want = look({ face: id("item.glasses") });
    expect(await saveOwnLook(pool, m.scope, m.sub, want)).toEqual({ ok: true, value: want });
  });

  it("item worn before it was priced -> saved again; after changing it, wearing it again -> 422 item_locked", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pointsOn(m.orgId);
    const worn = look({ face: id("item.glasses") });
    expect((await saveOwnLook(pool, m.scope, m.sub, worn)).ok).toBe(true);
    await price(id("item.glasses"), 10);
    expect((await saveOwnLook(pool, m.scope, m.sub, worn)).ok).toBe(true);
    expect((await saveOwnLook(pool, m.scope, m.sub, look())).ok).toBe(true);
    expect(await saveOwnLook(pool, m.scope, m.sub, worn)).toEqual(LOCKED);
  });

  it("points off: priced visible item not unlocked -> saved; priced hidden item not worn and not owned -> 422 not_allowed", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pointsOn(m.orgId, false);
    await price(id("item.glasses"), 10);
    await price(id("item.peaked-cap"), 10);
    await pool.query("update wardrobe_items set hidden = true where id = $1", [
      id("item.peaked-cap"),
    ]);
    const want = look({ face: id("item.glasses") });
    expect(await saveOwnLook(pool, m.scope, m.sub, want)).toEqual({ ok: true, value: want });
    expect(
      await saveOwnLook(pool, m.scope, m.sub, look({ headwear: id("item.peaked-cap") })),
    ).toEqual(NOT_ALLOWED);
  });

  it("owned item later hidden -> saved; unowned hidden -> 422 not_allowed (not item_locked)", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pointsOn(m.orgId);
    for (const k of ["item.glasses", "item.peaked-cap"]) {
      await price(id(k), 10);
      await pool.query("update wardrobe_items set hidden = true where id = $1", [id(k)]);
    }
    await unlockRow(m.orgId, m.sub, id("item.glasses"));
    const want = look({ face: id("item.glasses") });
    expect(await saveOwnLook(pool, m.scope, m.sub, want)).toEqual({ ok: true, value: want });
    expect(
      await saveOwnLook(pool, m.scope, m.sub, look({ headwear: id("item.peaked-cap") })),
    ).toEqual(NOT_ALLOWED);
  });

  it("unknown ref and a locked ref together -> 422 not_allowed (checked first)", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await pointsOn(m.orgId);
    await price(id("item.glasses"), 10);
    expect(
      await saveOwnLook(
        pool,
        m.scope,
        m.sub,
        look({ face: id("item.glasses"), top: randomUUID() }),
      ),
    ).toEqual(NOT_ALLOWED);
  });
});

describe("own look, pets (db)", () => {
  const LOCKED = { ok: false, status: 422, code: "item_locked" };
  const pointsOn = (orgId: string) =>
    pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  const unlockRow = async (orgId: string, sub: string, itemId: string) => {
    const mem = (
      await pool.query("select id from members where org_id = $1 and sub = $2", [orgId, sub])
    ).rows[0].id;
    const led = (
      await pool.query(
        `insert into points_ledger (org_id, member_id, amount, source, ref, actor)
         values ($1, $2, -500, 'purchase', $3, 'system') returning id`,
        [orgId, mem, randomUUID()],
      )
    ).rows[0].id;
    await pool.query(
      "insert into wardrobe_unlocks (org_id, member_id, item_id, ledger_id) values ($1, $2, $3, $4)",
      [orgId, mem, itemId, led],
    );
  };
  const free = (itemId: string) =>
    pool.query("update wardrobe_items set price = null where id = $1", [itemId]);

  it("free pet saved and read back; save without pet clears it; audit meta.look.pet set on change", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    await free(id("item.cat_orange"));
    const want = look({ pet: id("item.cat_orange") });
    expect(await saveOwnLook(pool, m.scope, m.sub, want)).toEqual({ ok: true, value: want });
    expect(await getOwnLook(pool, m.scope, m.sub)).toEqual({ ok: true, value: want });
    expect((await updates(m.orgId))[0].meta.look.pet).toBe(id("item.cat_orange"));
    expect(await saveOwnLook(pool, m.scope, m.sub, look())).toEqual({ ok: true, value: look() });
    expect((await cols(m.orgId, m.sub)).pixel_look_v2.pet).toBeUndefined();
  });

  it("priced pet not unlocked (points on) -> 422 item_locked, nothing written; after unlock -> saved; points off -> saved", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    const shiba = id("item.shiba");
    await pool.query("update wardrobe_items set price = 500 where id = $1", [shiba]);
    await pointsOn(m.orgId);
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ pet: shiba }))).toEqual(LOCKED);
    expect((await cols(m.orgId, m.sub)).pixel_look_v2).toBeNull();
    expect(await updates(m.orgId)).toHaveLength(0);
    await unlockRow(m.orgId, m.sub, shiba);
    expect(await saveOwnLook(pool, m.scope, m.sub, look({ pet: shiba }))).toMatchObject({
      ok: true,
    });
    const off = await member();
    const o = await ids(off.orgId);
    await pool.query("update wardrobe_items set price = 500 where id = $1", [o.id("item.shiba")]);
    expect(
      await saveOwnLook(pool, off.scope, off.sub, o.look({ pet: o.id("item.shiba") })),
    ).toMatchObject({
      ok: true,
    });
  });

  it("org B's pet id, a top id in pet and a pet id in top/headwear/face -> 422 not_allowed; column and audit unchanged", async () => {
    const a = await member();
    const b = await member();
    const A = await ids(a.orgId);
    const B = await ids(b.orgId);
    await free(A.id("item.cat_orange"));
    expect(
      await saveOwnLook(pool, a.scope, a.sub, A.look({ pet: B.id("item.cat_orange") })),
    ).toEqual(NOT_ALLOWED);
    expect(await saveOwnLook(pool, a.scope, a.sub, A.look({ pet: A.id("item.casual") }))).toEqual(
      NOT_ALLOWED,
    );
    for (const k of ["top", "headwear", "face"] as const) {
      expect(
        await saveOwnLook(pool, a.scope, a.sub, A.look({ [k]: A.id("item.cat_orange") })),
      ).toEqual(NOT_ALLOWED);
    }
    expect((await cols(a.orgId, a.sub)).pixel_look_v2).toBeNull();
    expect(await updates(a.orgId)).toHaveLength(0);
  });

  it("hidden pet worn -> saved again; hidden not worn and not owned -> 422 not_allowed", async () => {
    const m = await member();
    const { id, look } = await ids(m.orgId);
    const cat = id("item.cat_orange");
    await free(cat);
    const want = look({ pet: cat });
    await saveOwnLook(pool, m.scope, m.sub, want);
    await hide("wardrobe_items", cat);
    expect(await saveOwnLook(pool, m.scope, m.sub, want)).toEqual({ ok: true, value: want });
    const other = await member();
    const o = await ids(other.orgId);
    await hide("wardrobe_items", o.id("item.cat_orange"));
    expect(
      await saveOwnLook(pool, other.scope, other.sub, o.look({ pet: o.id("item.cat_orange") })),
    ).toEqual(NOT_ALLOWED);
  });
});
