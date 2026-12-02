import "server-only";
import type { PushSubscriptionInput } from "@/lib/validate/push";
import { withTx } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import type { Db } from "@/server/members/members";

/** A member keeps at most this many subscriptions; the oldest is evicted first (A3). */
export const MAX_SUBSCRIPTIONS_PER_MEMBER = 10;

export type PushResult = { ok: true } | { ok: false; status: 422; code: "not_allowed" };

const notAllowed = { ok: false, status: 422, code: "not_allowed" } as const;

/** Stores or updates the caller's subscription. The member comes from the token's `sub`, never from the client. */
export function subscribeOwn(
  db: Db,
  scope: OrgScope,
  sub: string,
  input: PushSubscriptionInput,
): Promise<PushResult> {
  return withTx(db, async (c): Promise<PushResult> => {
    const { rows } = await orgQuery<{ id: string; status: string; left_org_at: string | null }>(
      c,
      scope,
      "select id, status, left_org_at from members where org_id = $1 and sub = $2 for no key update",
      [sub],
    );
    const me = rows[0];
    if (!me || me.status !== "active" || me.left_org_at !== null) return notAllowed;
    // The endpoint key is global (A1): a subscribe for an endpoint held by another member or org moves the row.
    await c.query(
      `insert into push_subscriptions (org_id, member_id, endpoint, p256dh, auth, user_agent)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (endpoint) do update set
         org_id = excluded.org_id, member_id = excluded.member_id,
         p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent,
         created_at = case when (push_subscriptions.org_id, push_subscriptions.member_id)
                                = (excluded.org_id, excluded.member_id)
                           then push_subscriptions.created_at else now() end,
         last_success_at = case when (push_subscriptions.org_id, push_subscriptions.member_id)
                                     = (excluded.org_id, excluded.member_id)
                                then push_subscriptions.last_success_at else null end`,
      [scope.orgId, me.id, input.endpoint, input.p256dh, input.auth, input.userAgent],
    );
    await orgQuery(
      c,
      scope,
      `delete from push_subscriptions where org_id = $1 and id in (
         select id from push_subscriptions where org_id = $1 and member_id = $2
         order by created_at desc, id desc offset ${MAX_SUBSCRIPTIONS_PER_MEMBER})`,
      [me.id],
    );
    return { ok: true };
  });
}

/** Deletes the caller's own row for this endpoint. Idempotent: an absent row is still ok. */
export function unsubscribeOwn(
  db: Db,
  scope: OrgScope,
  sub: string,
  endpoint: string,
): Promise<PushResult> {
  return withTx(db, async (c): Promise<PushResult> => {
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      "select id from members where org_id = $1 and sub = $2",
      [sub],
    );
    const me = rows[0];
    if (!me) return notAllowed;
    await orgQuery(
      c,
      scope,
      "delete from push_subscriptions where org_id = $1 and member_id = $2 and endpoint = $3",
      [me.id, endpoint],
    );
    return { ok: true };
  });
}
