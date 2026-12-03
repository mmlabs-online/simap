import "server-only";
import type { Tier } from "@/lib/auth/tier";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { myMemberId } from "@/server/notifications/read";
import { visibleRoomSql } from "@/server/rooms/visibility";
import { windowWhere } from "./sql";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * D130: unread chat messages that mention the caller, in any room the tier may see except `excludeRoomId`
 * (the shown room counts inside its own unread count). Same read state as PRE-08: after the room's last read id,
 * within 7 days, not own, not unsent. Distinct messages. The super-admin grant has no member row: 0.
 */
export async function countMyUnreadMentions(
  db: Db,
  scope: OrgScope,
  sub: string,
  access: "member" | "super_admin",
  tier: Tier,
  excludeRoomId: string | null,
  now: Date = new Date(),
): Promise<number> {
  const me = await myMemberId(db, scope, sub, access);
  if (me === null) return 0;
  const { rows } = await orgQuery<{ n: number }>(
    db,
    scope,
    `select count(*)::int as n from chat_message m
     join rooms r on r.org_id = m.org_id and r.id = m.room_id
     left join chat_read cr on cr.org_id = m.org_id and cr.member_id = $2 and cr.room_id = m.room_id
     where m.org_id = $1 and m.author_id <> $2 and m.deleted_at is null and ${windowWhere("$3")}
       and m.id > coalesce(cr.last_read_id, 0)
       and ($4::uuid is null or m.room_id <> $4::uuid)
       and ${visibleRoomSql("r", tier)}
       and exists (select 1 from chat_message_mention x
                   where x.org_id = m.org_id and x.message_id = m.id and x.member_id = $2)`,
    [me, now.toISOString(), excludeRoomId],
  );
  return rows[0]!.n;
}
