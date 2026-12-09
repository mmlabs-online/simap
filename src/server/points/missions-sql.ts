import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { ISO } from "@/server/requests/requests";
import type { PageQuery, PointsPage } from "@/server/points/history";
import { workDateUtc7 } from "@/lib/presence/work-date";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type MissionStatus = "open" | "closed";
export type ClaimStatus = "pending" | "approved" | "rejected" | "withdrawn";

export type Mission = {
  id: string;
  title: string;
  description: string;
  link: string | null;
  rewardPoints: number;
  maxClaimants: number | null;
  dueDate: string | null;
  status: MissionStatus;
  createdBy: { id: string; displayName: string | null };
  createdAt: string;
  closedAt: string | null;
  takenCount: number;
  acceptsClaims: boolean;
};
export type MissionListItem = Mission & { myClaim: { id: string; status: ClaimStatus } | null };
export type MyClaim = {
  id: string;
  status: ClaimStatus;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  mission: { id: string; title: string; status: MissionStatus; rewardPoints: number };
};
export type PendingClaim = {
  id: string;
  member: { id: string; displayName: string | null };
  createdAt: string;
};

/** Claims that count toward `max_claimants` for mission `m`. */
export const TAKEN_COUNT_SQL = `(select count(*) from mission_claims t
  where t.org_id = m.org_id and t.mission_id = m.id and t.status in ('pending', 'approved'))`;

/** True when mission `m` takes a new claim; `todayParam` is a `$n` holding the UTC+7 work date (due date is inclusive). */
export const acceptsClaimsSql = (todayParam: string) =>
  `(m.status = 'open' and (m.due_date is null or m.due_date >= ${todayParam}::date)
    and (m.max_claimants is null or ${TAKEN_COUNT_SQL} < m.max_claimants))`;

/** Mission columns for alias `m` joined to its creator `u` (on org_id and id). */
export const missionColumns = (todayParam: string) => `m.id, m.title, m.description, m.link,
  m.reward_points, m.max_claimants, to_char(m.due_date, 'YYYY-MM-DD') as due_date, m.status,
  m.created_by, u.display_name as created_by_name,
  to_char(m.created_at at time zone 'UTC', ${ISO}) as created_at,
  to_char(m.closed_at at time zone 'UTC', ${ISO}) as closed_at,
  ${TAKEN_COUNT_SQL}::int as taken_count, ${acceptsClaimsSql(todayParam)} as accepts_claims`;

const MISSION_JOIN = "join members u on u.org_id = m.org_id and u.id = m.created_by";

type MissionRow = {
  id: string;
  title: string;
  description: string;
  link: string | null;
  reward_points: number;
  max_claimants: number | null;
  due_date: string | null;
  status: MissionStatus;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
  closed_at: string | null;
  taken_count: number;
  accepts_claims: boolean;
};

const toMission = (r: MissionRow): Mission => ({
  id: r.id,
  title: r.title,
  description: r.description,
  link: r.link,
  rewardPoints: r.reward_points,
  maxClaimants: r.max_claimants,
  dueDate: r.due_date,
  status: r.status,
  createdBy: { id: r.created_by, displayName: r.created_by_name },
  createdAt: r.created_at,
  closedAt: r.closed_at,
  takenCount: r.taken_count,
  acceptsClaims: r.accepts_claims,
});

function page<R extends { id: string }, T>(
  rows: R[],
  limit: number,
  map: (r: R) => T,
): PointsPage<T> {
  const more = rows.length > limit;
  const kept = more ? rows.slice(0, limit) : rows;
  return { items: kept.map(map), nextCursor: more ? kept[kept.length - 1].id : null };
}

/** One mission (open or closed) of the scope org; null when not in the scope org. */
export async function readMission(
  db: Db,
  scope: OrgScope,
  id: string,
  now: Date = new Date(),
): Promise<Mission | null> {
  const { rows } = await orgQuery<MissionRow>(
    db,
    scope,
    `select ${missionColumns("$3")} from missions m ${MISSION_JOIN} where m.org_id = $1 and m.id = $2`,
    [id, workDateUtc7(now)],
  );
  return rows[0] ? toMission(rows[0]) : null;
}

/** Open missions, newest first; `memberId` null (memberless D86 super-admin) has no `myClaim`. */
export async function listOpenMissions(
  db: Db,
  scope: OrgScope,
  memberId: string | null,
  q: PageQuery,
  now: Date = new Date(),
): Promise<PointsPage<MissionListItem>> {
  const { rows } = await orgQuery<
    MissionRow & { claim_id: string | null; claim_status: ClaimStatus | null }
  >(
    db,
    scope,
    `select ${missionColumns("$2")}, k.id as claim_id, k.status as claim_status
     from missions m ${MISSION_JOIN}
     left join mission_claims k on k.org_id = m.org_id and k.mission_id = m.id and k.member_id = $3::uuid
     where m.org_id = $1 and m.status = 'open'
       and ($4::uuid is null or (m.created_at, m.id) < (select c.created_at, c.id from missions c
            where c.org_id = $1 and c.status = 'open' and c.id = $4::uuid))
     order by m.created_at desc, m.id desc limit $5`,
    [workDateUtc7(now), memberId, q.before, q.limit + 1],
  );
  return page(rows, q.limit, (r) => ({
    ...toMission(r),
    myClaim: r.claim_id && r.claim_status ? { id: r.claim_id, status: r.claim_status } : null,
  }));
}

/** The member's own claims, newest first. */
export async function listMyClaims(
  db: Db,
  scope: OrgScope,
  memberId: string,
  q: PageQuery,
): Promise<PointsPage<MyClaim>> {
  const { rows } = await orgQuery<{
    id: string;
    status: ClaimStatus;
    note: string | null;
    created_at: string;
    decided_at: string | null;
    mission_id: string;
    title: string;
    mission_status: MissionStatus;
    reward_points: number;
  }>(
    db,
    scope,
    `select k.id, k.status, k.note, to_char(k.created_at at time zone 'UTC', ${ISO}) as created_at,
       to_char(k.decided_at at time zone 'UTC', ${ISO}) as decided_at,
       m.id as mission_id, m.title, m.status as mission_status, m.reward_points
     from mission_claims k join missions m on m.org_id = k.org_id and m.id = k.mission_id
     where k.org_id = $1 and k.member_id = $2
       and ($3::uuid is null or (k.created_at, k.id) < (select c.created_at, c.id from mission_claims c
            where c.org_id = $1 and c.member_id = $2 and c.id = $3::uuid))
     order by k.created_at desc, k.id desc limit $4`,
    [memberId, q.before, q.limit + 1],
  );
  return page(rows, q.limit, (r) => ({
    id: r.id,
    status: r.status,
    note: r.note,
    createdAt: r.created_at,
    decidedAt: r.decided_at,
    mission: {
      id: r.mission_id,
      title: r.title,
      status: r.mission_status,
      rewardPoints: r.reward_points,
    },
  }));
}

/** Pending claims of one mission, oldest first (bounded by the org's members: one claim per member). */
export async function listPendingClaims(
  db: Db,
  scope: OrgScope,
  missionId: string,
): Promise<PendingClaim[]> {
  const { rows } = await orgQuery<{
    id: string;
    member_id: string;
    display_name: string | null;
    created_at: string;
  }>(
    db,
    scope,
    `select k.id, k.member_id, u.display_name, to_char(k.created_at at time zone 'UTC', ${ISO}) as created_at
     from mission_claims k join members u on u.org_id = k.org_id and u.id = k.member_id
     where k.org_id = $1 and k.mission_id = $2 and k.status = 'pending'
     order by k.created_at, k.id`,
    [missionId],
  );
  return rows.map((r) => ({
    id: r.id,
    member: { id: r.member_id, displayName: r.display_name },
    createdAt: r.created_at,
  }));
}

/** Pending claims on missions the member created (open and closed), OQ-142. */
export async function countWaitingForCreator(
  db: Db,
  scope: OrgScope,
  memberId: string,
): Promise<number> {
  const { rows } = await orgQuery<{ n: number }>(
    db,
    scope,
    `select count(*)::int as n from mission_claims k
     join missions m on m.org_id = k.org_id and m.id = k.mission_id
     where k.org_id = $1 and m.created_by = $2 and k.status = 'pending'`,
    [memberId],
  );
  return rows[0].n;
}
