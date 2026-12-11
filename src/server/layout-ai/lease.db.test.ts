import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { acquireLease, releaseLease, renewLease } from "./lease";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const SUB = randomUUID();
const expire = (orgId: string, roomId: string) =>
  pool.query(
    `update ai_layout_leases set started_at = now() - interval '2 seconds',
       expires_at = now() - interval '1 second' where org_id = $1 and room_id = $2`,
    [orgId, roomId],
  );
const count = async (orgId: string) =>
  (await pool.query("select count(*)::int as n from ai_layout_leases where org_id = $1", [orgId]))
    .rows[0].n as number;

describe("ai layout lease (D114)", () => {
  it("acquire returns a lease id; a second acquire returns null while it is live", async () => {
    const { scope } = newOrg();
    const room = randomUUID();
    const a = await acquireLease(pool, scope, room, SUB);
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(await acquireLease(pool, scope, room, SUB)).toBeNull();
    expect(await acquireLease(pool, scope, randomUUID(), SUB)).not.toBeNull();
  });

  it("two clients acquiring at once: exactly one wins", async () => {
    const { scope } = newOrg();
    const room = randomUUID();
    const got = await Promise.all(
      Array.from({ length: 4 }, () => acquireLease(pool, scope, room, SUB)),
    );
    expect(got.filter((g) => g !== null)).toHaveLength(1);
  });

  it("an expired lease is taken over; a late release with the old id leaves the new lease", async () => {
    const { orgId, scope } = newOrg();
    const room = randomUUID();
    const old = (await acquireLease(pool, scope, room, SUB))!;
    await expire(orgId, room);
    const fresh = (await acquireLease(pool, scope, room, SUB))!;
    expect(fresh).not.toBe(old);
    await releaseLease(pool, scope, room, old);
    expect(await count(orgId)).toBe(1);
    expect(await acquireLease(pool, scope, room, SUB)).toBeNull();
    await releaseLease(pool, scope, room, fresh);
    expect(await count(orgId)).toBe(0);
  });

  it("renew extends a live lease; it fails after expiry and for a wrong lease id", async () => {
    const { orgId, scope } = newOrg();
    const room = randomUUID();
    const id = (await acquireLease(pool, scope, room, SUB, 5))!;
    expect(await renewLease(pool, scope, room, id, 90)).toBe(true);
    const secs = (
      await pool.query(
        "select extract(epoch from expires_at - now())::int as s from ai_layout_leases where org_id = $1",
        [orgId],
      )
    ).rows[0].s;
    expect(secs).toBeGreaterThan(60);
    expect(await renewLease(pool, scope, room, randomUUID())).toBe(false);
    await expire(orgId, room);
    expect(await renewLease(pool, scope, room, id)).toBe(false);
  });

  it("another org cannot hold, renew or release this org's lease", async () => {
    const a = newOrg();
    const b = newOrg();
    const room = randomUUID();
    const id = (await acquireLease(pool, a.scope, room, SUB))!;
    expect(await acquireLease(pool, b.scope, room, SUB)).not.toBeNull();
    await releaseLease(pool, b.scope, room, id);
    expect(await count(a.orgId)).toBe(1);
    expect(await renewLease(pool, b.scope, room, id)).toBe(false);
  });
});
