import "server-only";
import { getPool } from "@/server/db/pool";
import { orgQuery } from "@/server/http/org-scope";
import type { MemberGate } from "@/server/http/with-auth";

type PoolLike = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * SIM-005 deny list and the SIM-271 maintenance switch: one query per request (two indexed lookups), nothing cached.
 * Scalar subqueries always give one row, so a missing member or settings row never skips the other check. A missing
 * member row is `active` (the first visit creates it in /api/me); a missing settings row is maintenance off.
 * `deactivated` wins over `maintenance`; who maintenance refuses is withAuth's decision. A throw is a fail-closed 503.
 */
export function createMemberGate(getPoolFn: () => PoolLike | null): MemberGate {
  return async (scope, sub) => {
    const pool = getPoolFn();
    if (!pool) throw new Error("db_unavailable");
    const { rows } = await orgQuery<{ status: string | null; maintenance: boolean | null }>(
      pool,
      scope,
      `select (select status from members where org_id = $1 and sub = $2) as status,
              (select maintenance_enabled from org_settings where org_id = $1) as maintenance`,
      [sub],
    );
    if (rows[0]?.status === "deactivated") return "deactivated";
    return rows[0]?.maintenance === true ? "maintenance" : "active";
  };
}

export const dbMemberGate: MemberGate = createMemberGate(getPool);
