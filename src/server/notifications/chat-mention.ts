import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { signalMembers } from "./write";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * D132 (A1): an unsent message drops its recipients' unread `chat_mention` rows (read ones stay as history), then
 * signals them. `memberIds` are the ids the message mentioned (at most 5). Call inside the unsend transaction.
 */
export async function dropUnsentMentionNotifications(
  c: Db,
  scope: OrgScope,
  roomId: string,
  messageId: string,
  memberIds: readonly string[],
): Promise<void> {
  if (memberIds.length === 0) return;
  const { rows } = await orgQuery<{ member_id: string }>(
    c,
    scope,
    `delete from notifications
     where org_id = $1 and member_id = any($2::uuid[]) and kind = 'chat_mention' and entity_type = 'room'
       and entity_id = $3::uuid and read_at is null and payload->>'messageId' = $4
     returning member_id`,
    [memberIds, roomId, messageId],
  );
  await signalMembers(c, scope, [...new Set(rows.map((r) => r.member_id))]);
}

/**
 * D132 (A2): the member's chat read state advanced to `lastReadId`; their unread `chat_mention` rows for this room
 * up to that message become read. Call inside the read transaction, only when the read state actually advanced.
 */
export async function readMentionNotificationsUpTo(
  c: Db,
  scope: OrgScope,
  memberId: string,
  roomId: string,
  lastReadId: string,
  now: Date,
): Promise<void> {
  const { rows } = await orgQuery<{ id: string }>(
    c,
    scope,
    `update notifications set read_at = $5::timestamptz
     where org_id = $1 and member_id = $2::uuid and kind = 'chat_mention' and entity_type = 'room'
       and entity_id = $3::uuid and read_at is null and (payload->>'messageId')::bigint <= $4::bigint
     returning id`,
    [memberId, roomId, lastReadId, now.toISOString()],
  );
  if (rows.length > 0) await signalMembers(c, scope, [memberId]);
}
