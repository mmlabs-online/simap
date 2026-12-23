import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { enablePoints, insertDraw, lotterySettings } from "@/test/db/lottery";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { validatePointsSettingsPut } from "@/lib/validate/points";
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

  it("the event ranking switch: on and off are audited; a PUT without the key keeps it; other orgs and the ledger are untouched", async () => {
    const { orgId, scope } = newOrg();
    const other = newOrg();
    const actor = randomUUID();
    await pool.query("insert into points_settings (org_id) values ($1)", [other.orgId]);
    const memberId = await addMember(pool, orgId);
    await pool.query(
      `insert into points_ledger (org_id, member_id, amount, source, ref, reason, actor)
       values ($1, $2, 5, 'grant', $3, 'why', 'system')`,
      [orgId, memberId, randomUUID()],
    );
    const ledger = async () =>
      (await pool.query("select * from points_ledger where org_id = $1", [orgId])).rows;
    const before = await ledger();

    const on = { ...POINTS_DEFAULTS, eventRankingOn: true };
    expect((await savePointsSettings(pool, scope, actor, on)).settings.eventRankingOn).toBe(true);
    const { eventRankingOn: _e, ...without } = POINTS_DEFAULTS;
    expect((await savePointsSettings(pool, scope, actor, without)).settings.eventRankingOn).toBe(
      true,
    );
    const off = await savePointsSettings(pool, scope, actor, POINTS_DEFAULTS);
    expect(off.settings.eventRankingOn).toBe(false);

    expect((await audits(orgId)).map((a) => a.meta)).toEqual([
      { changed: { eventRankingOn: { old: false, new: true } } },
      { changed: { eventRankingOn: { old: true, new: false } } },
    ]);
    expect((await readPointsSettingsAdmin(pool, other.scope)).settings.eventRankingOn).toBe(false);
    expect(await ledger()).toEqual(before);
  });

  it("the check-in rule keys: a 14-key save keeps the stored values; a 16-key save writes and audits them; other orgs are untouched", async () => {
    const { orgId, scope } = newOrg();
    const other = newOrg();
    const actor = randomUUID();
    await pool.query(
      "insert into points_settings (org_id, checkin_on, checkin_points) values ($1, true, 7), ($2, true, 9)",
      [orgId, other.orgId],
    );
    const { checkinOn: _o, checkinPoints: _p, ...legacy } = POINTS_DEFAULTS;
    const kept = await savePointsSettings(pool, scope, actor, { ...legacy, kudosPoints: 8 });
    expect(kept.settings).toMatchObject({ checkinOn: true, checkinPoints: 7, kudosPoints: 8 });
    expect((await audits(orgId))[0].meta).toEqual({
      changed: { kudosPoints: { old: 5, new: 8 } },
    });
    const wrote = await savePointsSettings(pool, scope, actor, {
      ...kept.settings,
      checkinOn: false,
      checkinPoints: 3,
    });
    expect(wrote.settings).toMatchObject({ checkinOn: false, checkinPoints: 3 });
    expect((await audits(orgId))[1].meta).toEqual({
      changed: { checkinOn: { old: true, new: false }, checkinPoints: { old: 7, new: 3 } },
    });
    expect((await readPointsSettingsAdmin(pool, other.scope)).settings).toMatchObject({
      checkinOn: true,
      checkinPoints: 9,
    });
    expect(await audits(other.orgId)).toHaveLength(0);
  });

  it("saves the three music prices and reads them back; one Save writes one audit row with old and new; a Save with no change writes none; a 14-key save keeps them", async () => {
    const { orgId, scope } = newOrg();
    const other = newOrg();
    const actor = randomUUID();
    await pool.query("insert into points_settings (org_id) values ($1)", [other.orgId]);
    const next = {
      ...POINTS_DEFAULTS,
      musicUploadPrice: 0,
      musicQueuePrice: 5,
      musicSkipPrice: 1000,
    };
    const v = await savePointsSettings(pool, scope, actor, next);
    expect(v.settings).toMatchObject({
      musicUploadPrice: 0,
      musicQueuePrice: 5,
      musicSkipPrice: 1000,
    });
    expect((await readPointsSettingsAdmin(pool, scope)).settings).toEqual(next);
    const a = await audits(orgId);
    expect(a).toHaveLength(1);
    expect(a[0].meta).toEqual({
      changed: {
        musicUploadPrice: { old: 1, new: 0 },
        musicQueuePrice: { old: 1, new: 5 },
        musicSkipPrice: { old: 2, new: 1000 },
      },
    });
    await savePointsSettings(pool, scope, actor, next);
    expect(await audits(orgId)).toHaveLength(1);
    const { musicUploadPrice: _u, musicQueuePrice: _q, musicSkipPrice: _s, ...noPrices } = next;
    const kept = await savePointsSettings(pool, scope, actor, { ...noPrices, kudosPoints: 9 });
    expect(kept.settings).toMatchObject({
      musicQueuePrice: 5,
      musicSkipPrice: 1000,
      kudosPoints: 9,
    });
    expect((await readPointsSettingsAdmin(pool, other.scope)).settings).toEqual(POINTS_DEFAULTS);
    expect(await audits(other.orgId)).toHaveLength(0);
  });

  it("saves values above the old maximums and reads them back; the audit row records managerWeeklyBudget; a legacy-key body saves the weekly field", async () => {
    const { orgId, scope } = newOrg();
    const big = {
      ...POINTS_DEFAULTS,
      kudosPairLimit: 50,
      kudosWeeklyBudget: 200,
      adminGrantCap: 5000,
      managerGrantCap: 2000,
      managerWeeklyBudget: 100001,
    };
    const actor = randomUUID();
    const v = await savePointsSettings(pool, scope, actor, big);
    expect(v.settings).toEqual(big);
    expect((await readPointsSettingsAdmin(pool, scope)).settings).toEqual(big);
    expect((await audits(orgId))[0].meta).toMatchObject({
      changed: { managerWeeklyBudget: { old: 300, new: 100001 } },
    });
    const { managerWeeklyBudget: _w, ...rest } = big;
    const put = validatePointsSettingsPut({ ...rest, managerMonthlyBudget: 4000 });
    expect(put.ok).toBe(true);
    if (!put.ok) return;
    await savePointsSettings(pool, scope, actor, put.value);
    expect((await readPointsSettingsAdmin(pool, scope)).settings.managerWeeklyBudget).toBe(4000);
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

describe("points back on re-anchors SiLoteri (db)", () => {
  const ANCHOR = new Date("2026-01-01T00:00:00Z");
  const anchorOf = async (orgId: string) =>
    (
      await pool.query("select schedule_anchor_at as a from lottery_settings where org_id = $1", [
        orgId,
      ])
    ).rows[0]?.a as Date | null | undefined;
  const turnOn = async (scope: ReturnType<typeof newOrg>["scope"]) =>
    savePointsSettings(pool, scope, randomUUID(), { ...POINTS_DEFAULTS, enabled: true });

  it("off -> on with SiLoteri on sets the anchor to a whole minute at or after now", async () => {
    const { orgId, scope } = newOrg();
    await enablePoints(pool, orgId, false);
    await lotterySettings(pool, orgId, { enabled: true, intervalMinutes: 60, anchorAt: ANCHOR });
    const t0 = Date.now();
    await turnOn(scope);
    const a = (await anchorOf(orgId))!.getTime();
    expect(a % 60_000).toBe(0);
    expect(a).toBeGreaterThanOrEqual(t0 - 1000);
  });

  it("with a selling draw the anchor is its draw_at", async () => {
    const { orgId, scope } = newOrg();
    await enablePoints(pool, orgId, false);
    await lotterySettings(pool, orgId, { enabled: true, intervalMinutes: 60, anchorAt: ANCHOR });
    await insertDraw(pool, orgId, { drawInMs: 3_600_000 });
    const at = (await pool.query("select draw_at from lottery_draws where org_id = $1", [orgId]))
      .rows[0].draw_at as Date;
    await turnOn(scope);
    expect((await anchorOf(orgId))!.getTime()).toBe(at.getTime());
  });

  it("SiLoteri off: the anchor is unchanged", async () => {
    const { orgId, scope } = newOrg();
    await enablePoints(pool, orgId, false);
    await lotterySettings(pool, orgId, { enabled: false, intervalMinutes: 60, anchorAt: ANCHOR });
    await turnOn(scope);
    expect((await anchorOf(orgId))!.toISOString()).toBe(ANCHOR.toISOString());
  });

  it("no lottery row: none is created", async () => {
    const { orgId, scope } = newOrg();
    await turnOn(scope);
    expect(await anchorOf(orgId)).toBeUndefined();
  });
});
