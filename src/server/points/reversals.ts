import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { writeNotifications } from "@/server/notifications/write";
import { insertLedgerRow, findLedgerRowByKey } from "@/server/points/ledger";
import { POINTS_OFF, POINTS_NOT_FOUND, readHistoryEntry } from "@/server/points/history";
import type { PointsNotFound, PointsOff } from "@/server/points/history";
import { readPointsSettings } from "@/server/points/settings";
import { isNotReversible } from "@/lib/points/sources";
import type { PointsHistoryItem } from "@/lib/points/history";
import { pointsReversed } from "@/lib/notifications/build";
import type { ReversalInput } from "@/lib/validate/points";

export type ReversalResult =
  | { ok: true; status: 201 | 200; entry: PointsHistoryItem }
  | PointsOff
  | PointsNotFound
  | { ok: false; status: 422; code: "not_reversible" }
  | { ok: false; status: 409; code: "already_reversed" };

/**
 * PTS-03 / OQ-149: an Admin reverses one whole ledger row of the org. The amount and the member come from the locked
 * row, never from the request. Purchases and reversals cannot be reversed; the spend balance may go below zero. The
 * request id is the reversal's `ref` (D168). Checks run before the insert, audit and notification after it (R7).
 */
export async function reversePoints(
  pool: TxPool,
  scope: OrgScope,
  ctx: { sub: string },
  input: ReversalInput,
): Promise<ReversalResult> {
  try {
    return await withTx(pool, async (c): Promise<ReversalResult> => {
      const { rows } = await orgQuery<{
        id: string;
        member_id: string;
        amount: number;
        source: string;
      }>(
        c,
        scope,
        "select id, member_id, amount, source from points_ledger where org_id = $1 and id = $2 for update",
        [input.ledgerId],
      );
      const original = rows[0];
      if (!original) return POINTS_NOT_FOUND;
      if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
      const prior = await findLedgerRowByKey(
        c,
        scope,
        original.member_id,
        "reversal",
        input.requestId,
      );
      if (prior) {
        const entry = await readHistoryEntry(c, scope, prior.id);
        if (!entry) throw new Error("points reversal replay: row not readable");
        return { ok: true, status: 200, entry };
      }
      if (isNotReversible(original.source)) {
        return { ok: false, status: 422, code: "not_reversible" };
      }
      const done = await orgQuery(
        c,
        scope,
        "select 1 from points_ledger where org_id = $1 and reverses = $2",
        [original.id],
      );
      if (done.rows.length > 0) return { ok: false, status: 409, code: "already_reversed" };
      const ins = await insertLedgerRow(c, scope, {
        memberId: original.member_id,
        amount: -original.amount,
        source: "reversal",
        ref: input.requestId,
        reason: input.reason,
        actor: ctx.sub,
        reverses: original.id,
      });
      if (!ins.inserted) return { ok: false, status: 409, code: "already_reversed" };
      await writeAudit(c, scope, {
        actorSub: ctx.sub,
        action: "points.reverse",
        entity: "points_ledger",
        entityId: ins.row.id,
        meta: { memberId: original.member_id, amount: ins.row.amount, reversesId: original.id },
      });
      await writeNotifications(c, scope, ctx.sub, [
        pointsReversed(original.member_id, ins.row.id, Math.abs(ins.row.amount)),
      ]);
      const entry = await readHistoryEntry(c, scope, ins.row.id);
      if (!entry) throw new Error("points reversal: row not readable");
      return { ok: true, status: 201, entry };
    });
  } catch (err) {
    // Defence: the trigger's rule (a whole earned row of the same member) refused a row the checks let through.
    if ((err as { constraint?: string }).constraint === "points_ledger_reversal_rule") {
      return { ok: false, status: 422, code: "not_reversible" };
    }
    throw err;
  }
}
