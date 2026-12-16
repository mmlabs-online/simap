import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { myMemberId } from "@/server/notifications/read";
import { writeNotifications } from "@/server/notifications/write";
import { POINTS_NOT_FOUND, POINTS_OFF } from "@/server/points/history";
import type { PageQuery, PointsNotFound, PointsOff, PointsPage } from "@/server/points/history";
import {
  MISSION_JOIN,
  acceptsClaimsSql,
  countWaitingForCreator,
  listMyClaims,
  listOpenMissions,
  listPendingClaims,
  missionColumns,
  page,
  readMission,
  toMission,
  type MissionWithClaim,
} from "@/server/points/missions-sql";
import { lockGrantor, usedInWeek } from "@/server/points/grants";
import { findLedgerRowByKey, insertLedgerRow } from "@/server/points/ledger";
import { readPointsSettings } from "@/server/points/settings";
import { ISO } from "@/server/requests/requests";
import type { Tier } from "@/lib/auth/tier";
import { missionClaimDecided } from "@/lib/notifications/build";
import type { NotificationEvent } from "@/lib/notifications/types";
import { remainingBudget } from "@/lib/points/limits";
import { workDateUtc7 } from "@/lib/presence/work-date";
import {
  mayManageMission,
  missionRewardCap,
  type ClaimStatus,
  type DecideBody,
  type DecideReport,
  type MissionCreateBody,
  type MissionDetail,
  type MissionEditBody,
  type MissionListItem,
  type MissionListResponse,
  type MissionPage,
  type MyClaim,
} from "@/lib/points/missions";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Ctx = { sub: string; tier: Tier; access: "member" | "super_admin" };

export type MissionRefusal =
  | PointsOff
  | PointsNotFound
  | {
      ok: false;
      status: 409;
      code: "not_allowed" | "mission_closed" | "already_claimed" | "claim_not_pending";
    }
  | {
      ok: false;
      status: 422;
      code: "own_mission" | "no_linked_member" | "member_not_assignable";
    }
  | {
      ok: false;
      status: 422;
      code: "grant_limit";
      limit: "per_grant";
      cap: number;
      remaining: null;
    };
export type MissionResult<T> = { ok: true; status: 200 | 201; value: T } | MissionRefusal;

const refuse = <C extends Extract<MissionRefusal, { status: 409 | 422 }>["code"]>(
  status: 409 | 422,
  code: C,
) => ({ ok: false, status, code }) as MissionRefusal;
const NOT_ALLOWED = refuse(409, "not_allowed");
const NO_MEMBER = refuse(422, "no_linked_member");

const rowToItem = (r: any): MissionWithClaim => ({
  ...toMission(r),
  myClaim: r.claim_id ? { id: r.claim_id, status: r.claim_status } : null,
});

async function decorate(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  memberId: string | null,
  items: MissionWithClaim[],
): Promise<MissionListItem[]> {
  const caller = { tier: ctx.tier, memberId };
  const manageable = items.filter((m) => mayManageMission(caller, m.createdBy.id)).map((m) => m.id);
  const counts = new Map<string, number>();
  if (manageable.length > 0) {
    const { rows } = await orgQuery<{ mission_id: string; n: number }>(
      db,
      scope,
      `select mission_id, count(*)::int as n from mission_claims
       where org_id = $1 and status = 'pending' and mission_id = any($2::uuid[]) group by 1`,
      [manageable],
    );
    for (const r of rows) counts.set(r.mission_id, r.n);
  }
  return items.map((m) => {
    const canManage = mayManageMission(caller, m.createdBy.id);
    return {
      ...m,
      isMine: memberId !== null && m.createdBy.id === memberId,
      canManage,
      pendingCount: canManage ? (counts.get(m.id) ?? 0) : null,
    };
  });
}

/** PTS-06: open missions for any active member, with the creator's waiting count. */
export async function listMissions(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  q: PageQuery,
  now: Date = new Date(),
): Promise<{ ok: true; value: MissionListResponse } | PointsOff> {
  if (!(await readPointsSettings(db, scope)).enabled) return POINTS_OFF;
  const me = await myMemberId(db, scope, ctx.sub, ctx.access);
  const p = await listOpenMissions(db, scope, me, q, now);
  const items = await decorate(db, scope, ctx, me, p.items);
  const waiting =
    ctx.tier === "user" || me === null ? null : await countWaitingForCreator(db, scope, me);
  return { ok: true, value: { items, nextCursor: p.nextCursor, waiting } };
}

/** Missions the caller may decide, open and closed: an Admin sees all, a Manager the ones they created. */
export async function listManagedMissions(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  q: PageQuery,
  now: Date = new Date(),
): Promise<{ ok: true; value: MissionPage } | PointsOff> {
  if (!(await readPointsSettings(db, scope)).enabled) return POINTS_OFF;
  const me = await myMemberId(db, scope, ctx.sub, ctx.access);
  const { rows } = await orgQuery<any>(
    db,
    scope,
    `select ${missionColumns("$2")}, k.id as claim_id, k.status as claim_status
     from missions m ${MISSION_JOIN}
     left join mission_claims k on k.org_id = m.org_id and k.mission_id = m.id and k.member_id = $3::uuid
     where m.org_id = $1 and ($4::boolean or m.created_by = $3::uuid)
       and ($5::uuid is null or (m.created_at, m.id) < (select c.created_at, c.id from missions c
            where c.org_id = $1 and c.id = $5::uuid))
     order by m.created_at desc, m.id desc limit $6`,
    [workDateUtc7(now), me, ctx.tier === "admin", q.before, q.limit + 1],
  );
  const p = page(rows, q.limit, rowToItem);
  return {
    ok: true,
    value: { items: await decorate(db, scope, ctx, me, p.items), nextCursor: p.nextCursor },
  };
}

/** The caller's own claims, newest first; a memberless caller has none. */
export async function listOwnClaims(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  q: PageQuery,
): Promise<{ ok: true; value: PointsPage<MyClaim> } | PointsOff> {
  if (!(await readPointsSettings(db, scope)).enabled) return POINTS_OFF;
  const me = await myMemberId(db, scope, ctx.sub, ctx.access);
  if (me === null) return { ok: true, value: { items: [], nextCursor: null } };
  return { ok: true, value: await listMyClaims(db, scope, me, q) };
}

async function myClaimOn(db: Db, scope: OrgScope, memberId: string | null, missionId: string) {
  if (memberId === null) return null;
  const { rows } = await orgQuery<{ id: string; status: ClaimStatus }>(
    db,
    scope,
    "select id, status from mission_claims where org_id = $1 and mission_id = $2 and member_id = $3",
    [missionId, memberId],
  );
  return rows[0] ?? null;
}

async function detail(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  memberId: string | null,
  missionId: string,
  now: Date,
): Promise<MissionDetail | null> {
  const m = await readMission(db, scope, missionId, now);
  if (!m) return null;
  const mine = await myClaimOn(db, scope, memberId, missionId);
  const [item] = await decorate(db, scope, ctx, memberId, [{ ...m, myClaim: mine }]);
  const pendingClaims = item.canManage ? await listPendingClaims(db, scope, missionId) : null;
  return { ...item, pendingClaims };
}

/** One mission, open or closed, of the scope org. */
export async function readMissionDetail(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  id: string,
  now: Date = new Date(),
): Promise<MissionResult<{ mission: MissionDetail }>> {
  if (!(await readPointsSettings(db, scope)).enabled) return POINTS_OFF;
  const me = await myMemberId(db, scope, ctx.sub, ctx.access);
  const mission = await detail(db, scope, ctx, me, id, now);
  return mission ? { ok: true, status: 200, value: { mission } } : POINTS_NOT_FOUND;
}

/** PTS-06: a Manager+ creates a mission; the reward is checked against the creator's per-grant cap. */
export async function createMission(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx & { tier: "manager" | "admin" },
  input: MissionCreateBody,
  now: Date = new Date(),
): Promise<MissionResult<{ mission: MissionDetail }>> {
  return withTx(pool, async (c) => {
    const settings = await readPointsSettings(c, scope);
    if (!settings.enabled) return POINTS_OFF;
    const me = await myMemberId(c, scope, ctx.sub, ctx.access);
    if (me === null) return NO_MEMBER;
    const cap = missionRewardCap(ctx.tier, settings);
    if (input.rewardPoints > cap) {
      return {
        ok: false,
        status: 422,
        code: "grant_limit",
        limit: "per_grant",
        cap,
        remaining: null,
      };
    }
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `insert into missions (org_id, title, description, link, reward_points, max_claimants, due_date, created_by)
       select o.org_id, $2::text, $3::text, $4::text, $5::int, $6::int, $7::date, $8::uuid
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       returning id`,
      [
        input.title,
        input.description ?? "",
        input.link ?? null,
        input.rewardPoints,
        input.maxClaimants ?? null,
        input.dueDate ?? null,
        me,
      ],
    );
    const id = rows[0].id;
    await writeAudit(c, scope, {
      actorSub: ctx.sub,
      action: "mission.create",
      entity: "missions",
      entityId: id,
    });
    const mission = await detail(c, scope, ctx, me, id, now);
    if (!mission) throw new Error("mission create: row not readable");
    return { ok: true, status: 201, value: { mission } };
  });
}

type Locked = {
  created_by: string;
  status: "open" | "closed";
  title: string;
  description: string;
  link: string | null;
  reward_points: number;
  max_claimants: number | null;
  due_date: string | null;
};

const lockMission = async (db: Db, scope: OrgScope, id: string): Promise<Locked | null> =>
  (
    await orgQuery<Locked>(
      db,
      scope,
      `select created_by, status, title, description, link, reward_points, max_claimants,
         to_char(due_date, 'YYYY-MM-DD') as due_date
       from missions where org_id = $1 and id = $2 for update`,
      [id],
    )
  ).rows[0] ?? null;

const EDIT_COLUMNS = {
  title: "title",
  description: "description",
  link: "link",
  rewardPoints: "reward_points",
  maxClaimants: "max_claimants",
  dueDate: "due_date",
} as const;

/** PTS-06: the creator (or an Admin) edits an open mission. Only changed fields are written and audited (names only). */
export async function editMission(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx & { tier: "manager" | "admin" },
  id: string,
  input: MissionEditBody,
  now: Date = new Date(),
): Promise<MissionResult<{ mission: MissionDetail }>> {
  return withTx(pool, async (c) => {
    const settings = await readPointsSettings(c, scope);
    if (!settings.enabled) return POINTS_OFF;
    const row = await lockMission(c, scope, id);
    if (!row) return POINTS_NOT_FOUND;
    const me = await myMemberId(c, scope, ctx.sub, ctx.access);
    if (!mayManageMission({ tier: ctx.tier, memberId: me }, row.created_by)) return NOT_ALLOWED;
    if (row.status === "closed") return refuse(409, "mission_closed");
    if (input.rewardPoints !== undefined) {
      const cap = missionRewardCap(ctx.tier, settings);
      if (input.rewardPoints > cap) {
        return {
          ok: false,
          status: 422,
          code: "grant_limit",
          limit: "per_grant",
          cap,
          remaining: null,
        };
      }
    }
    const current: Record<keyof typeof EDIT_COLUMNS, unknown> = {
      title: row.title,
      description: row.description,
      link: row.link,
      rewardPoints: row.reward_points,
      maxClaimants: row.max_claimants,
      dueDate: row.due_date,
    };
    const changed = (Object.keys(EDIT_COLUMNS) as (keyof typeof EDIT_COLUMNS)[]).filter(
      (k) => input[k] !== undefined && input[k] !== current[k],
    );
    if (changed.length > 0) {
      const sets = changed.map((k, i) => `${EDIT_COLUMNS[k]} = $${i + 3}`);
      await orgQuery(
        c,
        scope,
        `update missions set ${sets.join(", ")} where org_id = $1 and id = $2`,
        [id, ...changed.map((k) => input[k])],
      );
      await writeAudit(c, scope, {
        actorSub: ctx.sub,
        action: "mission.edit",
        entity: "missions",
        entityId: id,
        meta: { changed },
      });
    }
    const mission = await detail(c, scope, ctx, me, id, now);
    if (!mission) throw new Error("mission edit: row not readable");
    return { ok: true, status: 200, value: { mission } };
  });
}

/** PTS-06: the creator (or an Admin) closes a mission; never deleted. A repeat close writes nothing. */
export async function closeMission(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx & { tier: "manager" | "admin" },
  id: string,
  now: Date = new Date(),
): Promise<MissionResult<{ mission: MissionDetail }>> {
  return withTx(pool, async (c) => {
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
    const row = await lockMission(c, scope, id);
    if (!row) return POINTS_NOT_FOUND;
    const me = await myMemberId(c, scope, ctx.sub, ctx.access);
    if (!mayManageMission({ tier: ctx.tier, memberId: me }, row.created_by)) return NOT_ALLOWED;
    if (row.status === "open") {
      await orgQuery(
        c,
        scope,
        "update missions set status = 'closed', closed_at = now() where org_id = $1 and id = $2",
        [id],
      );
      await writeAudit(c, scope, {
        actorSub: ctx.sub,
        action: "mission.close",
        entity: "missions",
        entityId: id,
      });
    }
    const mission = await detail(c, scope, ctx, me, id, now);
    if (!mission) throw new Error("mission close: row not readable");
    return { ok: true, status: 200, value: { mission } };
  });
}

const CLAIM_SELECT = `select k.id, k.status, k.note, to_char(k.created_at at time zone 'UTC', ${ISO}) as created_at,
  to_char(k.decided_at at time zone 'UTC', ${ISO}) as decided_at,
  m.id as mission_id, m.title, m.status as mission_status, m.reward_points
  from mission_claims k join missions m on m.org_id = k.org_id and m.id = k.mission_id`;

async function readClaim(db: Db, scope: OrgScope, claimId: string): Promise<MyClaim> {
  const { rows } = await orgQuery<any>(
    db,
    scope,
    `${CLAIM_SELECT} where k.org_id = $1 and k.id = $2`,
    [claimId],
  );
  const r = rows[0];
  if (!r) throw new Error("mission claim: row not readable");
  return {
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
  };
}

/**
 * PTS-06 "Done": one pending claim per member per mission. The mission row is locked first and the taken count is read in
 * a separate statement after the lock (a fresh READ COMMITTED snapshot), so two parallel claims on the last slot cannot
 * both pass. No audit (OQ-147) and no notification (OQ-142).
 */
export async function claimMission(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx,
  id: string,
  now: Date = new Date(),
): Promise<MissionResult<{ claim: MyClaim }>> {
  return withTx(pool, async (c) => {
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
    if (ctx.access === "super_admin") return NO_MEMBER;
    const { rows: mrows } = await orgQuery<{
      id: string;
      status: string;
      left_org_at: unknown;
      removal_requested_at: unknown;
    }>(
      c,
      scope,
      `select id, status, left_org_at, removal_requested_at from members
       where org_id = $1 and sub = $2 for key share`,
      [ctx.sub],
    );
    const me = mrows[0];
    if (!me) return NO_MEMBER;
    if (me.status !== "active" || me.left_org_at !== null || me.removal_requested_at !== null) {
      return refuse(422, "member_not_assignable");
    }
    const locked = await orgQuery<{ created_by: string }>(
      c,
      scope,
      "select created_by from missions where org_id = $1 and id = $2 for update",
      [id],
    );
    if (!locked.rows[0]) return POINTS_NOT_FOUND;
    const { rows: acc } = await orgQuery<{ accepts: boolean }>(
      c,
      scope,
      `select ${acceptsClaimsSql("$3")} as accepts from missions m where m.org_id = $1 and m.id = $2`,
      [id, workDateUtc7(now)],
    );
    if (locked.rows[0].created_by === me.id) return refuse(422, "own_mission");
    if (await myClaimOn(c, scope, me.id, id)) return refuse(409, "already_claimed");
    if (!acc[0].accepts) return refuse(409, "mission_closed");
    const { rows } = await orgQuery<{ id: string }>(
      c,
      scope,
      `insert into mission_claims (org_id, mission_id, member_id)
       select o.org_id, $2::uuid, $3::uuid from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       returning id`,
      [id, me.id],
    );
    return { ok: true, status: 201, value: { claim: await readClaim(c, scope, rows[0].id) } };
  });
}

/** PTS-06: the member withdraws their own pending claim; a repeat is a no-op. No audit. */
export async function withdrawClaim(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx,
  id: string,
): Promise<MissionResult<{ claim: MyClaim }>> {
  return withTx(pool, async (c) => {
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
    const me = await myMemberId(c, scope, ctx.sub, ctx.access);
    if (me === null) return NO_MEMBER;
    const m = await orgQuery(c, scope, "select id from missions where org_id = $1 and id = $2", [
      id,
    ]);
    if (!m.rows[0]) return POINTS_NOT_FOUND;
    const { rows } = await orgQuery<{ id: string; status: ClaimStatus }>(
      c,
      scope,
      `select id, status from mission_claims
       where org_id = $1 and mission_id = $2 and member_id = $3 for update`,
      [id, me],
    );
    const claim = rows[0];
    if (!claim) return POINTS_NOT_FOUND;
    if (claim.status !== "withdrawn") {
      if (claim.status !== "pending") return refuse(409, "claim_not_pending");
      await orgQuery(
        c,
        scope,
        "update mission_claims set status = 'withdrawn' where org_id = $1 and id = $2",
        [claim.id],
      );
    }
    return { ok: true, status: 200, value: { claim: await readClaim(c, scope, claim.id) } };
  });
}

/**
 * PTS-06 bulk decide, one transaction. Lock order (fixed, no deadlock): grantor advisory lock, mission row, claim rows by
 * id. Every claim ends as `done` or `skipped` (DEV-14); skips are results, not HTTP errors. An approval is a conditional
 * update of a pending claim and then one ledger row (`ref` = claim id); a claim already in the target state is a replay
 * and returns the stored ledger id. Approvals count against the Manager's weekly budget (PTS-03, D209). Each claim actually decided
 * (not a replay or skip) notifies its claimant once (NTF-01, OQ-142), written last in the same transaction; the decider
 * is never notified.
 */
export async function decideClaims(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx & { tier: "manager" | "admin" },
  id: string,
  input: DecideBody & { note: string | null },
  now: Date = new Date(),
): Promise<MissionResult<DecideReport>> {
  return withTx(pool, async (c) => {
    await lockGrantor(c, scope, ctx.sub);
    const settings = await readPointsSettings(c, scope);
    if (!settings.enabled) return POINTS_OFF;
    const { rows: mrows } = await orgQuery<{
      created_by: string;
      title: string;
      reward_points: number;
    }>(
      c,
      scope,
      "select created_by, title, reward_points from missions where org_id = $1 and id = $2 for share",
      [id],
    );
    const mission = mrows[0];
    if (!mission) return POINTS_NOT_FOUND;
    const me = await myMemberId(c, scope, ctx.sub, ctx.access);
    if (!mayManageMission({ tier: ctx.tier, memberId: me }, mission.created_by)) return NOT_ALLOWED;
    const { rows: krows } = await orgQuery<{
      id: string;
      member_id: string;
      sub: string | null;
      status: ClaimStatus;
      member_status: string;
      left_org_at: unknown;
      removal_requested_at: unknown;
    }>(
      c,
      scope,
      `select k.id, k.member_id, mb.sub, k.status, mb.status as member_status, mb.left_org_at, mb.removal_requested_at
       from mission_claims k join members mb on mb.org_id = k.org_id and mb.id = k.member_id
       where k.org_id = $1 and k.mission_id = $2 and k.id = any($3::uuid[])
       order by k.id for update of k`,
      [id, input.claimIds],
    );
    const claims = new Map(krows.map((k) => [k.id, k]));
    const approve = input.decision === "approve";
    const target = approve ? "approved" : "rejected";
    let remaining =
      ctx.tier === "manager"
        ? remainingBudget(settings.managerWeeklyBudget, await usedInWeek(c, scope, ctx.sub, now))
        : null;
    const report: DecideReport = {
      decision: input.decision,
      requested: input.claimIds.length,
      done: [],
      skipped: [],
      remaining: null,
    };
    const events: NotificationEvent[] = [];
    for (const claimId of input.claimIds) {
      const k = claims.get(claimId);
      if (!k) {
        report.skipped.push({ id: claimId, code: "not_found" });
        continue;
      }
      if (k.status === target) {
        let ledgerEntryId: string | null = null;
        if (approve) {
          const row = await findLedgerRowByKey(c, scope, k.member_id, "mission", claimId);
          if (!row) throw new Error("mission claim: approved claim without a ledger row");
          ledgerEntryId = row.id;
        }
        report.done.push({ id: claimId, ledgerEntryId, replay: true });
        continue;
      }
      if (k.status !== "pending") {
        report.skipped.push({ id: claimId, code: "not_pending" });
        continue;
      }
      if (approve) {
        if (k.member_id === me || (k.sub !== null && k.sub === ctx.sub)) {
          report.skipped.push({ id: claimId, code: "own_claim" });
          continue;
        }
        if (
          k.member_status !== "active" ||
          k.left_org_at !== null ||
          k.removal_requested_at !== null
        ) {
          report.skipped.push({ id: claimId, code: "member_not_assignable" });
          continue;
        }
        if (remaining !== null && mission.reward_points > remaining) {
          report.skipped.push({ id: claimId, code: "over_budget" });
          continue;
        }
      }
      const { rows: upd } = await orgQuery<{ id: string }>(
        c,
        scope,
        `update mission_claims set status = $3, decided_by = $4, decided_at = now(), note = $5
         where org_id = $1 and id = $2 and status = 'pending' returning id`,
        [claimId, target, me, input.note],
      );
      if (!upd[0]) {
        report.skipped.push({ id: claimId, code: "not_pending" });
        continue;
      }
      let ledgerEntryId: string | null = null;
      if (approve) {
        const ins = await insertLedgerRow(c, scope, {
          memberId: k.member_id,
          amount: mission.reward_points,
          source: "mission",
          ref: claimId,
          reason: mission.title,
          actor: ctx.sub,
        });
        const row = ins.inserted
          ? ins.row
          : await findLedgerRowByKey(c, scope, k.member_id, "mission", claimId);
        if (!row) throw new Error("mission claim: ledger row neither inserted nor found");
        ledgerEntryId = row.id;
        if (remaining !== null) remaining -= mission.reward_points;
      }
      await writeAudit(c, scope, {
        actorSub: ctx.sub,
        action: "mission.claim_decide",
        entity: "mission_claims",
        entityId: claimId,
        meta: approve
          ? {
              missionId: id,
              memberId: k.member_id,
              decision: "approve",
              amount: mission.reward_points,
              ledgerEntryId,
            }
          : { missionId: id, memberId: k.member_id, decision: "reject" },
      });
      events.push(
        missionClaimDecided(k.member_id, claimId, target, {
          mission: mission.title,
          amount: mission.reward_points,
          note: input.note,
        }),
      );
      report.done.push({ id: claimId, ledgerEntryId, replay: false });
    }
    await writeNotifications(c, scope, ctx.sub, events);
    report.remaining = remaining;
    return { ok: true, status: 200, value: report };
  });
}
