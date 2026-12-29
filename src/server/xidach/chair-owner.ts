import "server-only";
import { REVEAL_MS } from "@/lib/xidach/round";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * GAM-16 *One owner per chair*: the chair this member owns in the room's current round (0 = banker, 1 to 6 = player
 * seat) and when that round was opened, or null. The round is chosen first (live, else still in its reveal, by database
 * time) and the member is looked up in it only. Kept apart from `rounds.ts`, which imports the position rules.
 */
export async function ownChair(
  db: Db,
  scope: OrgScope,
  roomId: string,
  memberId: string,
): Promise<{ index: number; openedAt: number } | null> {
  const { rows } = await orgQuery<{ chair: number | null; opened_at: Date }>(
    db,
    scope,
    `select case when r.banker_id = $3 then 0 else h.seat end as chair, r.opened_at
     from (
       select id, org_id, banker_id, opened_at from xidach_rounds
       where org_id = $1 and room_id = $2
         and (status in ('betting', 'players', 'banker')
           or (status = 'finished' and ended_at > clock_timestamp() - $4::int * interval '1 millisecond'))
       order by status = 'finished', ended_at desc limit 1
     ) r
     left join xidach_hands h on h.org_id = r.org_id and h.round_id = r.id and h.member_id = $3`,
    [roomId, memberId, REVEAL_MS],
  );
  const r = rows[0];
  return r && r.chair !== null ? { index: r.chair, openedAt: r.opened_at.getTime() } : null;
}
