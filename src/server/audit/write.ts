import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: unknown[] }> };

/** SYS-03: call inside the write's transaction. `meta` holds codes, field names and counts only; no secrets. */
export async function writeAudit(
  db: Db,
  scope: OrgScope,
  a: {
    actorSub: string;
    action: string;
    entity: string;
    entityId: string | null;
    meta?: Record<string, unknown>;
  },
): Promise<void> {
  // The select-from-subselect form satisfies orgQuery's org_id = $1 guard; org_id is always the scope org.
  await orgQuery(
    db,
    scope,
    `insert into audit_log (org_id, actor_sub, action, entity, entity_id, meta)
     select o.org_id, $2::uuid, $3::text, $4::text, $5::uuid, $6::jsonb
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    [
      a.actorSub,
      a.action,
      a.entity,
      a.entityId,
      a.meta === undefined ? null : JSON.stringify(a.meta),
    ],
  );
}

/** SYS-03: one audit row per entry in a single statement (same action and actor); no-op on an empty list. */
export async function writeAuditMany(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  action: string,
  entity: string,
  rows: readonly { entityId: string; meta: Record<string, unknown> }[],
): Promise<void> {
  if (rows.length === 0) return;
  await orgQuery(
    db,
    scope,
    `insert into audit_log (org_id, actor_sub, action, entity, entity_id, meta)
     select o.org_id, $2::uuid, $3::text, $4::text, a.entity_id, a.meta
     from (select $1::uuid as org_id) o
     cross join unnest($5::uuid[], $6::jsonb[]) as a(entity_id, meta)
     where o.org_id = $1::uuid`,
    [
      actorSub,
      action,
      entity,
      rows.map((r) => r.entityId),
      rows.map((r) => JSON.stringify(r.meta)),
    ],
  );
}
