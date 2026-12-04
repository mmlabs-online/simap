import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { SEED_COLOURS, SEED_HAIR_STYLES, indexLookKeys } from "@/lib/character-options/seed";

let pool: pg.Pool;

const seeded = async () => {
  const o = newOrg();
  await addMember(pool, o.orgId);
  return o;
};
const colours = async (org: string) =>
  (await pool.query("select * from character_colours where org_id = $1", [org])).rows;
const insertColour = (org: string, kind: string, name: string, hex = "#123456", key?: string) =>
  pool.query(
    "insert into character_colours (org_id, kind, builtin_key, name, hex, sort) values ($1, $2, $3, $4, $5, 99)",
    [org, kind, key ?? null, name, hex],
  );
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

describe("character options (db)", () => {
  it("seeds a new org on its first member: 23 colours, 7 styles, all visible", async () => {
    const o = await seeded();
    const rows = await colours(o.orgId);
    expect(rows).toHaveLength(SEED_COLOURS.length);
    expect(rows.every((r) => r.hidden === false)).toBe(true);
    const styles = (
      await pool.query("select * from character_hair_styles where org_id = $1", [o.orgId])
    ).rows;
    expect(styles).toHaveLength(SEED_HAIR_STYLES.length);
    expect(styles.every((r) => r.hidden === false)).toBe(true);
  });

  it("a member insert with only the old columns succeeds and seeds", async () => {
    const o = newOrg();
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, gen_random_uuid(), 'old@simap.example', 'Old')",
      [o.orgId],
    );
    expect(await colours(o.orgId)).toHaveLength(23);
  });

  it("re-seeding is a no-op: a hidden, renamed and resorted row stays as the Admin left it", async () => {
    const o = await seeded();
    await pool.query(
      "update character_colours set hidden = true, name = 'Renamed', sort = 50 where org_id = $1 and builtin_key = 'shirt.2'",
      [o.orgId],
    );
    await pool.query("select character_options_seed($1)", [o.orgId]);
    const rows = await colours(o.orgId);
    expect(rows).toHaveLength(23);
    expect(rows.find((r) => r.builtin_key === "shirt.2")).toMatchObject({
      hidden: true,
      name: "Renamed",
      sort: 50,
    });
  });

  it("hide keeps the row; it is still found by its builtin_key", async () => {
    const o = await seeded();
    await pool.query(
      "update character_colours set hidden = true where org_id = $1 and builtin_key = 'skin.0'",
      [o.orgId],
    );
    const r = await pool.query(
      "select hidden from character_colours where org_id = $1 and builtin_key = 'skin.0'",
      [o.orgId],
    );
    expect(r.rows).toEqual([{ hidden: true }]);
  });

  it("org scope: queries return only the org's rows; the same name in two orgs and two lists is allowed", async () => {
    const a = await seeded();
    const b = await seeded();
    expect((await colours(a.orgId)).every((r) => r.org_id === a.orgId)).toBe(true);
    await insertColour(a.orgId, "skin", "Same");
    await insertColour(b.orgId, "skin", "Same");
    await insertColour(a.orgId, "hair", "Same");
    expect((await colours(a.orgId)).length).toBe(25);
  });

  it("every index look resolves to exactly one seeded row in its org", async () => {
    const o = await seeded();
    const k = indexLookKeys({ skin: 3, hair: 5, style: 3, shirt: 6 });
    for (const key of [k.skin, k.hair, k.shirt, k.pants]) {
      const r = await pool.query(
        "select 1 from character_colours where org_id = $1 and builtin_key = $2",
        [o.orgId, key],
      );
      expect(r.rows).toHaveLength(1);
    }
    const s = await pool.query(
      "select 1 from character_hair_styles where org_id = $1 and style_key = $2",
      [o.orgId, k.style],
    );
    expect(s.rows).toHaveLength(1);
  });

  it("refusals", async () => {
    const o = await seeded();
    const id = o.orgId;
    await refusedWith(
      insertColour(id, "skin", "  SKIN 1 "),
      "23505",
      "character_colours_org_kind_name_key",
    );
    await refusedWith(insertColour(id, "eyes", "X"), "23514", "character_colours_kind_check");
    await refusedWith(
      insertColour(id, "skin", "Up", "#FFFFFF"),
      "23514",
      "character_colours_hex_check",
    );
    await refusedWith(
      insertColour(id, "skin", "Short", "#fff"),
      "23514",
      "character_colours_hex_check",
    );
    await refusedWith(insertColour(id, "skin", "  "), "23514", "character_colours_name_check");
    await refusedWith(
      insertColour(id, "skin", "x".repeat(41)),
      "23514",
      "character_colours_name_check",
    );
    await refusedWith(
      insertColour(id, "skin", "Dup key", "#123456", "skin.0"),
      "23505",
      "character_colours_org_builtin_key",
    );
    await refusedWith(
      pool.query(
        "insert into character_hair_styles (org_id, style_key, name, sort) values ($1, 0, 'Z', 9)",
        [id],
      ),
      "23514",
      "character_hair_styles_style_key_check",
    );
    await refusedWith(
      pool.query(
        "insert into character_hair_styles (org_id, style_key, name, sort) values ($1, 1, 'Z', 9)",
        [id],
      ),
      "23505",
      "character_hair_styles_org_style_key",
    );
  });

  it("pixel_look_v2 accepts null and an object, refuses an array and a string; pixel_look is untouched", async () => {
    const o = newOrg();
    const m = await addMember(pool, o.orgId);
    const set = (v: string | null) =>
      pool.query("update members set pixel_look_v2 = $2::jsonb where id = $1", [m, v]);
    await set(null);
    await set('{"skin":"skin.0"}');
    await refusedWith(set("[]"), "23514", "members_pixel_look_v2_check");
    await refusedWith(set('"x"'), "23514", "members_pixel_look_v2_check");
    await refusedWith(
      pool.query(
        `update members set pixel_look = '{"skin":0,"hair":0,"style":4,"shirt":0}'::jsonb where id = $1`,
        [m],
      ),
      "23514",
      "members_pixel_look_check",
    );
  });
});
