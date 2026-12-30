import "server-only";
import { atLeast, type Tier } from "@/lib/auth/tier";
import { decideChatRate, CHAT_LIMITS } from "@/lib/chat/rate";
import type { ChatMention, MentionRange } from "@/lib/chat/mentions";
import type { ChatListResponse, ChatMessageDto } from "@/lib/chat/types";
import type { LookOptions } from "@/lib/character-look/types";
import { characterOfStored } from "@/lib/character-look/resolve";
import { chatMention } from "@/lib/notifications/build";
import type { ChatListQuery } from "@/lib/validate/chat-query";
import { writeAudit } from "@/server/audit/write";
import { readLookOptions } from "@/server/character-options/look-options";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import {
  dropUnsentMentionNotifications,
  readMentionNotificationsUpTo,
} from "@/server/notifications/chat-mention";
import { writeNotifications } from "@/server/notifications/write";
import { notifyRoom } from "@/server/realtime/notify";
import { visibleRoomSql } from "@/server/rooms/visibility";
import { isMuted, readMuteState } from "./mute-state";
import { MESSAGE_COLUMNS, MESSAGE_FROM, windowWhere } from "./sql";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type Db = TxPool & Query;

export type Refusal = {
  ok: false;
  status: 404 | 409 | 422 | 429;
  code:
    | "not_found"
    | "not_allowed"
    | "too_many_messages"
    | "too_many_images"
    | "chat_images_full"
    | "room_disabled"
    | "invalid_mention"
    | "chat_muted"
    | "already_muted"
    | "mute_vote_closed"
    | "mute_vote_recent";
  /** Whole seconds, set with 429. */
  retryAfterS?: number;
};
export type Result<T> = { ok: true; value: T } | Refusal;

export const refusal = (
  status: Refusal["status"],
  code: Refusal["code"],
  retryAfterS?: number,
): Refusal =>
  retryAfterS === undefined
    ? { ok: false, status, code }
    : { ok: false, status, code, retryAfterS };

/** Thrown inside a transaction to roll it back and answer with a domain refusal. */
export class Abort extends Error {
  constructor(readonly refusal: Refusal) {
    super("abort");
  }
}

export async function inTx<T>(pool: Db, fn: (c: TxClient) => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await withTx(pool, fn) };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    throw err;
  }
}

export type MessageRow = {
  id: string;
  author_id: string;
  display_name: string;
  pixel_look_v2: unknown;
  has_photo: boolean;
  photo_version: number;
  body: string;
  created_at: string;
  deleted: boolean;
  has_seat: boolean;
  mentions: ChatMention[];
  has_image: boolean;
  image_width: number | null;
  image_height: number | null;
};

export const toDto = (r: MessageRow, opts: LookOptions): ChatMessageDto => ({
  id: r.id,
  author: {
    memberId: r.author_id,
    displayName: r.display_name,
    character: characterOfStored({ v2: r.pixel_look_v2, v1: null, seed: r.author_id }, opts),
    hasPhoto: r.has_photo,
    photoVersion: r.photo_version,
    hasSeat: r.has_seat,
  },
  createdAt: r.created_at,
  body: r.deleted ? null : r.body,
  deleted: r.deleted,
  mentions: r.deleted ? [] : r.mentions,
  image:
    r.deleted || r.image_width === null || r.image_height === null
      ? null
      : { width: r.image_width, height: r.image_height },
});

/** Per-room advisory xact lock; take it before `nextval` so ids and `del_seq` commit in order per room (A2, A8). */
export async function lockRoom(c: Query, scope: OrgScope, roomId: string): Promise<void> {
  await orgQuery(
    c,
    scope,
    `select pg_advisory_xact_lock(hashtextextended('simap.chat:' || r.id::text, 0))
     from rooms r where r.org_id = $1 and r.id = $2`,
    [roomId],
  );
}

/** Deletes the room's expired messages, at most `cleanupBatch` per post (images go by cascade). */
export async function sweepRoom(
  c: Query,
  scope: OrgScope,
  roomId: string,
  now: Date,
): Promise<void> {
  // `materialized`: a subquery in `in (…)` can be rescanned and delete past the limit (BUG-042).
  await orgQuery(
    c,
    scope,
    `with doomed as materialized (
       select id from chat_message
       where org_id = $1 and room_id = $2 and created_at <= $3::timestamptz - interval '7 days'
       order by id limit ${CHAT_LIMITS.cleanupBatch} for update skip locked)
     delete from chat_message where org_id = $1 and id in (select id from doomed)`,
    [roomId, now.toISOString()],
  );
}

/**
 * PRE-08: post a message. Lock order (rooms.ts): own member row `for no key update` -> room `for share` -> per-room
 * advisory xact lock -> chat rows. Any refusal rolls back, so nothing is written. Posts are not audited (SYS-03).
 */
export function postMessage(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  roomId: string,
  body: string,
  now: Date = new Date(),
  mentions: readonly MentionRange[] = [],
): Promise<Result<ChatMessageDto>> {
  return inTx(db, async (c) => {
    const { rows: me } = await orgQuery<{ id: string; display_name: string }>(
      c,
      scope,
      "select id, display_name from members where org_id = $1 and sub = $2 for no key update",
      [sub],
    );
    const memberId = access === "super_admin" ? null : (me[0]?.id ?? null);
    const { rows: room } = await orgQuery<{ disabled: boolean; code: string }>(
      c,
      scope,
      "select disabled_at is not null as disabled, code from rooms where org_id = $1 and id = $2 for share",
      [roomId],
    );
    if (!room[0]) throw new Abort(refusal(404, "not_found"));
    if (room[0].disabled) throw new Abort(refusal(422, "room_disabled"));
    // Any member of the org posts in any open room, checked in or not, seat or not (D100). No member row (the D86
    // super-admin grant) cannot post.
    if (memberId === null) throw new Abort(refusal(422, "not_allowed"));
    // D275: authoritative. A mute is written under this member's row lock, so it is seen here once committed.
    if (await isMuted(c, scope, sub, now)) throw new Abort(refusal(422, "chat_muted"));
    // D106: every mentioned id is an active member of this org; one code for unknown, other-org and deactivated.
    const distinct = [...new Set(mentions.map((m) => m.memberId))];
    if (distinct.length > 0) {
      const { rows: active } = await orgQuery<{ n: number }>(
        c,
        scope,
        "select count(*)::int as n from members where org_id = $1 and id = any($2::uuid[]) and status = 'active'",
        [distinct],
      );
      if (active[0]!.n !== distinct.length) throw new Abort(refusal(422, "invalid_mention"));
    }
    await lockRoom(c, scope, roomId);
    const { rows: recent } = await orgQuery<{ created_at: Date }>(
      c,
      scope,
      `select created_at from chat_message
       where org_id = $1 and author_id = $2 and created_at > $3::timestamptz - interval '1 minute'
       order by created_at desc limit ${CHAT_LIMITS.perMinute}`,
      [memberId, now.toISOString()],
    );
    const rate = decideChatRate(
      recent.map((r) => r.created_at),
      now,
    );
    if (!rate.ok) throw new Abort(refusal(429, "too_many_messages", rate.retryAfterS));
    const { rows: ins } = await orgQuery<{ id: string }>(
      c,
      scope,
      `insert into chat_message (org_id, room_id, author_id, body, created_at)
       select o.org_id, $2::uuid, $3::uuid, $4::text, $5::timestamptz
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid returning id::text as id`,
      [roomId, memberId, body, now.toISOString()],
    );
    if (mentions.length > 0) {
      await orgQuery(
        c,
        scope,
        `insert into chat_message_mention (org_id, message_id, member_id, start_cp, end_cp)
         select o.org_id, $2::bigint, x.member_id, x.s, x.e
         from (select $1::uuid as org_id) o, unnest($3::uuid[], $4::int[], $5::int[]) as x(member_id, s, e)
         where o.org_id = $1::uuid`,
        [
          ins[0]!.id,
          mentions.map((m) => m.memberId),
          mentions.map((m) => m.start),
          mentions.map((m) => m.end),
        ],
      );
    }
    // D132: the bell row of every mentioned member (the author's own is dropped by writeNotifications); in this
    // transaction (SYS-02), so a failure here rolls the post back.
    if (distinct.length > 0) {
      await writeNotifications(
        c,
        scope,
        sub,
        chatMention(distinct, roomId, {
          room: room[0].code,
          sender: me[0]!.display_name,
          body,
          messageId: ins[0]!.id,
        }),
        now,
      );
    }
    await notifyRoom(c, scope, roomId, "chat");
    await sweepRoom(c, scope, roomId, now);
    const { rows } = await orgQuery<MessageRow>(
      c,
      scope,
      `select ${MESSAGE_COLUMNS} from ${MESSAGE_FROM} where m.org_id = $1 and m.id = $2::bigint`,
      [ins[0]!.id],
    );
    return toDto(rows[0]!, await readLookOptions(c, scope));
  });
}

/** PRE-08: the room's messages of the last 7 days, ascending; `before` pages older, `after` fetches newer. */
export async function listMessages(
  db: Query,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  q: ChatListQuery,
  now: Date = new Date(),
): Promise<Result<ChatListResponse>> {
  const { rows: room } = await orgQuery(
    db,
    scope,
    `select id from rooms where org_id = $1 and id = $2 and ${visibleRoomSql("rooms", tier)}`,
    [roomId],
  );
  if (!room[0]) return refusal(404, "not_found");
  const nowIso = now.toISOString();
  // Deletions are read before the page: a delete landing in between is at worst reported again, never missed.
  let deletedIds: string[] = [];
  let deletedCursor: string;
  if (q.deletedAfter !== undefined) {
    const { rows: del } = await orgQuery<{ id: string; del_seq: string }>(
      db,
      scope,
      `select m.id::text as id, m.del_seq::text as del_seq from chat_message m
       where m.org_id = $1 and m.room_id = $2 and m.del_seq > $3::bigint and ${windowWhere("$4")}
       order by m.del_seq asc limit ${DELETED_PAGE}`,
      [roomId, q.deletedAfter, nowIso],
    );
    deletedIds = del.map((r) => r.id);
    deletedCursor = del.length > 0 ? del[del.length - 1]!.del_seq : q.deletedAfter;
  } else {
    const { rows: cur } = await orgQuery<{ v: string }>(
      db,
      scope,
      `select coalesce(max(del_seq), 0)::text as v from chat_message
       where org_id = $1 and room_id = $2 and del_seq is not null`,
      [roomId],
    );
    deletedCursor = cur[0]!.v;
  }
  const forward = q.after !== undefined;
  const cursor = q.after ?? q.before;
  const { rows } = await orgQuery<MessageRow>(
    db,
    scope,
    `select ${MESSAGE_COLUMNS} from ${MESSAGE_FROM}
     where m.org_id = $1 and m.room_id = $2 and ${windowWhere("$3")}
       ${cursor === undefined ? "" : `and m.id ${forward ? ">" : "<"} $5::bigint`}
     order by m.id ${forward ? "asc" : "desc"} limit $4`,
    cursor === undefined ? [roomId, nowIso, q.limit + 1] : [roomId, nowIso, q.limit + 1, cursor],
  );
  const hasMore = rows.length > q.limit;
  const page = rows.slice(0, q.limit);
  if (!forward) page.reverse();
  const lookOpts = page.length > 0 ? await readLookOptions(db, scope) : null;
  const { rows: me } = await orgQuery<{ id: string }>(
    db,
    scope,
    "select id from members where org_id = $1 and sub = $2",
    [sub],
  );
  const memberId = access === "member" ? (me[0]?.id ?? null) : null;
  const canPost = memberId !== null;
  const read =
    memberId === null
      ? { lastReadId: null, unread: 0 }
      : await unreadState(db, scope, memberId, roomId, now);
  return {
    ok: true,
    value: {
      roomId,
      messages: lookOpts ? page.map((r) => toDto(r, lookOpts)) : [],
      hasMore,
      canPost,
      deletedIds,
      deletedCursor,
      unread: read.unread,
      lastReadId: read.lastReadId,
      ...(q.before === undefined
        ? { mute: await readMuteState(db, scope, memberId, tier, roomId, now) }
        : {}),
    },
  };
}

const DELETED_PAGE = 200;

/** Last read id and the unread count (A4, spec PRE-08): after it, within 7 days, not own, not deleted. */
async function unreadState(
  c: Query,
  scope: OrgScope,
  memberId: string,
  roomId: string,
  now: Date,
): Promise<{ lastReadId: string | null; unread: number }> {
  const { rows: rd } = await orgQuery<{ last_read_id: string }>(
    c,
    scope,
    `select last_read_id::text as last_read_id from chat_read
     where org_id = $1 and member_id = $2 and room_id = $3`,
    [memberId, roomId],
  );
  const lastReadId = rd[0]?.last_read_id ?? null;
  const { rows } = await orgQuery<{ n: number }>(
    c,
    scope,
    `select count(*)::int as n from chat_message m
     where m.org_id = $1 and m.room_id = $2 and m.id > $3::bigint and m.author_id <> $4
       and m.deleted_at is null and ${windowWhere("$5")}`,
    [roomId, lastReadId ?? "0", memberId, now.toISOString()],
  );
  return { lastReadId, unread: rows[0]!.n };
}

/**
 * PRE-08: delete a message (author or Admin). Lock order as in postMessage: room `for share` -> advisory lock (before
 * `nextval`) -> message row. Already deleted -> 200, nothing written. Audited without the body (SYS-03).
 */
export function deleteMessage(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  messageId: string,
  now: Date = new Date(),
): Promise<Result<ChatMessageDto>> {
  return inTx(db, async (c) => {
    const { rows: me } = await orgQuery<{ id: string }>(
      c,
      scope,
      "select id from members where org_id = $1 and sub = $2",
      [sub],
    );
    const memberId = access === "super_admin" ? null : (me[0]?.id ?? null);
    const { rows: room } = await orgQuery(
      c,
      scope,
      `select id from rooms where org_id = $1 and id = $2 and ${visibleRoomSql("rooms", tier)} for share`,
      [roomId],
    );
    if (!room[0]) throw new Abort(refusal(404, "not_found"));
    await lockRoom(c, scope, roomId);
    const { rows } = await orgQuery<MessageRow>(
      c,
      scope,
      `select ${MESSAGE_COLUMNS} from ${MESSAGE_FROM}
       where m.org_id = $1 and m.room_id = $2 and m.id = $3::bigint and ${windowWhere("$4")}
       for update of m`,
      [roomId, messageId, now.toISOString()],
    );
    const row = rows[0];
    if (!row) throw new Abort(refusal(404, "not_found"));
    const lookOpts = await readLookOptions(c, scope);
    if (row.deleted) return toDto(row, lookOpts);
    const own = memberId !== null && row.author_id === memberId;
    if (!own && !atLeast(tier, "admin")) throw new Abort(refusal(422, "not_allowed"));
    await orgQuery(
      c,
      scope,
      `update chat_message set body = '', deleted_at = $3::timestamptz, deleted_by = $4,
         del_seq = nextval('chat_message_del_seq')
       where org_id = $1 and id = $2::bigint and deleted_at is null`,
      [messageId, now.toISOString(), sub],
    );
    const { rows: dropped } = await orgQuery<{ member_id: string }>(
      c,
      scope,
      "delete from chat_message_mention where org_id = $1 and message_id = $2::bigint returning member_id",
      [messageId],
    );
    await orgQuery(
      c,
      scope,
      "delete from chat_image where org_id = $1 and message_id = $2::bigint",
      [messageId],
    );
    await dropUnsentMentionNotifications(
      c,
      scope,
      roomId,
      messageId,
      dropped.map((r) => r.member_id),
    );
    await writeAudit(c, scope, {
      actorSub: sub,
      action: "chat.message.delete",
      entity: "room",
      entityId: roomId,
      meta: { messageId, authorId: row.author_id, own, hadImage: row.has_image },
    });
    await notifyRoom(c, scope, roomId, "chat");
    const { rows: after } = await orgQuery<MessageRow>(
      c,
      scope,
      `select ${MESSAGE_COLUMNS} from ${MESSAGE_FROM} where m.org_id = $1 and m.id = $2::bigint`,
      [messageId],
    );
    return toDto(after[0]!, lookOpts);
  });
}

/** PRE-08: advance the member's read state (forward only, clamped to the room's highest id). */
export function markRead(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  roomId: string,
  lastReadId: string,
  now: Date = new Date(),
): Promise<Result<{ lastReadId: string | null; unread: number }>> {
  return inTx(db, async (c) => {
    const { rows: me } = await orgQuery<{ id: string }>(
      c,
      scope,
      "select id from members where org_id = $1 and sub = $2 for no key update",
      [sub],
    );
    const memberId = access === "super_admin" ? null : (me[0]?.id ?? null);
    const { rows: room } = await orgQuery(
      c,
      scope,
      `select id from rooms where org_id = $1 and id = $2 and ${visibleRoomSql("rooms", tier)} for share`,
      [roomId],
    );
    if (!room[0]) throw new Abort(refusal(404, "not_found"));
    if (memberId === null) return { lastReadId: null, unread: 0 };
    const { rows: advanced } = await orgQuery<{ last_read_id: string }>(
      c,
      scope,
      `insert into chat_read (org_id, member_id, room_id, last_read_id, updated_at)
       select o.org_id, $2::uuid, $3::uuid, t.v, $5::timestamptz
       from (select $1::uuid as org_id) o,
         (select case when count(*) > 0 then least($4::bigint, max(id)) end as v
           from chat_message where org_id = $1 and room_id = $3) t
       where o.org_id = $1::uuid and t.v is not null
       on conflict (org_id, member_id, room_id) do update
         set last_read_id = excluded.last_read_id, updated_at = excluded.updated_at
         where chat_read.last_read_id < excluded.last_read_id
       returning last_read_id::text as last_read_id`,
      [memberId, roomId, lastReadId, now.toISOString()],
    );
    // D132 (A2): reading past a message clears its mention notification, in the same transaction.
    if (advanced[0]) {
      await readMentionNotificationsUpTo(c, scope, memberId, roomId, advanced[0].last_read_id, now);
    }
    return unreadState(c, scope, memberId, roomId, now);
  });
}
