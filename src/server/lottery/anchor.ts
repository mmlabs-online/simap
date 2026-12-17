import "server-only";
import { ceilToMinute } from "@/lib/lottery/schedule";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { lockLottery } from "./settle";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** The DB clock, the one the engine uses to decide what is due and open. */
export async function dbNow(c: Db, scope: OrgScope): Promise<Date> {
  return (
    await orgQuery<{ t: Date }>(
      c,
      scope,
      "select clock_timestamp() as t from (select $1::uuid as org_id) o where o.org_id = $1::uuid",
    )
  ).rows[0]!.t;
}

/** The time of the earliest open draw whose sales have not closed at `t`, or null (GAM-02 *Schedule*). */
export async function sellingDrawAt(c: Db, scope: OrgScope, t: Date): Promise<Date | null> {
  return (
    (
      await orgQuery<{ draw_at: Date }>(
        c,
        scope,
        `select draw_at from lottery_draws
         where org_id = $1 and status = 'open' and sales_close_at > $2 order by draw_no limit 1`,
        [t],
      )
    ).rows[0]?.draw_at ?? null
  );
}

/**
 * Points coming back on with SiLoteri on sets a new schedule anchor (GAM-02 *Schedule*): the draw still selling, else the
 * moment rounded up to the minute. Called from the points save, in its transaction (a points -> lottery coupling).
 * Lock order: the points row lock, then the lottery lock; no lottery path locks `points_settings` rows. Does not
 * settle and never creates a row: the next request opens the draw lazily.
 */
export async function reanchorOnPointsOn(c: Db, scope: OrgScope): Promise<void> {
  await lockLottery(c, scope, "wait");
  const t = await dbNow(c, scope);
  const anchor = (await sellingDrawAt(c, scope, t)) ?? ceilToMinute(t);
  await orgQuery(
    c,
    scope,
    "update lottery_settings set schedule_anchor_at = $2 where org_id = $1 and enabled",
    [anchor],
  );
}
