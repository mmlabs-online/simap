import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "./fixtures";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});

afterAll(async () => {
  await pool.end();
});

const rows = async (orgId: string) =>
  (await pool.query("select email, sub from members where org_id = $1", [orgId])).rows as {
    email: string;
    sub: string;
  }[];

describe("addMember email", () => {
  it("addMember emails are unique per call and contain no uuid hex", async () => {
    const { orgId } = newOrg();
    for (let i = 0; i < 200; i++) await addMember(pool, orgId);
    const r = await rows(orgId);
    expect(r).toHaveLength(200);
    expect(new Set(r.map((m) => m.email)).size).toBe(200);
    for (const m of r) {
      expect(m.email).toMatch(/^member-\d+@simap\.example$/);
      expect(m.email).not.toContain(m.sub);
      expect(m.email).not.toContain("e-a");
    }
  });

  it("two orgs get distinct emails too", async () => {
    const a = newOrg();
    const b = newOrg();
    await addMember(pool, a.orgId);
    await addMember(pool, b.orgId);
    await addMember(pool, a.orgId);
    const all = [...(await rows(a.orgId)), ...(await rows(b.orgId))].map((m) => m.email);
    expect(new Set(all).size).toBe(3);
  });
});
