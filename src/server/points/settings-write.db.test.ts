import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { readPointsSettingsAdmin, savePointsSettings } from "./settings-write";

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
      "select actor_sub, action, entity, entity_id, meta from audit_log where org_id = $1 and action = 'points.settings_update' order by created_at",
      [orgId],
    )
  ).rows;

describe("points settings write (db)", () => {
  it("no row: defaults, updatedAt null; first save writes the row and one audit row with only changed fields; identical save writes none", async () => {
    const { orgId, scope } = newOrg();
    const other = newOrg();
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [
      other.orgId,
    ]);
    expect(await readPointsSettingsAdmin(pool, scope)).toEqual({
      settings: POINTS_DEFAULTS,
      updatedAt: null,
      updatedBy: null,
    });
    const memberId = await addMember(pool, orgId);
    const actor = (await pool.query("select sub from members where id = $1", [memberId])).rows[0]
      .sub;
    const next = { ...POINTS_DEFAULTS, kudosPoints: 7 };
    const v = await savePointsSettings(pool, scope, actor, next);
    expect(v.settings).toEqual(next);
    expect(v.updatedBy).toEqual({ displayName: "Test Member" });
    expect(v.updatedAt).toMatch(/Z$/);
    let a = await audits(orgId);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({
      actor_sub: actor,
      entity: "points_settings",
      entity_id: null,
      meta: { changed: { kudosPoints: { old: 5, new: 7 } } },
    });
    const same = await savePointsSettings(pool, scope, actor, next);
    expect(same.settings).toEqual(next);
    expect(await audits(orgId)).toHaveLength(1);
    await savePointsSettings(pool, scope, actor, { ...next, enabled: true });
    a = await audits(orgId);
    expect(a[1].meta).toEqual({ changed: { enabled: { old: false, new: true } } });
    expect((await readPointsSettingsAdmin(pool, other.scope)).settings.enabled).toBe(true);
    expect((await readPointsSettingsAdmin(pool, other.scope)).settings.kudosPoints).toBe(5);
    expect(await audits(other.orgId)).toHaveLength(0);
  });

  it("an actor with no member row shows displayName null", async () => {
    const { scope } = newOrg();
    const v = await savePointsSettings(pool, scope, randomUUID(), {
      ...POINTS_DEFAULTS,
      enabled: true,
    });
    expect(v.updatedBy).toEqual({ displayName: null });
  });
});
