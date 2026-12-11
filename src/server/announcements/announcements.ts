import "server-only";
import { encodeCursor } from "@/lib/audit/cursor";
import type {
  AdminAnnouncement,
  AnnouncementHistoryPage,
  AnnouncementHistoryQuery,
  MemberAnnouncement,
} from "@/lib/announcements/types";
import type { AnnouncementPublishInput } from "@/lib/validate/announcement";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

const TS = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;

type Row = {
  id: string;
  title: string;
  version_label: string | null;
  body: string;
  published_by: string;
  published_at: string;
  withdrawn_at: string | null;
  display_name: string | null;
  is_current: boolean;
  closed_count: number;
};

const SELECT_ADMIN = `
  select a.id, a.title, a.version_label, a.body, a.published_by,
    to_char(a.published_at at time zone 'UTC', ${TS}) as published_at,
    to_char(a.withdrawn_at at time zone 'UTC', ${TS}) as withdrawn_at,
    m.display_name,
    (a.withdrawn_at is null and a.id = (
      select l.id from announcements l where l.org_id = a.org_id
      order by l.published_at desc, l.id desc limit 1)) as is_current,
    (select count(*)::int from announcement_dismissals d
      where d.org_id = a.org_id and d.announcement_id = a.id) as closed_count
  from announcements a
  left join members m on m.org_id = a.org_id and m.sub = a.published_by`;

const toAdmin = (r: Row): AdminAnnouncement => ({
  id: r.id,
  title: r.title,
  versionLabel: r.version_label,
  body: r.body,
  publishedAt: r.published_at,
  publishedBy: { sub: r.published_by, displayName: r.display_name },
  withdrawnAt: r.withdrawn_at,
  current: r.is_current,
  closedCount: r.closed_count,
});

async function readAdmin(db: Db, scope: OrgScope, id: string): Promise<AdminAnnouncement> {
  const { rows } = await orgQuery<Row>(
    db,
    scope,
    `${SELECT_ADMIN} where a.org_id = $1 and a.id = $2`,
    [id],
  );
  if (!rows[0]) throw new Error("announcement not readable");
  return toAdmin(rows[0]);
}

/** Publish and withdraw both run under this lock, so "latest" and `not_current` cannot race. */
async function lockOrg(c: TxClient, scope: OrgScope): Promise<void> {
  await orgQuery(
    c,
    scope,
    `select pg_advisory_xact_lock(hashtextextended('simap.announcements:' || o.org_id::text, 0))
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
  );
}

export type PublishResult =
  | { ok: true; status: 201 | 200; announcement: AdminAnnouncement }
  | { ok: false; status: 409; code: "not_allowed" };

/**
 * NTF-02: an Admin publishes. The request id is unique per org; a repeat by the same sub returns the first result and
 * writes nothing (D168), a repeat by another sub is `not_allowed`. `input` is the validator output.
 */
export async function publishAnnouncement(
  pool: TxPool,
  scope: OrgScope,
  ctx: { sub: string },
  input: AnnouncementPublishInput,
): Promise<PublishResult> {
  return withTx(pool, async (c) => {
    await lockOrg(c, scope);
    const prior = await orgQuery<{ id: string; published_by: string }>(
      c,
      scope,
      `select id, published_by from announcements where org_id = $1 and request_id = $2`,
      [input.requestId],
    );
    if (prior.rows[0]) {
      if (prior.rows[0].published_by !== ctx.sub)
        return { ok: false, status: 409, code: "not_allowed" };
      return { ok: true, status: 200, announcement: await readAdmin(c, scope, prior.rows[0].id) };
    }
    // clock_timestamp() under the lock: publish order is time order (now() is the transaction start).
    const ins = await orgQuery<{ id: string }>(
      c,
      scope,
      `insert into announcements (org_id, request_id, title, version_label, body, published_by, published_at)
       select o.org_id, $2::uuid, $3::text, $4::text, $5::text, $6::uuid, clock_timestamp()
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       returning id`,
      [input.requestId, input.title, input.versionLabel, input.body, ctx.sub],
    );
    const id = ins.rows[0].id;
    await writeAudit(c, scope, {
      actorSub: ctx.sub,
      action: "announcement.publish",
      entity: "announcement",
      entityId: id,
      meta: { id },
    });
    return { ok: true, status: 201, announcement: await readAdmin(c, scope, id) };
  });
}

export type WithdrawResult =
  | { ok: true; status: 200; announcement: AdminAnnouncement }
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "not_current" };

/**
 * NTF-02: withdraw the org's current announcement. Idempotent: an already withdrawn one succeeds and writes nothing.
 * A not withdrawn one that a newer announcement replaced is `not_current`. Every refusal precedes the update.
 */
export async function withdrawAnnouncement(
  pool: TxPool,
  scope: OrgScope,
  ctx: { sub: string },
  id: string,
): Promise<WithdrawResult> {
  return withTx(pool, async (c) => {
    await lockOrg(c, scope);
    const found = await orgQuery<{ withdrawn_at: string | null }>(
      c,
      scope,
      `select withdrawn_at from announcements where org_id = $1 and id = $2 for no key update`,
      [id],
    );
    if (!found.rows[0]) return { ok: false, status: 404, code: "not_found" };
    if (found.rows[0].withdrawn_at === null) {
      const latest = await orgQuery<{ id: string }>(
        c,
        scope,
        `select id from announcements where org_id = $1 order by published_at desc, id desc limit 1`,
      );
      if (latest.rows[0]?.id !== id) return { ok: false, status: 409, code: "not_current" };
      await orgQuery(
        c,
        scope,
        `update announcements set withdrawn_by = $3::uuid, withdrawn_at = clock_timestamp()
         where org_id = $1 and id = $2`,
        [id, ctx.sub],
      );
      await writeAudit(c, scope, {
        actorSub: ctx.sub,
        action: "announcement.withdraw",
        entity: "announcement",
        entityId: id,
        meta: { id },
      });
    }
    return { ok: true, status: 200, announcement: await readAdmin(c, scope, id) };
  });
}

/**
 * NTF-02: the caller closes an announcement, stored per (org, sub, announcement). Idempotent; closing one that is no
 * longer current succeeds. `sub` is the verified token's. Not audited.
 */
export async function closeAnnouncement(
  pool: { query: Db["query"] },
  scope: OrgScope,
  sub: string,
  id: string,
): Promise<{ ok: true } | { ok: false; status: 404; code: "not_found" }> {
  const { rows } = await orgQuery<{ found: boolean }>(
    pool,
    scope,
    `with a as (select id from announcements where org_id = $1 and id = $2),
     ins as (
       insert into announcement_dismissals (org_id, announcement_id, sub)
       select $1::uuid, a.id, $3::uuid from a
       on conflict do nothing
     )
     select exists (select 1 from a) as found`,
    [id, sub],
  );
  return rows[0]?.found ? { ok: true } : { ok: false, status: 404, code: "not_found" };
}

/** The org's latest announcement unless it was withdrawn, with whether `sub` closed it; null when there is none. */
export async function readCurrentAnnouncement(
  db: Db,
  scope: OrgScope,
  sub: string,
): Promise<MemberAnnouncement | null> {
  const { rows } = await orgQuery<{
    id: string;
    title: string;
    version_label: string | null;
    body: string;
    published_at: string;
    withdrawn: boolean;
    closed: boolean;
  }>(
    db,
    scope,
    `select a.id, a.title, a.version_label, a.body,
       to_char(a.published_at at time zone 'UTC', ${TS}) as published_at,
       a.withdrawn_at is not null as withdrawn,
       exists (select 1 from announcement_dismissals d
         where d.org_id = a.org_id and d.announcement_id = a.id and d.sub = $2::uuid) as closed
     from announcements a
     where a.org_id = $1
     order by a.published_at desc, a.id desc
     limit 1`,
    [sub],
  );
  const r = rows[0];
  if (!r || r.withdrawn) return null;
  return {
    id: r.id,
    title: r.title,
    versionLabel: r.version_label,
    body: r.body,
    publishedAt: r.published_at,
    closed: r.closed,
  };
}

/** NTF-02: past announcements, newest first, keyset-paged on (published_at, id), with the closed count. */
export async function listAnnouncementHistory(
  db: Db,
  scope: OrgScope,
  q: AnnouncementHistoryQuery,
): Promise<AnnouncementHistoryPage> {
  const values: unknown[] = [q.limit + 1];
  let after = "";
  if (q.cursor !== undefined) {
    values.push(q.cursor.at, q.cursor.id);
    after = `and (a.published_at, a.id) < ($3::timestamptz, $4::uuid)`;
  }
  const { rows } = await orgQuery<Row>(
    db,
    scope,
    `${SELECT_ADMIN}
     where a.org_id = $1 ${after}
     order by a.published_at desc, a.id desc
     limit $2::int`,
    values,
  );
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > q.limit && last !== undefined
      ? encodeCursor({ at: last.published_at, id: last.id })
      : null;
  return { items: page.map(toAdmin), nextCursor };
}
