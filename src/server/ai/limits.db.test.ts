import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { checkAiGenerate, takeAiCall } from "./limits";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const seedCalls = (orgId: string, op: string, n: number, agoS = 0) =>
  pool.query(
    `insert into ai_call_log (org_id, op, created_at)
     select $1, $2, now() - make_interval(secs => $3::float8 + g) from generate_series(1, $4) g`,
    [orgId, op, agoS, n],
  );
const seedRuns = (orgId: string, step: string, n: number, agoS = 0) =>
  pool.query(
    `insert into ai_layout_runs (org_id, room_id, actor_sub, step, prompt, provider, model, outcome, summary, reason, created_at)
     select $1, gen_random_uuid(), gen_random_uuid(), $2, 'a room', 'anthropic', 'm', 'ok',
       case when $2 = 'layout' then 's' end, null, now() - make_interval(secs => $3::float8 + g)
     from generate_series(1, $4) g`,
    [orgId, step, agoS, n],
  );
const seedLeases = (orgId: string, n: number, expiresInS: number) =>
  pool.query(
    `insert into ai_layout_leases (org_id, room_id, lease_id, actor_sub, started_at, expires_at)
     select $1, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(),
       now() - interval '200 seconds', now() + make_interval(secs => $3::float8) from generate_series(1, $2)`,
    [orgId, n, expiresInS],
  );
const rowsOf = async (orgId: string, op?: string) =>
  (
    await pool.query(
      "select count(*)::int as n from ai_call_log where org_id = $1 and ($2::text is null or op = $2)",
      [orgId, op ?? null],
    )
  ).rows[0].n as number;

describe("takeAiCall (D201)", () => {
  it("10 probe calls pass, the 11th is refused with 1 <= Retry-After <= 60 and writes no row", async () => {
    const { orgId, scope } = newOrg();
    for (let i = 0; i < 10; i++) {
      expect(await takeAiCall(pool, scope, i % 2 ? "test" : "models")).toEqual({ ok: true });
    }
    const r = await takeAiCall(pool, scope, "models");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.retryAfterS).toBeGreaterThanOrEqual(1);
      expect(r.retryAfterS).toBeLessThanOrEqual(60);
    }
    expect(await rowsOf(orgId)).toBe(10);
  });

  it("rows older than the window do not count", async () => {
    const { scope, orgId } = newOrg();
    await seedCalls(orgId, "models", 10, 61);
    expect(await takeAiCall(pool, scope, "models")).toEqual({ ok: true });
    await seedCalls(orgId, "models", 9, 0); // 9 recent + the one just taken = 10
    expect((await takeAiCall(pool, scope, "test")).ok).toBe(false);
  });

  it("30 size calls pass, the 31st is refused; probe rows do not count for size and size rows not for probe", async () => {
    const { scope, orgId } = newOrg();
    await seedCalls(orgId, "models", 10, 0);
    await seedCalls(orgId, "size", 29, 0);
    expect(await takeAiCall(pool, scope, "size")).toEqual({ ok: true });
    const r = await takeAiCall(pool, scope, "size");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.retryAfterS).toBeLessThanOrEqual(3600);
    const o2 = newOrg();
    await seedCalls(o2.orgId, "size", 30, 0);
    expect(await takeAiCall(pool, o2.scope, "models")).toEqual({ ok: true });
  });

  it("org A at the limit, org B still allowed", async () => {
    const a = newOrg();
    const b = newOrg();
    await seedCalls(a.orgId, "models", 10, 0);
    await seedCalls(a.orgId, "size", 30, 0);
    expect((await takeAiCall(pool, a.scope, "test")).ok).toBe(false);
    expect((await takeAiCall(pool, a.scope, "size")).ok).toBe(false);
    expect(await takeAiCall(pool, b.scope, "test")).toEqual({ ok: true });
    expect(await takeAiCall(pool, b.scope, "size")).toEqual({ ok: true });
  });

  it("12 parallel calls on one org: exactly 10 succeed", async () => {
    const { scope, orgId } = newOrg();
    try {
      const got = await Promise.all(
        Array.from({ length: 12 }, () => takeAiCall(pool, scope, "models")),
      );
      expect(got.filter((g) => g.ok)).toHaveLength(10);
      expect(await rowsOf(orgId)).toBe(10);
    } finally {
      await pool.query("delete from ai_call_log where org_id = $1", [orgId]);
    }
  });

  it("an accepted insert purges this org's rows older than 1 day, not another org's", async () => {
    const a = newOrg();
    const b = newOrg();
    try {
      await seedCalls(a.orgId, "size", 3, 90_000);
      await seedCalls(b.orgId, "size", 3, 90_000);
      expect(await takeAiCall(pool, a.scope, "size")).toEqual({ ok: true });
      expect(await rowsOf(a.orgId)).toBe(1);
      expect(await rowsOf(b.orgId)).toBe(3);
    } finally {
      await pool.query("delete from ai_call_log where org_id in ($1, $2)", [a.orgId, b.orgId]);
    }
  });
});

describe("checkAiGenerate (D201)", () => {
  it("50 layout runs in 24 h refuse; size rows, rows older than 24 h and other orgs' rows are ignored", async () => {
    const { scope, orgId } = newOrg();
    const other = newOrg();
    await seedRuns(orgId, "layout", 49, 0);
    await seedRuns(orgId, "size", 20, 0);
    await seedRuns(orgId, "layout", 5, 90_000);
    await seedRuns(other.orgId, "layout", 60, 0);
    expect(await checkAiGenerate(pool, scope)).toEqual({ ok: true });
    await seedRuns(orgId, "layout", 1, 3600); // the oldest counted row: 3601 s old
    const r = await checkAiGenerate(pool, scope);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Math.abs(r.retryAfterS - (86_400 - 3601))).toBeLessThanOrEqual(2);
    expect(await checkAiGenerate(pool, other.scope)).toMatchObject({ ok: false });
    expect(await checkAiGenerate(pool, newOrg().scope)).toEqual({ ok: true });
  });

  it("2 live leases refuse with Retry-After <= 90; an expired lease and other orgs' leases do not count", async () => {
    const { scope, orgId } = newOrg();
    const other = newOrg();
    await seedLeases(orgId, 1, 30);
    await seedLeases(orgId, 3, -5); // expired
    await seedLeases(other.orgId, 5, 60);
    expect(await checkAiGenerate(pool, scope)).toEqual({ ok: true });
    await seedLeases(orgId, 1, 50);
    const r = await checkAiGenerate(pool, scope);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.retryAfterS).toBeGreaterThanOrEqual(1);
      expect(r.retryAfterS).toBeLessThanOrEqual(31);
    }
  });
});
