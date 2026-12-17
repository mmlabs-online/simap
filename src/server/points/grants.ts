import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { insertLedgerRow, findLedgerRowByKey } from "@/server/points/ledger";
import { POINTS_OFF, POINTS_NOT_FOUND, readHistoryEntry } from "@/server/points/history";
import type { PointsNotFound, PointsOff } from "@/server/points/history";
import { readPointsSettings } from "@/server/points/settings";
import { classifyGrantTarget } from "@/lib/points/bulk-grant";
import { checkGrantLimit, remainingBudget } from "@/lib/points/limits";
import { weekEarnMonthsUtc7, weekWindowUtc7 } from "@/lib/points/week";
import type { PointsHistoryItem } from "@/lib/points/history";
import { pointsGranted } from "@/lib/notifications/build";
import type { GrantInput } from "@/lib/validate/points";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type GrantTier = "manager" | "admin";

export type GrantLimits = {
  perGrantCap: number;
  weeklyBudget: number | null;
  /** Deprecated alias of `weeklyBudget` for tabs loaded before D209. */
  monthlyBudget: number | null;
  used: number | null;
  remaining: number | null;
};

/**
 * The grantor's grant and mission rows in the UTC+7 ISO week (PTS-03, OQ-136, D209); a reversal never changes it (no
 * refund). The earn months are an index prefilter; the sum is clamped to the integer ceiling.
 */
export async function usedInWeek(db: Db, scope: OrgScope, sub: string, now: Date): Promise<number> {
  const w = weekWindowUtc7(now);
  const r = await orgQuery(
    db,
    scope,
    `select least(coalesce(sum(amount), 0), 2147483647)::int as used from points_ledger
     where org_id = $1 and actor = $2 and source in ('grant', 'mission')
       and earn_month = any($3::date[]) and created_at >= $4::timestamptz and created_at < $5::timestamptz`,
    [sub, weekEarnMonthsUtc7(now), w.from, w.to],
  );
  return r.rows[0].used;
}

/**
 * One grantor's budget is checked and spent under this transaction-scoped lock (grants and mission approvals share it);
 * no row lock on both members, so no deadlock. Take it first in the transaction.
 */
export async function lockGrantor(db: Db, scope: OrgScope, sub: string): Promise<void> {
  await orgQuery(
    db,
    scope,
    `select pg_advisory_xact_lock(hashtextextended('simap.points_grant:' || o.org_id::text || ':' || $2, 0))
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    [sub],
  );
}

/** PTS-05: the caps and the Manager's remaining weekly budget for the grant dialog. Admin has no budget. */
export async function readGrantLimits(
  db: Db,
  scope: OrgScope,
  sub: string,
  tier: GrantTier,
  now: Date = new Date(),
): Promise<{ ok: true; value: GrantLimits } | PointsOff> {
  const s = await readPointsSettings(db, scope);
  if (!s.enabled) return POINTS_OFF;
  if (tier === "admin") {
    return {
      ok: true,
      value: {
        perGrantCap: s.adminGrantCap,
        weeklyBudget: null,
        monthlyBudget: null,
        used: null,
        remaining: null,
      },
    };
  }
  const used = await usedInWeek(db, scope, sub, now);
  return {
    ok: true,
    value: {
      perGrantCap: s.managerGrantCap,
      weeklyBudget: s.managerWeeklyBudget,
      monthlyBudget: s.managerWeeklyBudget,
      used,
      remaining: remainingBudget(s.managerWeeklyBudget, used),
    },
  };
}

export type GrantResult =
  | { ok: true; status: 201 | 200; entry: PointsHistoryItem }
  | PointsOff
  | PointsNotFound
  | { ok: false; status: 422; code: "self_grant" | "member_not_assignable" }
  | { ok: false; status: 409; code: "not_allowed" }
  | {
      ok: false;
      status: 422;
      code: "grant_limit";
      limit: "per_grant" | "weekly";
      cap: number;
      remaining: number | null;
    };

/**
 * PTS-03 / PTS-01: a Manager+ grants points to an active member of the org. One transaction; every check runs before
 * the insert, after it only audit and notification (R7). The request id is the row's `ref`: a repeat returns the first
 * result and writes nothing (D168). `ctx.sub` and `ctx.tier` are the verified token's; the member id is looked up in
 * the scope org.
 */
export async function grantPoints(
  pool: TxPool,
  scope: OrgScope,
  ctx: { sub: string; tier: GrantTier },
  input: GrantInput,
  now: Date = new Date(),
): Promise<GrantResult> {
  return withTx(pool, async (c) => {
    await lockGrantor(c, scope, ctx.sub);
    const settings = await readPointsSettings(c, scope);
    if (!settings.enabled) return POINTS_OFF;
    const { rows } = await orgQuery<{
      id: string;
      sub: string;
      status: string;
      left_org_at: unknown;
      removal_requested_at: unknown;
    }>(
      c,
      scope,
      `select id, sub, status, left_org_at, removal_requested_at from members
       where org_id = $1 and id = $2 for key share`,
      [input.memberId],
    );
    const member = rows[0];
    const prior = member
      ? await findLedgerRowByKey(c, scope, member.id, "grant", input.requestId)
      : null;
    const kind = classifyGrantTarget({ member, callerSub: ctx.sub, prior });
    if (kind === "not_found" || !member) return POINTS_NOT_FOUND;
    if (kind === "self_grant") return { ok: false, status: 422, code: "self_grant" };
    if (kind === "not_allowed") return { ok: false, status: 409, code: "not_allowed" };
    if (kind === "replay" && prior) {
      const entry = await readHistoryEntry(c, scope, prior.id);
      if (!entry) throw new Error("points grant replay: row not readable");
      return { ok: true, status: 200, entry };
    }
    if (kind === "inactive") return { ok: false, status: 422, code: "member_not_assignable" };
    const usedThisWeek = ctx.tier === "admin" ? 0 : await usedInWeek(c, scope, ctx.sub, now);
    const limit = checkGrantLimit({
      tier: ctx.tier,
      amount: input.amount,
      settings,
      usedThisWeek,
    });
    if (!limit.ok) {
      return {
        ok: false,
        status: 422,
        code: "grant_limit",
        limit: limit.limit,
        cap: limit.cap,
        remaining: limit.remaining,
      };
    }
    const ins = await insertLedgerRow(c, scope, {
      memberId: member.id,
      amount: input.amount,
      source: "grant",
      ref: input.requestId,
      reason: input.reason,
      actor: ctx.sub,
    });
    if (!ins.inserted) throw new Error("points grant: insert conflict after the replay lookup");
    await writeAudit(c, scope, {
      actorSub: ctx.sub,
      action: "points.grant",
      entity: "points_ledger",
      entityId: ins.row.id,
      meta: { memberId: member.id, amount: input.amount },
    });
    await writeNotifications(c, scope, ctx.sub, [
      pointsGranted(member.id, ins.row.id, input.amount, input.reason),
    ]);
    const entry = await readHistoryEntry(c, scope, ins.row.id);
    if (!entry) throw new Error("points grant: row not readable");
    return { ok: true, status: 201, entry };
  });
}
