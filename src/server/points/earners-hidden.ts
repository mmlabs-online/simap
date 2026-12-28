import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import {
  POINTS_NOT_FOUND,
  POINTS_OFF,
  type PointsNotFound,
  type PointsOff,
} from "@/server/points/history";
import { readPointsSettings } from "@/server/points/settings";

/**
 * D253: sets or clears the mark that leaves one member of the org out of both Top Hoa Hậu boards. No ledger row and no
 * notification. Setting the stored value again writes nothing; a change writes one audit row in the same transaction.
 */
export async function setEarnersHidden(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  memberId: string,
  hidden: boolean,
): Promise<{ ok: true; earnersHidden: boolean } | PointsOff | PointsNotFound> {
  return withTx(pool, async (c) => {
    if (!(await readPointsSettings(c, scope)).enabled) return POINTS_OFF;
    const { rows } = await orgQuery<{ earners_hidden: boolean }>(
      c,
      scope,
      "select earners_hidden from members where org_id = $1 and id = $2 for no key update",
      [memberId],
    );
    if (!rows[0]) return POINTS_NOT_FOUND;
    if (rows[0].earners_hidden !== hidden) {
      await orgQuery(
        c,
        scope,
        "update members set earners_hidden = $3 where org_id = $1 and id = $2",
        [memberId, hidden],
      );
      await writeAudit(c, scope, {
        actorSub,
        action: "points.earners_hidden",
        entity: "member",
        entityId: memberId,
        meta: { from: rows[0].earners_hidden, to: hidden },
      });
    }
    return { ok: true, earnersHidden: hidden };
  });
}
