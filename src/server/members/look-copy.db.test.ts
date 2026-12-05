import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { v1Refs } from "@/lib/character-look/refs";
import type { PixelLook } from "@/lib/sprites/pixel-look";
import { readLookOptions } from "@/server/character-options/look-options";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";

// Runs the real GAME-020 migration file on arranged rows inside a rolled-back transaction.
const DIR = join(process.cwd(), "db", "migrations");
const FILE = readdirSync(DIR).find((f) => f.endsWith("_members_pixel_look_copy.sql"))!;
const SQL = readFileSync(join(DIR, FILE), "utf8");

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

/** Seven looks that together cover skin 0-3, hair 0-5, style 1-3 and shirt 0-6. */
const LOOKS: PixelLook[] = [
  { skin: 0, hair: 0, style: 1, shirt: 0 },
  { skin: 1, hair: 1, style: 2, shirt: 1 },
  { skin: 2, hair: 2, style: 3, shirt: 2 },
  { skin: 3, hair: 3, style: 1, shirt: 3 },
  { skin: 0, hair: 4, style: 2, shirt: 4 },
  { skin: 1, hair: 5, style: 3, shirt: 5 },
  { skin: 2, hair: 0, style: 1, shirt: 6 },
];

/** One transaction per test: the copy table is dropped (the test db already ran the migration), other orgs'
 * index looks are cleared so leftovers of earlier test files cannot trip the assert, `fn` arranges and runs. */
async function inTx(fn: (c: pg.PoolClient) => Promise<void>, orgs: ReturnType<typeof newOrg>[]) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query("drop table members_pixel_look_copy");
    await c.query("update members set pixel_look = null where org_id <> all($1::uuid[])", [
      orgs.map((o) => o.orgId),
    ]);
    await fn(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

async function dressed(c: pg.PoolClient, orgId: string, look: PixelLook | null, v2?: object) {
  const id = await addMember(c, orgId);
  if (look) await c.query("update members set pixel_look = $2::jsonb where id = $1", [id, look]);
  if (v2) await c.query("update members set pixel_look_v2 = $2::jsonb where id = $1", [id, v2]);
  return id;
}

const snapshot = async (c: pg.PoolClient, orgId: string) =>
  (
    await c.query(
      "select id, pixel_look, pixel_look_v2, updated_at from members where org_id = $1 order by id",
      [orgId],
    )
  ).rows;
const v2Of = async (c: pg.PoolClient, id: string) =>
  (await c.query("select pixel_look_v2 from members where id = $1", [id])).rows[0].pixel_look_v2;

describe("members_pixel_look_copy migration (db)", () => {
  it("v1-only rows get the ids v1Refs gives (every skin, hair, style and shirt value), pants = pants.0", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        const members = [];
        for (const look of LOOKS) members.push([await dressed(c, o.orgId, look), look] as const);
        await c.query(SQL);
        const opts = await readLookOptions(c, o.scope);
        for (const [id, look] of members) {
          const want = v1Refs(look, opts)!;
          expect(await v2Of(c, id)).toEqual(want);
          expect(opts.colours.pants.find((p) => p.id === want.pants)!.builtinKey).toBe("pants.0");
        }
      },
      [o],
    );
  });

  it("a row with both columns keeps its pixel_look_v2; pixel_look is untouched on every row", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        const keep = { skin: "x" };
        const both = await dressed(c, o.orgId, LOOKS[0]!, keep);
        const only = await dressed(c, o.orgId, LOOKS[1]!);
        await c.query(SQL);
        expect(await v2Of(c, both)).toEqual(keep);
        const { rows } = await c.query("select id, pixel_look from members where org_id = $1", [
          o.orgId,
        ]);
        expect(rows.find((r) => r.id === both).pixel_look).toEqual(LOOKS[0]);
        expect(rows.find((r) => r.id === only).pixel_look).toEqual(LOOKS[1]);
      },
      [o],
    );
  });

  it("a row with no look stays null/null and has no copy row", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        const none = await dressed(c, o.orgId, null);
        await dressed(c, o.orgId, LOOKS[0]!);
        await c.query(SQL);
        const { rows } = await c.query("select * from members where id = $1", [none]);
        expect([rows[0].pixel_look, rows[0].pixel_look_v2]).toEqual([null, null]);
        const copy = await c.query("select 1 from members_pixel_look_copy where member_id = $1", [
          none,
        ]);
        expect(copy.rowCount).toBe(0);
      },
      [o],
    );
  });

  it("a hidden seeded colour still maps (the member keeps wearing it)", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        const id = await dressed(c, o.orgId, LOOKS[2]!);
        await c.query(
          "update character_colours set hidden = true where org_id = $1 and builtin_key = 'skin.2'",
          [o.orgId],
        );
        await c.query(SQL);
        const opts = await readLookOptions(c, o.scope);
        expect(await v2Of(c, id)).toEqual(v1Refs(LOOKS[2]!, opts));
      },
      [o],
    );
  });

  it("two orgs: every id in a member's v2 is a row of the member's org", async () => {
    const a = newOrg();
    const b = newOrg();
    await inTx(
      async (c) => {
        const ma = await dressed(c, a.orgId, LOOKS[3]!);
        const mb = await dressed(c, b.orgId, LOOKS[3]!);
        await c.query(SQL);
        for (const [org, id] of [
          [a, ma],
          [b, mb],
        ] as const) {
          const v2 = await v2Of(c, id);
          const own = await c.query(
            `select (select count(*) from character_colours where org_id = $1 and id = any($2::uuid[]))
                + (select count(*) from character_hair_styles where org_id = $1 and id = $3::uuid) as n`,
            [org.orgId, [v2.skin, v2.hair, v2.shirt, v2.pants], v2.style],
          );
          expect(Number(own.rows[0].n)).toBe(5);
        }
        expect(await v2Of(c, ma)).not.toEqual(await v2Of(c, mb));
      },
      [a, b],
    );
  });

  it("a deactivated member is converted too", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        const id = await dressed(c, o.orgId, LOOKS[4]!);
        await c.query("update members set status = 'deactivated' where id = $1", [id]);
        await c.query(SQL);
        expect(await v2Of(c, id)).not.toBeNull();
      },
      [o],
    );
  });

  it("copy table: one row per member with pixel_look; before/after set; after = members.pixel_look_v2", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        const keep = { skin: "x" };
        const both = await dressed(c, o.orgId, LOOKS[0]!, keep);
        const only = await dressed(c, o.orgId, LOOKS[1]!);
        await dressed(c, o.orgId, null);
        await c.query(SQL);
        const { rows } = await c.query(
          "select * from members_pixel_look_copy where org_id = $1 order by member_id",
          [o.orgId],
        );
        expect(rows.map((r) => r.member_id).sort()).toEqual([both, only].sort());
        const byId = (id: string) => rows.find((r) => r.member_id === id);
        expect(byId(both).pixel_look_v2_before).toEqual(keep);
        expect(byId(only).pixel_look_v2_before).toBeNull();
        expect(byId(only).pixel_look).toEqual(LOOKS[1]);
        for (const id of [both, only])
          expect(byId(id).pixel_look_v2_after).toEqual(await v2Of(c, id));
      },
      [o],
    );
  });

  it("updated_at is unchanged and no audit_log row is written", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        await dressed(c, o.orgId, LOOKS[0]!);
        await dressed(c, o.orgId, LOOKS[5]!);
        const before = (await snapshot(c, o.orgId)).map((r) => r.updated_at);
        await c.query(SQL);
        expect((await snapshot(c, o.orgId)).map((r) => r.updated_at)).toEqual(before);
        const audit = await c.query("select count(*)::int as n from audit_log where org_id = $1", [
          o.orgId,
        ]);
        expect(audit.rows[0].n).toBe(0);
      },
      [o],
    );
  });

  it("running the conversion a second time changes no member row", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        await dressed(c, o.orgId, LOOKS[0]!);
        await dressed(c, o.orgId, LOOKS[6]!, { skin: "x" });
        await c.query(SQL);
        const first = await snapshot(c, o.orgId);
        await c.query("drop table members_pixel_look_copy");
        await c.query(SQL);
        expect(await snapshot(c, o.orgId)).toEqual(first);
      },
      [o],
    );
  });

  it("an unconvertible row aborts the file (P0001, names GAME-020) and no member row changes", async () => {
    const o = newOrg();
    await inTx(
      async (c) => {
        await dressed(c, o.orgId, LOOKS[0]!);
        await dressed(c, o.orgId, LOOKS[2]!);
        await c.query(
          "delete from character_colours where org_id = $1 and builtin_key = 'skin.2'",
          [o.orgId],
        );
        const before = await snapshot(c, o.orgId);
        await c.query("savepoint s");
        await expect(c.query(SQL)).rejects.toMatchObject({
          code: "P0001",
          message: expect.stringContaining("GAME-020"),
        });
        await c.query("rollback to savepoint s");
        expect(await snapshot(c, o.orgId)).toEqual(before);
      },
      [o],
    );
  });
});
