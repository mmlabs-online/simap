import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { getOrgSeason, setOrgSeason } from "./org-settings";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const audits = async (orgId: string) =>
  (
    await pool.query(
      "select actor_sub, action, entity, entity_id, meta from audit_log where org_id = $1 and action = 'org_settings.season_set' order by created_at, id",
      [orgId],
    )
  ).rows;

describe("org settings (SIM-136)", () => {
  it("no row -> null", async () => {
    expect(await getOrgSeason(pool, newOrg().scope)).toBeNull();
  });

  it("set then clear: one row, one audit row per PUT with {from,to}", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    expect(await setOrgSeason(pool, scope, sub, "christmas")).toBe("christmas");
    expect(await getOrgSeason(pool, scope)).toBe("christmas");
    expect(await setOrgSeason(pool, scope, sub, null)).toBeNull();
    expect(await getOrgSeason(pool, scope)).toBeNull();
    const rows = (
      await pool.query("select season, updated_by from org_settings where org_id = $1", [orgId])
    ).rows;
    expect(rows).toEqual([{ season: null, updated_by: sub }]);
    const a = await audits(orgId);
    expect(a.map((r) => r.meta)).toEqual([
      { from: null, to: "christmas" },
      { from: "christmas", to: null },
    ]);
    for (const r of a) {
      expect(r).toMatchObject({
        actor_sub: sub,
        action: "org_settings.season_set",
        entity: "org_settings",
        entity_id: null,
      });
    }
  });

  it("same value again still writes one audit row", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    await setOrgSeason(pool, scope, sub, "christmas");
    await setOrgSeason(pool, scope, sub, "christmas");
    const a = await audits(orgId);
    expect(a).toHaveLength(2);
    expect(a[1].meta).toEqual({ from: "christmas", to: "christmas" });
  });

  it("stored unlisted key -> null, and the next write records it as from", async () => {
    const { orgId, scope } = newOrg();
    await pool.query("insert into org_settings (org_id, season) values ($1, 'easter')", [orgId]);
    expect(await getOrgSeason(pool, scope)).toBeNull();
    await setOrgSeason(pool, scope, randomUUID(), "christmas");
    expect((await audits(orgId))[0].meta).toEqual({ from: "easter", to: "christmas" });
  });

  it("org isolation: A's write is not visible in B and B's write does not change A", async () => {
    const A = newOrg();
    const B = newOrg();
    const sub = randomUUID();
    await setOrgSeason(pool, A.scope, sub, "christmas");
    expect(await getOrgSeason(pool, B.scope)).toBeNull();
    await setOrgSeason(pool, B.scope, sub, null);
    expect(await getOrgSeason(pool, A.scope)).toBe("christmas");
    expect(await audits(A.orgId)).toHaveLength(1);
    expect(await audits(B.orgId)).toHaveLength(1);
  });

  it("a failed write leaves no org_settings row and no audit row", async () => {
    const { orgId, scope } = newOrg();
    await expect(setOrgSeason(pool, scope, "not-a-uuid", "christmas")).rejects.toThrow();
    expect(
      (await pool.query("select 1 from org_settings where org_id = $1", [orgId])).rows,
    ).toEqual([]);
    expect(await audits(orgId)).toEqual([]);
  });

  it("two concurrent first writes: the audit metas chain", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    await Promise.all([
      setOrgSeason(pool, scope, sub, "christmas"),
      setOrgSeason(pool, scope, sub, null),
    ]);
    const metas = (await audits(orgId)).map((r) => r.meta);
    const first = metas.find((m) => m.from === null)!;
    const second = metas.find((m) => m !== first)!;
    expect(metas).toHaveLength(2);
    expect(second.from).toBe(first.to);
  });
});
