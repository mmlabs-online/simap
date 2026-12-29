import "server-only";
import { retentionCutoff } from "@/lib/notifications/build";
import { NOTIFICATION_LIMITS, type NotificationEvent } from "@/lib/notifications/types";
import { buildMemberSignal, MEMBER_EVENTS_CHANNEL } from "@/lib/realtime/signal";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** D93: one `pg_notify` per member (ids and kind only; delivered on commit, dropped on rollback). */
export async function signalMembers(
  c: Db,
  scope: OrgScope,
  memberIds: readonly string[],
): Promise<void> {
  if (memberIds.length === 0) return;
  await orgQuery(
    c,
    scope,
    `select pg_notify($2, x) from (select $1::uuid as org_id) o cross join unnest($3::text[]) x
     where o.org_id = $1::uuid`,
    [
      MEMBER_EVENTS_CHANNEL,
      memberIds.map((m) => buildMemberSignal(scope.orgId, m, "notification")),
    ],
  );
}

/**
 * NTF-01: call last inside the domain write's transaction (after the audit rows). One row per event; rows whose
 * recipient is the actor (same `sub`) are dropped, so a member's own action notifies nobody, while an actor with no
 * member row (portal Admin, D86 super-admin) notifies every affected member. Recipients are joined through `members`
 * of the scope org (R6). Then deletes the recipients' expired rows (bounded, no cron) and sends one `pg_notify` per
 * distinct recipient (D93: ids and kind only; delivered on commit, dropped on rollback). Takes no room, seat or member
 * lock, so the lock order in rooms.ts is unchanged. Returns the number of rows written.
 */
export async function writeNotifications(
  c: Db,
  scope: OrgScope,
  actorSub: string,
  events: readonly NotificationEvent[],
  now: Date = new Date(),
): Promise<number> {
  if (events.length === 0) return 0;
  const { rows } = await orgQuery<{ member_id: string }>(
    c,
    scope,
    `insert into notifications (org_id, member_id, kind, entity_type, entity_id, payload, created_at)
     select o.org_id, m.id, e.kind, e.entity_type, e.entity_id, e.payload, $3::timestamptz
     from (select $1::uuid as org_id) o
     cross join unnest($4::uuid[], $5::text[], $6::text[], $7::uuid[], $8::jsonb[])
       as e(member_id, kind, entity_type, entity_id, payload)
     join members m on m.org_id = o.org_id and m.id = e.member_id
     where o.org_id = $1::uuid and m.sub <> $2::uuid
     returning member_id`,
    [
      actorSub,
      now.toISOString(),
      events.map((e) => e.memberId),
      events.map((e) => e.kind),
      events.map((e) => e.entityType),
      events.map((e) => e.entityId),
      events.map((e) => JSON.stringify(e.payload)),
    ],
  );
  if (rows.length === 0) return 0;
  const recipients = [...new Set(rows.map((r) => r.member_id))];
  // `materialized`: a subquery in `in (…)` can be rescanned and delete past the limit (BUG-042).
  await orgQuery(
    c,
    scope,
    `with doomed as materialized (
       select id from notifications
       where org_id = $1 and member_id = any($2::uuid[]) and created_at <= $3::timestamptz
       order by created_at, id limit ${NOTIFICATION_LIMITS.cleanupBatch} for update skip locked)
     delete from notifications where org_id = $1 and id in (select id from doomed)`,
    [recipients, retentionCutoff(now).toISOString()],
  );
  await signalMembers(c, scope, recipients);
  return rows.length;
}
