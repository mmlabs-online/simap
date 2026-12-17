import "server-only";
import { writeAuditMany } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { lockGrantor } from "@/server/points/grants";
import { POINTS_OFF } from "@/server/points/history";
import type { PointsOff } from "@/server/points/history";
import { findLedgerRowsByRef, insertGrantLedgerRows } from "@/server/points/ledger";
import { readPointsSettings } from "@/server/points/settings";
import {
  BULK_GRANT_CHUNK,
  chunk,
  planBulkGrant,
  type BulkGrantPreview,
  type BulkGrantReport,
  type BulkGrantSkip,
  type GrantTargetMember,
} from "@/lib/points/bulk-grant";
import { checkGrantLimit } from "@/lib/points/limits";
import { pointsGranted } from "@/lib/notifications/build";
import type { BulkGrantInput } from "@/lib/validate/points";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type BulkGrantResult =
  | { ok: true; value: BulkGrantReport }
  | PointsOff
  | {
      ok: false;
      status: 422;
      code: "grant_limit";
      limit: "per_grant";
      cap: number;
      remaining: null;
    };

const MEMBER_COLUMNS = "id, sub, status, left_org_at, removal_requested_at";
const GRANTABLE = "status = 'active' and left_org_at is null and removal_requested_at is null";

/**
 * PTS-15 (D217): an Admin grants one amount and reason to many members in one transaction. Every refusal (points off,
 * cap) comes before the first write (R7). The request id is each row's `ref` (D168): members already granted under it
 * by the same caller are reported as granted and written again nowhere. Rows are written set-based in chunks, then
 * audit rows, then notifications for the inserted rows only. `ctx.sub` is the verified token's; the route has already
 * checked the Admin tier.
 */
export async function bulkGrantPoints(
  pool: TxPool,
  scope: OrgScope,
  ctx: { sub: string },
  input: BulkGrantInput,
): Promise<BulkGrantResult> {
  return withTx(pool, async (c) => {
    await lockGrantor(c, scope, ctx.sub);
    const settings = await readPointsSettings(c, scope);
    if (!settings.enabled) return POINTS_OFF;
    const limit = checkGrantLimit({
      tier: "admin",
      amount: input.amount,
      settings,
      usedThisWeek: 0,
    });
    if (!limit.ok) {
      return {
        ok: false,
        status: 422,
        code: "grant_limit",
        limit: "per_grant",
        cap: limit.cap,
        remaining: null,
      };
    }
    const ids = input.target.kind === "ids" ? input.target.memberIds : null;
    const { rows: members } = await orgQuery<GrantTargetMember>(
      c,
      scope,
      ids
        ? `select ${MEMBER_COLUMNS} from members where org_id = $1 and id = any($2::uuid[]) order by id for key share`
        : `select ${MEMBER_COLUMNS} from members where org_id = $1 and ${GRANTABLE} and sub <> $2::uuid
           order by id for key share`,
      [ids ?? ctx.sub],
    );
    const priors = new Map<string, { actor: string }>();
    for (const part of chunk(
      members.map((m) => m.id),
      BULK_GRANT_CHUNK,
    )) {
      for (const p of await findLedgerRowsByRef(c, scope, part, "grant", input.requestId)) {
        priors.set(p.member_id, { actor: p.actor });
      }
    }
    const plan = planBulkGrant({ ids, members, callerSub: ctx.sub, priors });
    const skipped: BulkGrantSkip[] = [...plan.skipped];
    let granted = plan.replayed;
    for (const part of chunk(plan.toInsert, BULK_GRANT_CHUNK)) {
      const inserted = await insertGrantLedgerRows(c, scope, {
        memberIds: part,
        amount: input.amount,
        ref: input.requestId,
        reason: input.reason,
        actor: ctx.sub,
      });
      const got = new Set(inserted.map((r) => r.member_id));
      const lost = part.filter((id) => !got.has(id));
      if (lost.length > 0) {
        // Another request stored the same key between the lookup and the insert; never read 0 rows as a replay.
        const now = new Map(
          (await findLedgerRowsByRef(c, scope, lost, "grant", input.requestId)).map((r) => [
            r.member_id,
            r.actor,
          ]),
        );
        for (const id of lost) {
          const actor = now.get(id);
          if (actor === undefined) throw new Error("bulk grant: insert conflict without a row");
          if (actor === ctx.sub) granted++;
          else skipped.push({ id, code: "not_allowed" });
        }
      }
      granted += inserted.length;
      await writeAuditMany(
        c,
        scope,
        ctx.sub,
        "points.grant",
        "points_ledger",
        inserted.map((r) => ({
          entityId: r.id,
          meta: { memberId: r.member_id, amount: input.amount, bulkRequestId: input.requestId },
        })),
      );
      await writeNotifications(
        c,
        scope,
        ctx.sub,
        inserted.map((r) => pointsGranted(r.member_id, r.id, input.amount, input.reason)),
      );
    }
    return { ok: true, value: { granted, skipped } };
  });
}

/** PTS-15: what `all: true` would grant now (active members other than the caller) and the caller's own member id. */
export async function readBulkGrantPreview(
  db: Db,
  scope: OrgScope,
  sub: string,
): Promise<{ ok: true; value: BulkGrantPreview } | PointsOff> {
  const settings = await readPointsSettings(db, scope);
  if (!settings.enabled) return POINTS_OFF;
  const { rows } = await orgQuery<{ recipients: number; own_member_id: string | null }>(
    db,
    scope,
    `select count(*) filter (where ${GRANTABLE} and sub <> $2::uuid)::int as recipients,
            (array_agg(id) filter (where sub = $2::uuid))[1] as own_member_id
     from members where org_id = $1`,
    [sub],
  );
  return {
    ok: true,
    value: { recipients: rows[0].recipients, ownMemberId: rows[0].own_member_id ?? null },
  };
}
