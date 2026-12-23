import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { getOrgSeason, getOrgSettings, setMaintenance, setOrgSettings } from "./org-settings";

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

const BOTH = ["snowfall", "season-cursor"];
const setS = (
  scope: Parameters<typeof setOrgSettings>[1],
  sub: string,
  season: "christmas" | null,
  effects?: ("snowfall" | "season-cursor")[],
) => setOrgSettings(pool, scope, sub, effects ? { season, effects } : { season });

describe("org settings (SIM-136)", () => {
  it("no row -> null", async () => {
    expect(await getOrgSeason(pool, newOrg().scope)).toBeNull();
  });

  it("set then clear: one row, one audit row per PUT with {from,to}", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    expect(await setS(scope, sub, "christmas")).toEqual({ season: "christmas", effects: [] });
    expect(await getOrgSeason(pool, scope)).toBe("christmas");
    expect(await setS(scope, sub, null)).toEqual({ season: null, effects: [] });
    expect(await getOrgSeason(pool, scope)).toBeNull();
    const rows = (
      await pool.query("select season, updated_by from org_settings where org_id = $1", [orgId])
    ).rows;
    expect(rows).toEqual([{ season: null, updated_by: sub }]);
    const a = await audits(orgId);
    expect(a.map((r) => r.meta)).toEqual([
      { from: null, to: "christmas", effects_from: [], effects_to: [] },
      { from: "christmas", to: null, effects_from: [], effects_to: [] },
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
    await setS(scope, sub, "christmas");
    await setS(scope, sub, "christmas");
    const a = await audits(orgId);
    expect(a).toHaveLength(2);
    expect(a[1].meta).toEqual({
      from: "christmas",
      to: "christmas",
      effects_from: [],
      effects_to: [],
    });
  });

  it("stored unlisted key -> null, and the next write records it as from", async () => {
    const { orgId, scope } = newOrg();
    await pool.query("insert into org_settings (org_id, season) values ($1, 'easter')", [orgId]);
    expect(await getOrgSeason(pool, scope)).toBeNull();
    await setS(scope, randomUUID(), "christmas");
    expect((await audits(orgId))[0].meta).toEqual({
      from: "easter",
      to: "christmas",
      effects_from: [],
      effects_to: [],
    });
  });

  it("org isolation: A's write is not visible in B and B's write does not change A", async () => {
    const A = newOrg();
    const B = newOrg();
    const sub = randomUUID();
    await setS(A.scope, sub, "christmas", ["snowfall"]);
    expect(await getOrgSeason(pool, B.scope)).toBeNull();
    await setS(B.scope, sub, null);
    expect(await getOrgSeason(pool, A.scope)).toBe("christmas");
    expect(await getOrgSettings(pool, A.scope)).toEqual({
      season: "christmas",
      effects: ["snowfall"],
    });
    expect(await audits(A.orgId)).toHaveLength(1);
    expect(await audits(B.orgId)).toHaveLength(1);
  });

  it("a failed write leaves no org_settings row and no audit row", async () => {
    const { orgId, scope } = newOrg();
    await expect(setS(scope, "not-a-uuid", "christmas")).rejects.toThrow();
    expect(
      (await pool.query("select 1 from org_settings where org_id = $1", [orgId])).rows,
    ).toEqual([]);
    expect(await audits(orgId)).toEqual([]);
  });

  it("two concurrent first writes: the audit metas chain", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    await Promise.all([setS(scope, sub, "christmas"), setS(scope, sub, null)]);
    const metas = (await audits(orgId)).map((r) => r.meta);
    const first = metas.find((m) => m.from === null)!;
    const second = metas.find((m) => m !== first)!;
    expect(metas).toHaveLength(2);
    expect(second.from).toBe(first.to);
  });
});

describe("org settings effects (SIM-141)", () => {
  it("no row -> {season:null, effects:[]}", async () => {
    expect(await getOrgSettings(pool, newOrg().scope)).toEqual({ season: null, effects: [] });
  });

  it("SIM-141 old-image insert (org_id, season) reads effects []", async () => {
    const { orgId, scope } = newOrg();
    await pool.query("insert into org_settings (org_id, season) values ($1, 'christmas')", [orgId]);
    const r = await pool.query("select effects from org_settings where org_id = $1", [orgId]);
    expect(r.rows).toEqual([{ effects: [] }]);
    expect(await getOrgSettings(pool, scope)).toEqual({ season: "christmas", effects: [] });
  });

  it("set effects then read them back", async () => {
    const { scope } = newOrg();
    const saved = await setS(scope, randomUUID(), "christmas", ["season-cursor", "snowfall"]);
    expect(saved).toEqual({ season: "christmas", effects: BOTH });
    expect(await getOrgSettings(pool, scope)).toEqual({ season: "christmas", effects: BOTH });
  });

  it("{season}-only save keeps the stored effects", async () => {
    const { scope } = newOrg();
    const sub = randomUUID();
    await setS(scope, sub, "christmas", ["snowfall"]);
    expect(await setS(scope, sub, "christmas")).toEqual({
      season: "christmas",
      effects: ["snowfall"],
    });
  });

  it("saving None or effects [] clears; stored list is effective after save", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    const stored = async () =>
      (await pool.query("select effects from org_settings where org_id = $1", [orgId])).rows[0]
        .effects;
    await setS(scope, sub, "christmas", ["snowfall", "season-cursor"]);
    await setS(scope, sub, null);
    expect(await stored()).toEqual([]);
    await setS(scope, sub, "christmas", ["snowfall", "season-cursor"]);
    await setS(scope, sub, "christmas", []);
    expect(await stored()).toEqual([]);
  });

  it("getOrgSettings returns effective effects (None, stale key, undefined key)", async () => {
    const a = newOrg();
    await pool.query(
      "insert into org_settings (org_id, season, effects) values ($1, null, '{snowfall}')",
      [a.orgId],
    );
    expect(await getOrgSettings(pool, a.scope)).toEqual({ season: null, effects: [] });
    const b = newOrg();
    await pool.query(
      "insert into org_settings (org_id, season, effects) values ($1, 'easter', '{snowfall}')",
      [b.orgId],
    );
    expect(await getOrgSettings(pool, b.scope)).toEqual({ season: null, effects: [] });
    const c = newOrg();
    await pool.query(
      "insert into org_settings (org_id, season, effects) values ($1, 'christmas', '{future-kind,snowfall}')",
      [c.orgId],
    );
    expect(await getOrgSettings(pool, c.scope)).toEqual({
      season: "christmas",
      effects: ["snowfall"],
    });
  });

  it("one audit row per save with from/to and effects_from/effects_to", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    await setS(scope, sub, "christmas", ["snowfall", "season-cursor"]);
    await setS(scope, sub, "christmas", ["snowfall"]);
    const a = await audits(orgId);
    expect(a.map((r) => r.meta)).toEqual([
      { from: null, to: "christmas", effects_from: [], effects_to: BOTH },
      { from: "christmas", to: "christmas", effects_from: BOTH, effects_to: ["snowfall"] },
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
});

describe("maintenance (SIM-271)", () => {
  const stored = async (orgId: string) =>
    (
      await pool.query(
        "select maintenance_enabled, season, effects, updated_by from org_settings where org_id = $1",
        [orgId],
      )
    ).rows;
  const toggles = async (orgId: string) =>
    (
      await pool.query(
        "select actor_sub, entity, entity_id, meta from audit_log where org_id = $1 and action = 'org_settings.maintenance_set' order by created_at, id",
        [orgId],
      )
    ).rows;

  it("default off; on then off gives two audit rows with {from,to}", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    expect(await setMaintenance(pool, scope, sub, true)).toEqual({ enabled: true });
    expect(await stored(orgId)).toEqual([
      { maintenance_enabled: true, season: null, effects: [], updated_by: sub },
    ]);
    expect(await setMaintenance(pool, scope, sub, false)).toEqual({ enabled: false });
    expect((await stored(orgId))[0].maintenance_enabled).toBe(false);
    expect(await toggles(orgId)).toEqual(
      [
        { from: false, to: true },
        { from: true, to: false },
      ].map((meta) => ({ actor_sub: sub, entity: "org_settings", entity_id: null, meta })),
    );
  });

  it("the value it already has writes no audit row and no update", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    await setMaintenance(pool, scope, sub, false);
    expect(await toggles(orgId)).toEqual([]);
    await setMaintenance(pool, scope, sub, true);
    await setMaintenance(pool, scope, randomUUID(), true);
    expect(await toggles(orgId)).toHaveLength(1);
    expect((await stored(orgId))[0].updated_by).toBe(sub);
  });

  it("season and effects survive a toggle, and the switch survives a season save", async () => {
    const { orgId, scope } = newOrg();
    const sub = randomUUID();
    await setS(scope, sub, "christmas", ["snowfall"]);
    await setMaintenance(pool, scope, sub, true);
    expect((await stored(orgId))[0]).toMatchObject({
      season: "christmas",
      effects: ["snowfall"],
      maintenance_enabled: true,
    });
    await setS(scope, sub, null);
    expect((await stored(orgId))[0].maintenance_enabled).toBe(true);
  });

  it("two orgs: one org's switch does not touch the other", async () => {
    const A = newOrg();
    const B = newOrg();
    const sub = randomUUID();
    await setMaintenance(pool, A.scope, sub, true);
    await setMaintenance(pool, B.scope, sub, false);
    expect((await stored(A.orgId))[0].maintenance_enabled).toBe(true);
    expect((await stored(B.orgId))[0].maintenance_enabled).toBe(false);
    expect(await toggles(B.orgId)).toEqual([]);
  });

  it("a failed write leaves no org_settings row and no audit row", async () => {
    const { orgId, scope } = newOrg();
    await expect(setMaintenance(pool, scope, "not-a-uuid", true)).rejects.toThrow();
    expect(await stored(orgId)).toEqual([]);
    expect(await toggles(orgId)).toEqual([]);
  });
});
