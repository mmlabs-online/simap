import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMember, assertTestDb, newOrg, testPool } from "@/test/db/fixtures";
import { findLedgerRowByKey, insertLedgerRow } from "./ledger";

let pool: pg.Pool;
beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

describe("insertLedgerRow (db)", () => {
  it("returns the row with the trigger's earn_month; same key again -> inserted:false; second reversal -> inserted:false and no key row", async () => {
    const { orgId, scope } = newOrg();
    const member = await addMember(pool, orgId);
    const actor = randomUUID();
    const g = await insertLedgerRow(pool, scope, {
      memberId: member,
      amount: 20,
      source: "grant",
      ref: "r1",
      reason: "ok",
      actor,
    });
    expect(g.inserted).toBe(true);
    if (!g.inserted) return;
    expect(g.row).toMatchObject({ amount: 20, source: "grant", actor, reverses: null });
    expect(g.row.earn_month).toMatch(/^\d{4}-\d\d-01$/);
    const again = await insertLedgerRow(pool, scope, {
      memberId: member,
      amount: 20,
      source: "grant",
      ref: "r1",
      reason: "other",
      actor,
    });
    expect(again).toEqual({ inserted: false });
    const rev = (ref: string) =>
      insertLedgerRow(pool, scope, {
        memberId: member,
        amount: -20,
        source: "reversal",
        ref,
        reason: "undo",
        actor,
        reverses: g.row.id,
      });
    expect((await rev("a")).inserted).toBe(true);
    expect(await rev("b")).toEqual({ inserted: false });
    expect(await findLedgerRowByKey(pool, scope, member, "reversal", "b")).toBeNull();
    expect((await findLedgerRowByKey(pool, scope, member, "reversal", "a"))?.reverses).toBe(
      g.row.id,
    );
  });

  it("createdAt sets created_at and so the UTC+7 earn_month; without it created_at is now()", async () => {
    const { orgId, scope } = newOrg();
    const member = await addMember(pool, orgId);
    const r = await insertLedgerRow(pool, scope, {
      memberId: member,
      amount: 5,
      source: "checkin_early",
      ref: "2026-12-01",
      reason: null,
      actor: "system",
      createdAt: "2026-11-30T17:00:00.000Z",
    });
    expect(r.inserted && r.row.earn_month).toBe("2026-12-01");
    const { rows } = await pool.query("select created_at from points_ledger where org_id = $1", [
      orgId,
    ]);
    expect(rows[0].created_at.toISOString()).toBe("2026-11-30T17:00:00.000Z");
  });

  it("never takes created_at from the caller and is scoped by org", async () => {
    const a = newOrg();
    const b = newOrg();
    const member = await addMember(pool, a.orgId);
    await insertLedgerRow(pool, a.scope, {
      memberId: member,
      amount: 5,
      source: "grant",
      ref: "x",
      reason: "ok",
      actor: "system",
    });
    expect(await findLedgerRowByKey(pool, b.scope, member, "grant", "x")).toBeNull();
    const { rows } = await pool.query(
      "select created_at > now() - interval '1 minute' as fresh from points_ledger where org_id = $1",
      [a.orgId],
    );
    expect(rows[0].fresh).toBe(true);
    // a member of another org cannot be written to (composite fkey)
    await expect(
      insertLedgerRow(pool, b.scope, {
        memberId: member,
        amount: 5,
        source: "grant",
        ref: "y",
        reason: "ok",
        actor: "system",
      }),
    ).rejects.toMatchObject({ code: "23503" });
  });
});
