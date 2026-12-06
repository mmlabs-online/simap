import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { parseSeason, type Season } from "@/lib/season";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** The org's season; no row, null or a stored key no longer in the list = null (SHL-04). */
export async function getOrgSeason(db: Db, scope: OrgScope): Promise<Season | null> {
  const r = await orgQuery(db, scope, "select season from org_settings where org_id = $1");
  return parseSeason(r.rows[0]?.season);
}

/**
 * Sets or clears (null) the org's season and writes one audit row with the old and new key, in one transaction.
 * The row is ensured and locked first so a racing first write records the right old value.
 */
export async function setOrgSeason(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  season: Season | null,
): Promise<Season | null> {
  return withTx(pool, async (c) => {
    await orgQuery(
      c,
      scope,
      `insert into org_settings (org_id)
       select o.org_id from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do nothing`,
    );
    const old = await orgQuery(
      c,
      scope,
      "select season from org_settings where org_id = $1 for update",
    );
    const from: string | null = old.rows[0]?.season ?? null;
    const r = await orgQuery(
      c,
      scope,
      `update org_settings set season = $2, updated_at = now(), updated_by = $3::uuid
       where org_id = $1 returning season`,
      [season, actorSub],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "org_settings.season_set",
      entity: "org_settings",
      entityId: null,
      meta: { from, to: season },
    });
    return parseSeason(r.rows[0]?.season);
  });
}
