import "server-only";
import { decideChatRate, decideImageRate, CHAT_LIMITS } from "@/lib/chat/rate";
import type { ChatMessageDto } from "@/lib/chat/types";
import { readLookOptions } from "@/server/character-options/look-options";
import { etagMatches } from "@/server/drive/image-flow";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { notifyRoom } from "@/server/realtime/notify";
import { visibleRoomSql } from "@/server/rooms/visibility";
import type { Tier } from "@/lib/auth/tier";
import {
  Abort,
  inTx,
  lockRoom,
  refusal,
  sweepRoom,
  toDto,
  type Db,
  type MessageRow,
  type Result,
} from "./chat";
import { isMuted } from "./mute-state";
import { MESSAGE_COLUMNS, MESSAGE_FROM, windowWhere } from "./sql";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type ChatImageInput = { mime: string; width: number; height: number; bytes: Buffer };

type Replay = { id: string; room_id: string; expired: boolean };

const findByRequest = async (
  c: Query,
  scope: OrgScope,
  memberId: string,
  requestId: string,
  now: Date,
): Promise<Replay | undefined> => {
  const { rows } = await orgQuery<Replay>(
    c,
    scope,
    `select id::text as id, room_id::text as room_id,
            created_at <= $4::timestamptz - interval '7 days' as expired
     from chat_message where org_id = $1 and author_id = $2 and request_id = $3::uuid`,
    [memberId, requestId, now.toISOString()],
  );
  return rows[0];
};

const readDto = async (c: Query, scope: OrgScope, id: string): Promise<ChatMessageDto> => {
  const { rows } = await orgQuery<MessageRow>(
    c,
    scope,
    `select ${MESSAGE_COLUMNS} from ${MESSAGE_FROM} where m.org_id = $1 and m.id = $2::bigint`,
    [id],
  );
  return toDto(rows[0]!, await readLookOptions(c, scope));
};

/**
 * PRE-08 Images: post one image message. Same access and lock order as a text post (own member row `for no key
 * update` -> room `for share` -> per-room advisory lock); then the org image lock (image posts only, always after the
 * room lock), so the replay, the image rate and the org cap are exact. Any refusal rolls back. No audit, no points,
 * no mentions and no push (D192). `replay` is true when the same author re-sent the request id (nothing written).
 */
export function postImageMessage(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  roomId: string,
  img: ChatImageInput,
  requestId: string,
  now: Date = new Date(),
): Promise<Result<{ message: ChatMessageDto; replay: boolean }>> {
  return inTx(db, async (c) => {
    const { rows: me } = await orgQuery<{ id: string }>(
      c,
      scope,
      "select id from members where org_id = $1 and sub = $2 for no key update",
      [sub],
    );
    const memberId = access === "super_admin" ? null : (me[0]?.id ?? null);
    const { rows: room } = await orgQuery<{ disabled: boolean }>(
      c,
      scope,
      "select disabled_at is not null as disabled from rooms where org_id = $1 and id = $2 for share",
      [roomId],
    );
    if (!room[0]) throw new Abort(refusal(404, "not_found"));
    if (room[0].disabled) throw new Abort(refusal(422, "room_disabled"));
    if (memberId === null) throw new Abort(refusal(422, "not_allowed"));
    // D275: before the replay, so a muted re-send is refused too.
    if (await isMuted(c, scope, sub, now)) throw new Abort(refusal(422, "chat_muted"));
    await lockRoom(c, scope, roomId);
    await orgQuery(
      c,
      scope,
      `select pg_advisory_xact_lock(hashtextextended('simap.chat-images:' || o.org_id::text, 0))
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    );
    const nowIso = now.toISOString();

    // D168 precedent: a re-send by the same author returns the stored message and writes nothing.
    const replayOf = async (): Promise<{ message: ChatMessageDto; replay: boolean } | null> => {
      const prior = await findByRequest(c, scope, memberId, requestId, now);
      if (!prior) return null;
      if (prior.expired) {
        // Expired but not yet swept (A3): remove it (the image goes by cascade) and post as new.
        await orgQuery(c, scope, "delete from chat_message where org_id = $1 and id = $2::bigint", [
          prior.id,
        ]);
        return null;
      }
      // The same request id in another room is never described (A2).
      if (prior.room_id !== roomId) throw new Abort(refusal(409, "not_allowed"));
      return { message: await readDto(c, scope, prior.id), replay: true };
    };
    const replayed = await replayOf();
    if (replayed) return replayed;

    const { rows: recent } = await orgQuery<{ created_at: Date }>(
      c,
      scope,
      `select created_at from chat_message
       where org_id = $1 and author_id = $2 and created_at > $3::timestamptz - interval '1 minute'
       order by created_at desc limit ${CHAT_LIMITS.perMinute}`,
      [memberId, nowIso],
    );
    const rate = decideChatRate(
      recent.map((r) => r.created_at),
      now,
    );
    if (!rate.ok) throw new Abort(refusal(429, "too_many_messages", rate.retryAfterS));
    const { rows: recentImages } = await orgQuery<{ created_at: Date }>(
      c,
      scope,
      `select created_at from chat_message
       where org_id = $1 and author_id = $2 and has_image and created_at > $3::timestamptz - interval '10 minutes'
       order by created_at desc limit ${CHAT_LIMITS.imagesPer10Min}`,
      [memberId, nowIso],
    );
    const imageRate = decideImageRate(
      recentImages.map((r) => r.created_at),
      now,
    );
    if (!imageRate.ok) throw new Abort(refusal(429, "too_many_images", imageRate.retryAfterS));
    const { rows: live } = await orgQuery<{ n: string }>(
      c,
      scope,
      `select coalesce(sum(size_bytes), 0)::bigint::text as n from chat_image
       where org_id = $1 and created_at > $2::timestamptz - interval '7 days'`,
      [nowIso],
    );
    if (Number(live[0]!.n) + img.bytes.length > CHAT_LIMITS.orgImageCapBytes) {
      throw new Abort(refusal(409, "chat_images_full"));
    }

    const { rows: ins } = await orgQuery<{ id: string }>(
      c,
      scope,
      `insert into chat_message (org_id, room_id, author_id, body, has_image, request_id, created_at)
       select o.org_id, $2::uuid, $3::uuid, '', true, $4::uuid, $5::timestamptz
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id, author_id, request_id) where request_id is not null do nothing
       returning id::text as id`,
      [roomId, memberId, requestId, nowIso],
    );
    if (!ins[0]) {
      // Backstop: the org lock makes this unreachable; answer as a replay or a refusal, never a 23505.
      const again = await replayOf();
      if (again) return again;
      throw new Abort(refusal(409, "not_allowed"));
    }
    // sha256 is computed in SQL, so it is the hash of exactly the stored bytes.
    await orgQuery(
      c,
      scope,
      `insert into chat_image (org_id, message_id, mime, width, height, size_bytes, sha256, bytes, created_at)
       select o.org_id, $2::bigint, $3::text, $4::int, $5::int, octet_length($6::bytea), sha256($6::bytea),
              $6::bytea, $7::timestamptz
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
      [ins[0].id, img.mime, img.width, img.height, img.bytes, nowIso],
    );
    await notifyRoom(c, scope, roomId, "chat");
    await sweepRoom(c, scope, roomId, now);
    // OQ-223: up to 20 expired image messages of the whole org; locks message rows first, as the room sweep does.
    // `materialized`: a subquery in `in (…)` can be rescanned and delete past the limit (BUG-042).
    await orgQuery(
      c,
      scope,
      `with doomed as materialized (
         select m.id from chat_image ci
         join chat_message m on m.org_id = ci.org_id and m.id = ci.message_id
         where ci.org_id = $1 and ci.created_at <= $2::timestamptz - interval '7 days'
           and m.created_at <= $2::timestamptz - interval '7 days'
         order by ci.created_at, ci.message_id limit ${CHAT_LIMITS.orgImageSweepBatch}
         for update of m skip locked)
       delete from chat_message where org_id = $1 and id in (select id from doomed)`,
      [nowIso],
    );
    return { message: await readDto(c, scope, ins[0].id), replay: false };
  });
}

export type ChatImageRead =
  | { kind: "not_modified"; etag: string }
  | { kind: "bytes"; bytes: Buffer; mime: string; etag: string };

/**
 * PRE-08 Images: read one image with the chat list's visibility (`visibleRoomSql`). Any miss (other org, other room,
 * unsent, expired, no image, User on a disabled room) is 404. A matching `If-None-Match` answers before the bytes
 * are read. Never writes.
 */
export async function readChatImage(
  db: Query,
  scope: OrgScope,
  tier: Tier,
  roomId: string,
  messageId: string,
  ifNoneMatch: string | null,
  now: Date = new Date(),
): Promise<Result<ChatImageRead>> {
  const from = `rooms r
     join chat_message m on m.org_id = r.org_id and m.room_id = r.id
     join chat_image ci on ci.org_id = m.org_id and ci.message_id = m.id
     where r.org_id = $1 and r.id = $2 and m.id = $3::bigint and m.deleted_at is null
       and ${windowWhere("$4")} and ${visibleRoomSql("r", tier)}`;
  const args = [roomId, messageId, now.toISOString()];
  const { rows: meta } = await orgQuery<{ mime: string; sha: string }>(
    db,
    scope,
    `select ci.mime, encode(ci.sha256, 'hex') as sha from ${from}`,
    args,
  );
  if (!meta[0]) return refusal(404, "not_found");
  const etag = `"${meta[0].sha}"`;
  if (etagMatches(ifNoneMatch, etag)) return { ok: true, value: { kind: "not_modified", etag } };
  const { rows } = await orgQuery<{ bytes: Buffer }>(
    db,
    scope,
    `select ci.bytes from ${from}`,
    args,
  );
  if (!rows[0]) return refusal(404, "not_found");
  return { ok: true, value: { kind: "bytes", bytes: rows[0].bytes, mime: meta[0].mime, etag } };
}
