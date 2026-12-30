import "server-only";
import { atLeast, type Tier } from "@/lib/auth/tier";
import { MUTE_LIMITS, secondsLeft, type ChatMuteState } from "@/lib/chat/mute";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** D275: the account has a mute that has not ended. */
export async function isMuted(
  db: Query,
  scope: OrgScope,
  sub: string,
  now: Date,
): Promise<boolean> {
  const { rows } = await orgQuery(
    db,
    scope,
    `select 1 from chat_mute u
     join members m on m.org_id = u.org_id and m.id = u.member_id
     where u.org_id = $1 and m.sub = $2 and u.ends_at > $3::timestamptz`,
    [sub, now.toISOString()],
  );
  return rows.length > 0;
}

/** The mute part of the chat list. `memberId` is null for a caller with no member row. No voter or starter ids. */
export async function readMuteState(
  db: Query,
  scope: OrgScope,
  memberId: string | null,
  tier: Tier,
  roomId: string,
  now: Date,
): Promise<ChatMuteState> {
  const nowIso = now.toISOString();
  const { rows: votes } = await orgQuery<{
    id: string;
    target_id: string;
    display_name: string;
    ends_at: Date;
    count: number;
    voted: boolean;
    declines: number;
    declined: boolean;
  }>(
    db,
    scope,
    `select v.id, v.target_id, t.display_name, v.ends_at,
            count(a.member_id)::int as count,
            coalesce(bool_or(a.member_id = $4::uuid), false) as voted,
            -- Subqueries: a second join would multiply the count of agreements.
            (select count(*)::int from chat_mute_decline d
             where d.org_id = v.org_id and d.vote_id = v.id) as declines,
            exists (select 1 from chat_mute_decline d
                    where d.org_id = v.org_id and d.vote_id = v.id and d.member_id = $4::uuid) as declined
     from chat_mute_vote v
     join members t on t.org_id = v.org_id and t.id = v.target_id and t.status = 'active'
     join rooms r on r.org_id = v.org_id and r.id = v.room_id and r.disabled_at is null
     join chat_mute_agree a on a.org_id = v.org_id and a.vote_id = v.id
     where v.org_id = $1 and v.room_id = $2 and v.outcome is null and v.ends_at > $3::timestamptz
     group by v.org_id, v.id, v.target_id, t.display_name, v.ends_at, v.created_at
     order by v.created_at, v.id`,
    [roomId, nowIso, memberId],
  );
  const { rows: declined } = await orgQuery<{
    id: string;
    target_id: string;
    display_name: string;
    ends_at: Date;
  }>(
    db,
    scope,
    `select v.id, v.target_id, t.display_name, v.ends_at
     from chat_mute_vote v
     join members t on t.org_id = v.org_id and t.id = v.target_id and t.status = 'active'
     join rooms r on r.org_id = v.org_id and r.id = v.room_id and r.disabled_at is null
     where v.org_id = $1 and v.room_id = $2 and v.outcome = 'lapsed'
       and v.ends_at > $3::timestamptz - interval '${MUTE_LIMITS.declinedShowS} seconds'
       and (select count(*) from chat_mute_decline d
            where d.org_id = v.org_id and d.vote_id = v.id) >= ${MUTE_LIMITS.needed}
     order by v.created_at, v.id`,
    [roomId, nowIso],
  );
  const { rows: mutes } = await orgQuery<{
    member_id: string;
    room_id: string;
    display_name: string;
    ends_at: Date;
  }>(
    db,
    scope,
    `select u.member_id, u.room_id, m.display_name, u.ends_at from chat_mute u
     join members m on m.org_id = u.org_id and m.id = u.member_id
     where u.org_id = $1 and u.ends_at > $2::timestamptz
       and ($3::boolean or u.room_id = $4::uuid or u.member_id = $5::uuid)
     order by u.started_at, u.member_id`,
    [nowIso, atLeast(tier, "admin"), roomId, memberId],
  );
  const until = (d: Date) => ({ endsAt: d.toISOString(), endsInS: secondsLeft(d, now) });
  const mine = mutes.find((u) => u.member_id === memberId);
  return {
    votes: votes.map((v) => ({
      id: v.id,
      target: { memberId: v.target_id, displayName: v.display_name },
      count: v.count,
      voted: v.voted,
      declines: v.declines,
      declined: v.declined,
      endsInS: secondsLeft(v.ends_at, now),
    })),
    ...(declined.length > 0 && {
      declinedVotes: declined.map((v) => ({
        id: v.id,
        target: { memberId: v.target_id, displayName: v.display_name },
        endsInS: secondsLeft(new Date(v.ends_at.getTime() + MUTE_LIMITS.declinedShowS * 1000), now),
      })),
    }),
    muted: mutes
      .filter((u) => atLeast(tier, "admin") || u.room_id === roomId)
      .map((u) => ({ memberId: u.member_id, displayName: u.display_name, ...until(u.ends_at) })),
    mine: mine ? until(mine.ends_at) : null,
  };
}
