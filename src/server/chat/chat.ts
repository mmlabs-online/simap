import "server-only";
import { decideChatRate, CHAT_LIMITS } from "@/lib/chat/rate";
import type { ChatListResponse, ChatMessageDto } from "@/lib/chat/types";
import { workDateUtc7 } from "@/lib/presence/work-date";
import { parsePixelLook } from "@/lib/sprites/pixel-look";
import type { ChatListQuery } from "@/lib/validate/chat-query";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { activeWhere, PRESENCE_FROM } from "@/server/presence/sql";
import { MESSAGE_COLUMNS, MESSAGE_FROM, windowWhere } from "./sql";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
export type Db = TxPool & Query;

export type Refusal = {
  ok: false;
  status: 404 | 422 | 429;
  code: "not_found" | "not_checked_in_here" | "too_many_messages";
  /** Whole seconds, set with 429. */
  retryAfterS?: number;
};
export type Result<T> = { ok: true; value: T } | Refusal;

const refusal = (status: Refusal["status"], code: Refusal["code"], retryAfterS?: number): Refusal =>
  retryAfterS === undefined
    ? { ok: false, status, code }
    : { ok: false, status, code, retryAfterS };

/** Thrown inside a transaction to roll it back and answer with a domain refusal. */
class Abort extends Error {
  constructor(readonly refusal: Refusal) {
    super("abort");
  }
}

async function inTx<T>(pool: Db, fn: (c: TxClient) => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await withTx(pool, fn) };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    throw err;
  }
}

type MessageRow = {
  id: string;
  author_id: string;
  display_name: string;
  pixel_look: unknown;
  body: string;
  created_at: string;
  deleted: boolean;
};

const toDto = (r: MessageRow): ChatMessageDto => ({
  id: r.id,
  author: {
    memberId: r.author_id,
    displayName: r.display_name,
    pixelLook: parsePixelLook(r.pixel_look),
  },
  createdAt: r.created_at,
  body: r.deleted ? null : r.body,
  deleted: r.deleted,
});

/** The member has an active check-in in this room (PRE-03, D79: UTC+7 work date). */
async function isCheckedInHere(
  c: Query,
  scope: OrgScope,
  memberId: string,
  roomId: string,
  now: Date,
): Promise<boolean> {
  const { rows } = await orgQuery(
    c,
    scope,
    `select 1 from ${PRESENCE_FROM}
     where p.org_id = $1 and p.member_id = $2 and s.room_id = $3 and ${activeWhere("$4")}`,
    [memberId, roomId, workDateUtc7(now)],
  );
  return rows.length > 0;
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
): Promise<Result<ChatMessageDto>> {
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
      "select id from rooms where org_id = $1 and id = $2 for share",
      [roomId],
    );
    if (!room[0]) throw new Abort(refusal(404, "not_found"));
    if (memberId === null) throw new Abort(refusal(422, "not_checked_in_here"));
    await orgQuery(
      c,
      scope,
      `select pg_advisory_xact_lock(hashtextextended('simap.chat:' || r.id::text, 0))
       from rooms r where r.org_id = $1 and r.id = $2`,
      [roomId],
    );
    if (!(await isCheckedInHere(c, scope, memberId, roomId, now))) {
      throw new Abort(refusal(422, "not_checked_in_here"));
    }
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
    await orgQuery(
      c,
      scope,
      `delete from chat_message where org_id = $1 and id in (
         select id from chat_message
         where org_id = $1 and room_id = $2 and created_at <= $3::timestamptz - interval '7 days'
         order by id limit ${CHAT_LIMITS.cleanupBatch} for update skip locked)`,
      [roomId, now.toISOString()],
    );
    const { rows } = await orgQuery<MessageRow>(
      c,
      scope,
      `select ${MESSAGE_COLUMNS} from ${MESSAGE_FROM} where m.org_id = $1 and m.id = $2::bigint`,
      [ins[0]!.id],
    );
    return toDto(rows[0]!);
  });
}

/** PRE-08: the room's messages of the last 7 days, ascending; `before` pages older, `after` fetches newer. */
export async function listMessages(
  db: Query,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  roomId: string,
  q: ChatListQuery,
  now: Date = new Date(),
): Promise<Result<ChatListResponse>> {
  const { rows: room } = await orgQuery(
    db,
    scope,
    "select id from rooms where org_id = $1 and id = $2",
    [roomId],
  );
  if (!room[0]) return refusal(404, "not_found");
  const nowIso = now.toISOString();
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
  const { rows: me } = await orgQuery<{ id: string }>(
    db,
    scope,
    "select id from members where org_id = $1 and sub = $2",
    [sub],
  );
  const memberId = access === "member" ? (me[0]?.id ?? null) : null;
  const canPost = memberId !== null && (await isCheckedInHere(db, scope, memberId, roomId, now));
  return {
    ok: true,
    value: { roomId, messages: page.map(toDto), hasMore, canPost },
  };
}
