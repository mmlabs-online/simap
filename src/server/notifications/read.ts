import "server-only";
import {
  encodeNotificationCursor,
  retentionCutoff,
  toNotificationDto,
  type NotificationRow,
} from "@/lib/notifications/build";
import type { NotificationDto } from "@/lib/notifications/types";
import type { NotificationListQuery } from "@/lib/validate/notifications";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { ISO } from "@/server/requests/requests";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Access = "member" | "super_admin";

export type NotFound = { ok: false; status: 404; code: "not_found" };
export type ListResult = { items: NotificationDto[]; nextCursor: string | null };

const COLUMNS = `id, kind, entity_type, entity_id, payload,
  to_char(read_at at time zone 'UTC', ${ISO}) as read_at,
  to_char(created_at at time zone 'UTC', ${ISO}) as created_at`;

/** The caller's member id from the verified sub; none for the super-admin grant (as chat does). */
export async function myMemberId(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
): Promise<string | null> {
  if (access === "super_admin") return null;
  const { rows } = await orgQuery<{ id: string }>(
    db,
    scope,
    "select id from members where org_id = $1 and sub = $2",
    [sub],
  );
  return rows[0]?.id ?? null;
}

/** NTF-01: the member's own notifications of the last 30 days, newest first, keyset paged. */
export async function listMyNotifications(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  q: NotificationListQuery,
  now: Date = new Date(),
): Promise<ListResult> {
  const me = await myMemberId(db, scope, sub, access);
  if (me === null) return { items: [], nextCursor: null };
  const { rows } = await orgQuery<NotificationRow>(
    db,
    scope,
    `select ${COLUMNS} from notifications
     where org_id = $1 and member_id = $2 and created_at > $3::timestamptz
       and ($4::timestamptz is null or (created_at, id) < ($4::timestamptz, $5::uuid))
     order by created_at desc, id desc limit $6`,
    [
      me,
      retentionCutoff(now).toISOString(),
      q.before?.at ?? null,
      q.before?.id ?? null,
      q.limit + 1,
    ],
  );
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: page.map(toNotificationDto),
    nextCursor:
      rows.length > q.limit && last
        ? encodeNotificationCursor({ at: last.created_at, id: last.id })
        : null,
  };
}

/** Unread total and how many of those are `chat_mention` (D132: the tab counts those through the chat read state). */
export async function countMyUnreadByKind(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  now: Date = new Date(),
): Promise<{ unread: number; chatMention: number }> {
  const me = await myMemberId(db, scope, sub, access);
  if (me === null) return { unread: 0, chatMention: 0 };
  const { rows } = await orgQuery<{ n: number; m: number }>(
    db,
    scope,
    `select count(*)::int as n, (count(*) filter (where kind = 'chat_mention'))::int as m from notifications
     where org_id = $1 and member_id = $2 and read_at is null and created_at > $3::timestamptz`,
    [me, retentionCutoff(now).toISOString()],
  );
  return { unread: rows[0]!.n, chatMention: rows[0]!.m };
}

export async function countMyUnread(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  now: Date = new Date(),
): Promise<number> {
  return (await countMyUnreadByKind(db, scope, sub, access, now)).unread;
}

/** Idempotent: a re-send keeps the first `read_at`. Another member's, another org's or an expired id is not_found. */
export async function markMyNotificationRead(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  id: string,
  now: Date = new Date(),
): Promise<{ ok: true; value: NotificationDto } | NotFound> {
  const me = await myMemberId(db, scope, sub, access);
  if (me === null) return { ok: false, status: 404, code: "not_found" };
  const { rows } = await orgQuery<NotificationRow>(
    db,
    scope,
    `update notifications set read_at = coalesce(read_at, $5::timestamptz)
     where org_id = $1 and member_id = $2 and id = $3::uuid and created_at > $4::timestamptz
     returning ${COLUMNS}`,
    [me, id, retentionCutoff(now).toISOString(), now.toISOString()],
  );
  if (!rows[0]) return { ok: false, status: 404, code: "not_found" };
  return { ok: true, value: toNotificationDto(rows[0]) };
}

/** Sets every own unread, unexpired row read; returns how many (0 on a re-send). */
export async function markAllMyNotificationsRead(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: Access,
  now: Date = new Date(),
): Promise<number> {
  const me = await myMemberId(db, scope, sub, access);
  if (me === null) return 0;
  const { rows } = await orgQuery(
    db,
    scope,
    `update notifications set read_at = $4::timestamptz
     where org_id = $1 and member_id = $2 and read_at is null and created_at > $3::timestamptz
     returning id`,
    [me, retentionCutoff(now).toISOString(), now.toISOString()],
  );
  return rows.length;
}
