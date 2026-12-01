import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

/** True when the room exists in the caller's org (R6); another org's room looks like a missing one. */
export async function roomInOrg(
  db: { query(text: string, values: unknown[]): Promise<{ rows: unknown[] }> },
  scope: OrgScope,
  roomId: string,
): Promise<boolean> {
  const { rows } = await orgQuery(db, scope, "select 1 from rooms where org_id = $1 and id = $2", [
    roomId,
  ]);
  return rows.length > 0;
}
