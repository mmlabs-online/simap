import { randomUUID } from "node:crypto";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertTestDb, newOrg, testEmail, testPool } from "@/test/db/fixtures";
import { createMemberGate } from "./gate";

let pool: pg.Pool;

beforeAll(async () => {
  pool = testPool();
  await assertTestDb(pool);
});
afterAll(async () => {
  await pool.end();
});

const gate = createMemberGate(() => pool);

const member = async (orgId: string, status: "active" | "deactivated" | null) => {
  const sub = randomUUID();
  if (status !== null) {
    await pool.query(
      "insert into members (org_id, sub, email, display_name, status) values ($1, $2, $3, 'Test Member', $4)",
      [orgId, sub, testEmail(), status],
    );
  }
  return sub;
};
const settings = async (orgId: string, on: boolean | null) => {
  if (on !== null) {
    await pool.query("insert into org_settings (org_id, maintenance_enabled) values ($1, $2)", [
      orgId,
      on,
    ]);
  }
};

describe("member gate SQL (SIM-271)", () => {
  it("member row x settings row, present and missing, switch on and off", async () => {
    for (const status of ["active", "deactivated", null] as const) {
      for (const on of [true, false, null]) {
        const { orgId, scope } = newOrg();
        const sub = await member(orgId, status);
        await settings(orgId, on);
        const want = status === "deactivated" ? "deactivated" : on ? "maintenance" : "active";
        expect(await gate(scope, sub), `${status} / ${on}`).toBe(want);
      }
    }
  });

  it("two orgs: the switch and the member row of one org do not reach the other", async () => {
    const A = newOrg();
    const B = newOrg();
    const sub = await member(A.orgId, "deactivated");
    await settings(A.orgId, true);
    await settings(B.orgId, false);
    expect(await gate(B.scope, sub)).toBe("active");
    expect(await gate(B.scope, randomUUID())).toBe("active");
    expect(await gate(A.scope, randomUUID())).toBe("maintenance");
  });
});
