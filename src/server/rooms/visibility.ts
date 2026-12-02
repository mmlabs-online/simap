import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * The one read rule for disabled rooms (ROO-03, D96): a User never sees a disabled room; Manager and Admin do.
 * `alias` is the table name or alias of `rooms` in the query (a fixed identifier, never user input).
 */
export function visibleRoomSql(alias: string, tier: Tier): string {
  return tier === "user" ? `${alias}.disabled_at is null` : "true";
}

/** Dashboard and export count only enabled rooms, for every tier. */
export function COUNTED_ROOM_SQL(alias: string): string {
  return `${alias}.disabled_at is null`;
}

export type VisibleRoom = { id: string; code: string; disabled: boolean };

/** The room if it exists in the org and the tier may see it; otherwise null (the caller answers 404). */
export async function findVisibleRoom(
  db: Query,
  scope: OrgScope,
  tier: Tier,
  id: string,
): Promise<VisibleRoom | null> {
  const { rows } = await orgQuery<{ id: string; code: string; disabled: boolean }>(
    db,
    scope,
    `select r.id, r.code, r.disabled_at is not null as disabled from rooms r
     where r.org_id = $1 and r.id = $2 and ${visibleRoomSql("r", tier)}`,
    [id],
  );
  const r = rows[0];
  return r ? { id: r.id, code: r.code, disabled: r.disabled } : null;
}
