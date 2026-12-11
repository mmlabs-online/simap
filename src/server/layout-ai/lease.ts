import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** 60 s per provider call plus margin; a crash frees the room within this time (D114). */
export const LEASE_TTL_S = 90;

/**
 * D114: one live generation per room. One autocommit statement; times come from the database clock.
 * Returns the new lease id, or null while another live lease holds the room. An expired lease is taken over.
 */
export async function acquireLease(
  db: Db,
  scope: OrgScope,
  roomId: string,
  sub: string,
  ttlS: number = LEASE_TTL_S,
): Promise<string | null> {
  const leaseId = crypto.randomUUID();
  const { rows } = await orgQuery<{ lease_id: string }>(
    db,
    scope,
    `insert into ai_layout_leases (org_id, room_id, lease_id, actor_sub, started_at, expires_at)
       select o.org_id, $2::uuid, $3::uuid, $4::uuid, now(), now() + make_interval(secs => $5::int)
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id, room_id) do update set lease_id = excluded.lease_id,
         actor_sub = excluded.actor_sub, started_at = excluded.started_at, expires_at = excluded.expires_at
       where ai_layout_leases.expires_at <= now()
       returning lease_id`,
    [roomId, leaseId, sub, ttlS],
  );
  return rows[0] ? leaseId : null;
}

/** Extends a live lease; false when it expired or was taken over. */
export async function renewLease(
  db: Db,
  scope: OrgScope,
  roomId: string,
  leaseId: string,
  ttlS: number = LEASE_TTL_S,
): Promise<boolean> {
  const { rows } = await orgQuery(
    db,
    scope,
    `update ai_layout_leases set expires_at = now() + make_interval(secs => $4::int)
       where org_id = $1 and room_id = $2 and lease_id = $3 and expires_at > now()
       returning 1`,
    [roomId, leaseId, ttlS],
  );
  return rows.length === 1;
}

/** Best effort: only this lease id is deleted, so a late release never frees a newer holder's lease. */
export async function releaseLease(
  db: Db,
  scope: OrgScope,
  roomId: string,
  leaseId: string,
): Promise<void> {
  try {
    await orgQuery(
      db,
      scope,
      "delete from ai_layout_leases where org_id = $1 and room_id = $2 and lease_id = $3",
      [roomId, leaseId],
    );
  } catch {
    console.error(JSON.stringify({ event: "ai_lease_release_failed" }));
  }
}
