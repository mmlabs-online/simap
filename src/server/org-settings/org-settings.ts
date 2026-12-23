import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { effectiveEffects, parseSeason, type EffectKey, type Season } from "@/lib/season";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** The org's season; no row, null or a stored key no longer in the list = null (SHL-04). */
export async function getOrgSeason(db: Db, scope: OrgScope): Promise<Season | null> {
  const r = await orgQuery(db, scope, "select season from org_settings where org_id = $1");
  return parseSeason(r.rows[0]?.season);
}

/** The org's season and its effective effects (SHL-06): `[]` for no row, None or an unlisted season. */
export async function getOrgSettings(
  db: Db,
  scope: OrgScope,
): Promise<{ season: Season | null; effects: EffectKey[] }> {
  const r = await orgQuery(db, scope, "select season, effects from org_settings where org_id = $1");
  const row = r.rows[0];
  return { season: parseSeason(row?.season), effects: effectiveEffects(row?.season, row?.effects) };
}

/**
 * Sets the org's season and effects and writes one audit row with the old and new values, in one transaction.
 * `effects` missing keeps the stored list; the stored list is always the effective one for the new season (OQ-128).
 * The row is ensured and locked first so a racing first write records the right old value.
 */
export async function setOrgSettings(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  input: { season: Season | null; effects?: readonly EffectKey[] },
): Promise<{ season: Season | null; effects: EffectKey[] }> {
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
      "select season, effects from org_settings where org_id = $1 for update",
    );
    const oldEffects: string[] = old.rows[0]?.effects ?? [];
    const next = effectiveEffects(input.season, input.effects ?? oldEffects);
    const r = await orgQuery(
      c,
      scope,
      `update org_settings set season = $2, effects = $3::text[], updated_at = now(), updated_by = $4::uuid
       where org_id = $1 returning season, effects`,
      [input.season, next, actorSub],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "org_settings.season_set",
      entity: "org_settings",
      entityId: null,
      meta: {
        from: old.rows[0]?.season ?? null,
        to: input.season,
        effects_from: oldEffects,
        effects_to: next,
      },
    });
    const row = r.rows[0];
    return {
      season: parseSeason(row?.season),
      effects: effectiveEffects(row?.season, row?.effects),
    };
  });
}

/**
 * Turns the org's maintenance switch on or off (SHL-08) and writes one audit row, in one transaction. The row is
 * ensured and locked first, so two racing writes record the right old value. The stored value again = no write and no
 * audit row. Season and effects are not touched.
 */
export async function setMaintenance(
  pool: TxPool,
  scope: OrgScope,
  actorSub: string,
  enabled: boolean,
): Promise<{ enabled: boolean }> {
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
      "select maintenance_enabled from org_settings where org_id = $1 for update",
    );
    const from = old.rows[0]?.maintenance_enabled === true;
    if (from === enabled) return { enabled };
    await orgQuery(
      c,
      scope,
      `update org_settings set maintenance_enabled = $2, updated_at = now(), updated_by = $3::uuid
       where org_id = $1`,
      [enabled, actorSub],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "org_settings.maintenance_set",
      entity: "org_settings",
      entityId: null,
      meta: { from, to: enabled },
    });
    return { enabled };
  });
}
