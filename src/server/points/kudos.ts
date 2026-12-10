import "server-only";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import {
  POINTS_OFF,
  POINTS_NOT_FOUND,
  type PointsPage,
  type PageQuery,
} from "@/server/points/history";
import type { PointsNotFound, PointsOff } from "@/server/points/history";
import { insertLedgerRow } from "@/server/points/ledger";
import { readPointsSettings } from "@/server/points/settings";
import { ISO } from "@/server/requests/requests";
import {
  checkKudosLimits,
  kudosWindowsUtc7,
  remainingKudos,
  type KudosBudgetDto,
  type KudosSendResponse,
  type SentKudosItem,
} from "@/lib/points/kudos";
import type { PointsSettings } from "@/lib/points/settings";
import { kudosReceived } from "@/lib/notifications/build";
import type { KudosInput } from "@/lib/validate/points";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };
type Access = "member" | "super_admin";
type Ctx = { sub: string; access: Access };

export type NoLinkedMember = { ok: false; status: 422; code: "no_linked_member" };
const NO_LINKED_MEMBER: NoLinkedMember = { ok: false, status: 422, code: "no_linked_member" };

type SenderRow = {
  id: string;
  display_name: string | null;
  status: string;
  left_org_at: unknown;
  removal_requested_at: unknown;
};

const notActive = (m: Pick<SenderRow, "status" | "left_org_at" | "removal_requested_at">) =>
  m.status !== "active" || m.left_org_at !== null || m.removal_requested_at !== null;

async function senderOf(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  lock: boolean,
): Promise<SenderRow | null> {
  if (ctx.access === "super_admin") return null;
  const { rows } = await orgQuery<SenderRow>(
    db,
    scope,
    `select id, display_name, status, left_org_at, removal_requested_at from members
     where org_id = $1 and sub = $2${lock ? " for key share" : ""}`,
    [ctx.sub],
  );
  return rows[0] ?? null;
}

/**
 * One sender's budget is checked and spent under this transaction-scoped lock. Take it first in the transaction,
 * before the pair lock; nothing takes a sender lock while holding a pair lock, so there is no cycle.
 */
async function lockKudosSender(db: Db, scope: OrgScope, sub: string): Promise<void> {
  await orgQuery(
    db,
    scope,
    `select pg_advisory_xact_lock(hashtextextended('simap.kudos_send:' || o.org_id::text || ':' || $2, 0))
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    [sub],
  );
}

/** A -> B and B -> A share one pair limit, so both take this lock on the sorted pair (after the sender lock). */
async function lockKudosPair(db: Db, scope: OrgScope, a: string, b: string): Promise<void> {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  await orgQuery(
    db,
    scope,
    `select pg_advisory_xact_lock(hashtextextended('simap.kudos_pair:' || o.org_id::text || ':' || $2, 0))
     from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
    [`${lo}:${hi}`],
  );
}

async function countSentThisWeek(
  db: Db,
  scope: OrgScope,
  memberId: string,
  weekStart: string,
): Promise<number> {
  const { rows } = await orgQuery<{ n: number }>(
    db,
    scope,
    `select count(*)::int as n from kudos where org_id = $1 and from_member_id = $2 and week = $3::date`,
    [memberId, weekStart],
  );
  return rows[0].n;
}

async function countPair(
  db: Db,
  scope: OrgScope,
  a: string,
  b: string,
  from: string,
  to: string,
): Promise<number> {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  const { rows } = await orgQuery<{ n: number }>(
    db,
    scope,
    `select count(*)::int as n from kudos
     where org_id = $1 and least(from_member_id, to_member_id) = $2::uuid
       and greatest(from_member_id, to_member_id) = $3::uuid
       and created_at >= $4::timestamptz and created_at < $5::timestamptz`,
    [lo, hi, from, to],
  );
  return rows[0].n;
}

/** The one budget computation: send (after its insert) and the GET both call it, so they cannot disagree. */
async function budgetOf(
  db: Db,
  scope: OrgScope,
  memberId: string,
  settings: PointsSettings,
  now: Date,
): Promise<KudosBudgetDto> {
  const w = kudosWindowsUtc7(now);
  const used = await countSentThisWeek(db, scope, memberId, w.weekStart);
  return {
    weeklyBudget: settings.kudosWeeklyBudget,
    used,
    remaining: remainingKudos(settings.kudosWeeklyBudget, used),
    points: settings.kudosPoints,
    weekStart: w.weekStart,
    resetsAt: w.resetsAt,
  };
}

type KudosRow = {
  id: string;
  from_member_id: string;
  to_id: string;
  to_name: string | null;
  reason: string;
  points: number;
  created_at: string;
};

const KUDOS_COLUMNS = `k.id, k.from_member_id, k.to_member_id as to_id, t.display_name as to_name, k.reason, k.points,
  to_char(k.created_at at time zone 'UTC', ${ISO}) as created_at`;

const toItem = (r: KudosRow): SentKudosItem => ({
  id: r.id,
  to: { id: r.to_id, displayName: r.to_name },
  reason: r.reason,
  points: r.points,
  createdAt: r.created_at,
});

export type KudosSendResult =
  | { ok: true; status: 201 | 200; value: KudosSendResponse }
  | PointsOff
  | PointsNotFound
  | NoLinkedMember
  | { ok: false; status: 422; code: "self_kudos" | "member_not_assignable" }
  | { ok: false; status: 409; code: "not_allowed" }
  | { ok: false; status: 422; code: "kudos_budget"; cap: number; remaining: 0 }
  | { ok: false; status: 422; code: "kudos_pair_limit"; cap: number };

/**
 * PTS-07: an active member thanks an active member of the org. One transaction; every check runs before the insert,
 * after it only the ledger row and the notification (R7). No audit row (OQ-147). The browser request id is the kudos
 * id and the ledger `ref` (D168): a repeat by the same sender writes nothing and returns the first result, even when
 * the limits are used up now. `ctx` is the verified token's; the recipient is looked up in the scope org only.
 */
export async function sendKudos(
  pool: TxPool,
  scope: OrgScope,
  ctx: Ctx,
  input: KudosInput,
  now: Date = new Date(),
): Promise<KudosSendResult> {
  return withTx(pool, async (c): Promise<KudosSendResult> => {
    await lockKudosSender(c, scope, ctx.sub);
    const settings = await readPointsSettings(c, scope);
    if (!settings.enabled) return POINTS_OFF;
    const sender = await senderOf(c, scope, ctx, true);
    if (!sender) return NO_LINKED_MEMBER;

    const replay = async (): Promise<KudosSendResult | null> => {
      const { rows } = await orgQuery<KudosRow>(
        c,
        scope,
        `select ${KUDOS_COLUMNS} from kudos k
         join members t on t.org_id = k.org_id and t.id = k.to_member_id
         where k.org_id = $1 and k.id = $2`,
        [input.requestId],
      );
      const prior = rows[0];
      if (!prior) return null;
      if (prior.from_member_id !== sender.id)
        return { ok: false, status: 409, code: "not_allowed" };
      return {
        ok: true,
        status: 200,
        value: { kudos: toItem(prior), budget: await budgetOf(c, scope, sender.id, settings, now) },
      };
    };
    const first = await replay();
    if (first) return first;

    const { rows } = await orgQuery<SenderRow>(
      c,
      scope,
      `select id, display_name, status, left_org_at, removal_requested_at from members
       where org_id = $1 and id = $2 for key share`,
      [input.memberId],
    );
    const to = rows[0];
    if (!to) return POINTS_NOT_FOUND;
    if (to.id === sender.id) return { ok: false, status: 422, code: "self_kudos" };
    if (notActive(sender) || notActive(to)) {
      return { ok: false, status: 422, code: "member_not_assignable" };
    }

    await lockKudosPair(c, scope, sender.id, to.id);
    const w = kudosWindowsUtc7(now);
    const limit = checkKudosLimits({
      self: false,
      weeklyBudget: settings.kudosWeeklyBudget,
      usedThisWeek: await countSentThisWeek(c, scope, sender.id, w.weekStart),
      pairLimit: settings.kudosPairLimit,
      pairCount: await countPair(c, scope, sender.id, to.id, w.pairFrom, w.pairTo),
    });
    if (!limit.ok) {
      if (limit.code === "kudos_budget") {
        return { ok: false, status: 422, code: "kudos_budget", cap: limit.cap, remaining: 0 };
      }
      if (limit.code === "kudos_pair_limit") {
        return { ok: false, status: 422, code: "kudos_pair_limit", cap: limit.cap };
      }
      return { ok: false, status: 422, code: "self_kudos" };
    }

    const ins = await orgQuery<{ created_at: string }>(
      c,
      scope,
      `insert into kudos (org_id, id, from_member_id, to_member_id, reason, points, week, created_at)
       select o.org_id, $2::uuid, $3::uuid, $4::uuid, $5::text, $6::int, $7::date, $8::timestamptz
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id, id) do nothing
       returning to_char(created_at at time zone 'UTC', ${ISO}) as created_at`,
      [
        input.requestId,
        sender.id,
        to.id,
        input.reason,
        settings.kudosPoints,
        w.weekStart,
        now.toISOString(),
      ],
    );
    if (ins.rows.length === 0) {
      // A parallel send by another sender took the id; the replay lookup now answers 409.
      const again = await replay();
      if (again) return again;
      throw new Error("kudos: insert conflict without a row");
    }
    const led = await insertLedgerRow(c, scope, {
      memberId: to.id,
      amount: settings.kudosPoints,
      source: "kudos",
      ref: input.requestId,
      reason: input.reason,
      actor: ctx.sub,
    });
    if (!led.inserted) throw new Error("kudos: ledger insert conflict");
    await writeNotifications(c, scope, ctx.sub, [
      kudosReceived(to.id, led.row.id, {
        amount: settings.kudosPoints,
        sender: sender.display_name,
      }),
    ]);
    return {
      ok: true,
      status: 201,
      value: {
        kudos: {
          id: input.requestId,
          to: { id: to.id, displayName: to.display_name },
          reason: input.reason,
          points: settings.kudosPoints,
          createdAt: ins.rows[0].created_at,
        },
        budget: await budgetOf(c, scope, sender.id, settings, now),
      },
    };
  });
}

/** PTS-07: what the dialog shows. No lock: the figure is advisory and send re-checks under the lock. */
export async function readKudosBudget(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  now: Date = new Date(),
): Promise<{ ok: true; value: KudosBudgetDto } | PointsOff | NoLinkedMember> {
  const settings = await readPointsSettings(db, scope);
  if (!settings.enabled) return POINTS_OFF;
  const sender = await senderOf(db, scope, ctx, false);
  if (!sender) return NO_LINKED_MEMBER;
  return { ok: true, value: await budgetOf(db, scope, sender.id, settings, now) };
}

/** The caller's own sent kudos, newest first (keyset on `before` = the id of the last item). Empty for a caller with no member row. */
export async function listSentKudos(
  db: Db,
  scope: OrgScope,
  ctx: Ctx,
  q: PageQuery,
): Promise<{ ok: true; value: PointsPage<SentKudosItem> } | PointsOff> {
  const settings = await readPointsSettings(db, scope);
  if (!settings.enabled) return POINTS_OFF;
  const sender = await senderOf(db, scope, ctx, false);
  if (!sender) return { ok: true, value: { items: [], nextCursor: null } };
  const { rows } = await orgQuery<KudosRow>(
    db,
    scope,
    `select ${KUDOS_COLUMNS}
     from kudos k join members t on t.org_id = k.org_id and t.id = k.to_member_id
     where k.org_id = $1 and k.from_member_id = $2
       and ($3::uuid is null or (k.created_at, k.id) < (select c.created_at, c.id from kudos c
            where c.org_id = $1 and c.from_member_id = $2 and c.id = $3::uuid))
     order by k.created_at desc, k.id desc limit $4`,
    [sender.id, q.before, q.limit + 1],
  );
  const more = rows.length > q.limit;
  const kept = more ? rows.slice(0, q.limit) : rows;
  return {
    ok: true,
    value: { items: kept.map(toItem), nextCursor: more ? kept[kept.length - 1].id : null },
  };
}
