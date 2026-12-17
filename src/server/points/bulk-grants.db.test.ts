import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { bulkGrantPoints, readBulkGrantPreview } from "./bulk-grants";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const setup = async (enabled = true) => {
  const { orgId, scope } = newOrg();
  if (enabled)
    await pool.query("insert into points_settings (org_id, enabled) values ($1, true)", [orgId]);
  return { orgId, scope, caller: randomUUID() };
};
const callerMember = async (orgId: string, sub: string) =>
  (
    await pool.query(
      "insert into members (org_id, sub, email, display_name) values ($1, $2, $3, 'Admin') returning id",
      [orgId, sub, `${sub}@simap.example`],
    )
  ).rows[0].id as string;
const input = (memberIds: string[] | "all", amount = 10, requestId = randomUUID()) => ({
  target: memberIds === "all" ? ({ kind: "all" } as const) : { kind: "ids" as const, memberIds },
  amount,
  reason: "Happy holidays",
  requestId,
});
const count = async (orgId: string, table: string, where = "true") =>
  (
    await pool.query(`select count(*)::int as n from ${table} where org_id = $1 and ${where}`, [
      orgId,
    ])
  ).rows[0].n as number;
const counts = async (orgId: string) => [
  await count(orgId, "points_ledger"),
  await count(orgId, "audit_log", "action = 'points.grant'"),
  await count(orgId, "notifications"),
];
const setMember = (id: string, set: string) =>
  pool.query(`update members set ${set} where id = $1`, [id]);

describe("bulkGrantPoints (db)", () => {
  it("3 recipients: one ledger, audit and notification row each, in one transaction", async () => {
    const s = await setup();
    const ids = [await addMember(pool, s.orgId), await addMember(pool, s.orgId)];
    ids.push(await addMember(pool, s.orgId));
    const inp = { ...input(ids, 20), reason: "Cảm ơn".normalize("NFC") };
    const r = await bulkGrantPoints(pool, s.scope, { sub: s.caller }, inp);
    expect(r).toEqual({ ok: true, value: { granted: 3, skipped: [] } });
    const l = (await pool.query("select * from points_ledger where org_id = $1", [s.orgId])).rows;
    expect(l).toHaveLength(3);
    for (const row of l) {
      expect(row).toMatchObject({
        source: "grant",
        ref: inp.requestId,
        actor: s.caller,
        amount: 20,
        reason: "Cảm ơn",
      });
    }
    const a = (await pool.query("select * from audit_log where org_id = $1", [s.orgId])).rows;
    expect(a).toHaveLength(3);
    for (const row of a) {
      const led = l.find((x) => x.id === row.entity_id);
      expect(row).toMatchObject({
        actor_sub: s.caller,
        action: "points.grant",
        entity: "points_ledger",
        meta: { memberId: led.member_id, amount: 20, bulkRequestId: inp.requestId },
      });
      expect(JSON.stringify(row.meta)).not.toContain("Cảm");
    }
    const n = (await pool.query("select * from notifications where org_id = $1", [s.orgId])).rows;
    expect(n).toHaveLength(3);
    for (const row of n) {
      const led = l.find((x) => x.id === row.entity_id);
      expect(row).toMatchObject({
        member_id: led.member_id,
        kind: "points_granted",
        payload: { amount: 20, excerpt: "Cảm ơn" },
      });
    }
  });

  it("a failure at pg_notify rolls back ledger, audit and notification rows", async () => {
    const s = await setup();
    const ids = [await addMember(pool, s.orgId), await addMember(pool, s.orgId)];
    const failing = {
      connect: async () => {
        const client = await pool.connect();
        return {
          query: (text: string, values?: unknown[]) => {
            if (text.includes("pg_notify")) throw new Error("boom");
            return client.query(text, values);
          },
          release: () => client.release(),
        };
      },
    };
    await expect(
      bulkGrantPoints(failing as never, s.scope, { sub: s.caller }, input(ids)),
    ).rejects.toThrow("boom");
    expect(await counts(s.orgId)).toEqual([0, 0, 0]);
  });

  it("memberIds: skip codes for self, deactivated, left, removal-pending, unknown and other-org ids; the rest granted; other org untouched", async () => {
    const s = await setup();
    const other = await setup();
    const me = await callerMember(s.orgId, s.caller);
    const ok = await addMember(pool, s.orgId);
    const off = await addMember(pool, s.orgId);
    const left = await addMember(pool, s.orgId);
    const rem = await addMember(pool, s.orgId);
    const foreign = await addMember(pool, other.orgId);
    const ghost = randomUUID();
    await setMember(off, "status = 'deactivated'");
    await setMember(left, "left_org_at = now()");
    await setMember(rem, "removal_requested_at = now()");
    const r = await bulkGrantPoints(
      pool,
      s.scope,
      { sub: s.caller },
      input([me, ok, off, left, rem, foreign, ghost]),
    );
    expect(r).toEqual({
      ok: true,
      value: {
        granted: 1,
        skipped: [
          { id: me, code: "self_grant" },
          { id: off, code: "inactive" },
          { id: left, code: "inactive" },
          { id: rem, code: "inactive" },
          { id: foreign, code: "not_found" },
          { id: ghost, code: "not_found" },
        ],
      },
    });
    expect(await counts(s.orgId)).toEqual([1, 1, 1]);
    expect(await counts(other.orgId)).toEqual([0, 0, 0]);
  });

  it("all: every active member except the caller; deactivated, left, removal-pending, other-org members and a pending invitation get nothing", async () => {
    const s = await setup();
    const other = await setup();
    await callerMember(s.orgId, s.caller);
    const a = await addMember(pool, s.orgId);
    const mgr = await addMember(pool, s.orgId);
    const adm = await addMember(pool, s.orgId);
    await setMember(mgr, "tier = 'manager'");
    await setMember(adm, "tier = 'admin'");
    for (const set of [
      "status = 'deactivated'",
      "left_org_at = now()",
      "removal_requested_at = now()",
    ]) {
      await setMember(await addMember(pool, s.orgId), set);
    }
    await addMember(pool, other.orgId);
    await pool.query(
      "insert into invitations (org_id, email, role, invited_by_sub) values ($1, 'new@simap.example', 'simap:user', $2)",
      [s.orgId, s.caller],
    );
    const r = await bulkGrantPoints(pool, s.scope, { sub: s.caller }, input("all"));
    expect(r).toEqual({ ok: true, value: { granted: 3, skipped: [] } });
    const got = (
      await pool.query("select member_id from points_ledger where org_id = $1", [s.orgId])
    ).rows.map((x) => x.member_id);
    expect(got.sort()).toEqual([a, mgr, adm].sort());
    expect(await counts(s.orgId)).toEqual([3, 3, 3]);
    expect(await counts(other.orgId)).toEqual([0, 0, 0]);
  });

  it("all with a super-admin caller (no member row) grants everyone and notifies them", async () => {
    const s = await setup();
    await addMember(pool, s.orgId);
    await addMember(pool, s.orgId);
    const r = await bulkGrantPoints(pool, s.scope, { sub: s.caller }, input("all"));
    expect(r).toEqual({ ok: true, value: { granted: 2, skipped: [] } });
    expect(await counts(s.orgId)).toEqual([2, 2, 2]);
  });

  it("all in an org whose only active member is the caller -> granted 0, skipped []", async () => {
    const s = await setup();
    await callerMember(s.orgId, s.caller);
    const r = await bulkGrantPoints(pool, s.scope, { sub: s.caller }, input("all"));
    expect(r).toEqual({ ok: true, value: { granted: 0, skipped: [] } });
    expect(await counts(s.orgId)).toEqual([0, 0, 0]);
  });

  it("re-send: same report, 0 new rows; partial replay writes only new members", async () => {
    const s = await setup();
    const a = await addMember(pool, s.orgId);
    const b = await addMember(pool, s.orgId);
    const first = input([a]);
    expect(await bulkGrantPoints(pool, s.scope, { sub: s.caller }, first)).toEqual({
      ok: true,
      value: { granted: 1, skipped: [] },
    });
    expect(await bulkGrantPoints(pool, s.scope, { sub: s.caller }, first)).toEqual({
      ok: true,
      value: { granted: 1, skipped: [] },
    });
    expect(await counts(s.orgId)).toEqual([1, 1, 1]);
    const both = { ...first, target: { kind: "ids" as const, memberIds: [a, b] } };
    expect(await bulkGrantPoints(pool, s.scope, { sub: s.caller }, both)).toEqual({
      ok: true,
      value: { granted: 2, skipped: [] },
    });
    expect(await counts(s.orgId)).toEqual([2, 2, 2]);
  });

  it("same request id by another Admin -> those members skipped not_allowed, nothing written for them", async () => {
    const s = await setup();
    const a = await addMember(pool, s.orgId);
    const inp = input([a]);
    await bulkGrantPoints(pool, s.scope, { sub: s.caller }, inp);
    const r = await bulkGrantPoints(pool, s.scope, { sub: randomUUID() }, inp);
    expect(r).toEqual({
      ok: true,
      value: { granted: 0, skipped: [{ id: a, code: "not_allowed" }] },
    });
    expect(await counts(s.orgId)).toEqual([1, 1, 1]);
  });

  it("amount above adminGrantCap -> 422 grant_limit per_grant, nothing written; points off -> 409, nothing written", async () => {
    const s = await setup();
    const a = await addMember(pool, s.orgId);
    const r = await bulkGrantPoints(pool, s.scope, { sub: s.caller }, input([a], 501));
    expect(r).toEqual({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "per_grant",
      cap: 500,
      remaining: null,
    });
    expect(await counts(s.orgId)).toEqual([0, 0, 0]);
    const off = await setup(false);
    const b = await addMember(pool, off.orgId);
    expect(await bulkGrantPoints(pool, off.scope, { sub: off.caller }, input([b]))).toEqual({
      ok: false,
      status: 409,
      code: "points_off",
    });
    expect(await counts(off.orgId)).toEqual([0, 0, 0]);
  });

  it("all with 1,000 members -> granted 1000, 1000 rows in each table", async () => {
    const s = await setup();
    await pool.query(
      `insert into members (org_id, sub, email, display_name)
       select $1, gen_random_uuid(), 'bulk-' || g || '@simap.example', 'Bulk ' || g from generate_series(1, 1000) g`,
      [s.orgId],
    );
    const t0 = Date.now();
    const r = await bulkGrantPoints(pool, s.scope, { sub: s.caller }, input("all"));
    console.log(`bulk grant of 1000 members: ${Date.now() - t0} ms`);
    expect(r).toEqual({ ok: true, value: { granted: 1000, skipped: [] } });
    expect(await counts(s.orgId)).toEqual([1000, 1000, 1000]);
  });
});

describe("readBulkGrantPreview (db)", () => {
  it("recipients excludes caller, inactive and other-org; ownMemberId = caller row / null; points off -> 409", async () => {
    const s = await setup();
    const other = await setup();
    const me = await callerMember(s.orgId, s.caller);
    await addMember(pool, s.orgId);
    await addMember(pool, s.orgId);
    await setMember(await addMember(pool, s.orgId), "status = 'deactivated'");
    await setMember(await addMember(pool, s.orgId), "left_org_at = now()");
    await setMember(await addMember(pool, s.orgId), "removal_requested_at = now()");
    await addMember(pool, other.orgId);
    expect(await readBulkGrantPreview(pool, s.scope, s.caller)).toEqual({
      ok: true,
      value: { recipients: 2, ownMemberId: me },
    });
    expect(await readBulkGrantPreview(pool, s.scope, randomUUID())).toEqual({
      ok: true,
      value: { recipients: 3, ownMemberId: null },
    });
    const off = await setup(false);
    expect(await readBulkGrantPreview(pool, off.scope, off.caller)).toEqual({
      ok: false,
      status: 409,
      code: "points_off",
    });
  });
});
