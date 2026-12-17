import "server-only";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { reanchorOnPointsOn } from "@/server/lottery/anchor";
import { readPointsSettings } from "@/server/points/settings";
import { ISO } from "@/server/requests/requests";
import {
  POINTS_SETTINGS_COLUMNS,
  pointsSettingsFromRow,
  type PointsSettings,
} from "@/lib/points/settings";
import type { PointsSettingsPut } from "@/lib/validate/points";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type PointsSettingsAdminView = {
  settings: PointsSettings;
  updatedAt: string | null;
  updatedBy: { displayName: string | null } | null;
};

const COLS = Object.values(POINTS_SETTINGS_COLUMNS).join(", ");

/** PTS-02 Admin view: settings plus who changed them last (display name only, never the sub). No row = defaults, nulls. */
export async function readPointsSettingsAdmin(
  db: Db,
  scope: OrgScope,
): Promise<PointsSettingsAdminView> {
  const settings = await readPointsSettings(db, scope);
  const r = await orgQuery(
    db,
    scope,
    `select to_char(s.updated_at at time zone 'UTC', ${ISO}) as updated_at, s.updated_by is not null as has_by,
            m.display_name
     from points_settings s left join members m on m.org_id = s.org_id and m.sub = s.updated_by
     where s.org_id = $1`,
  );
  const row = r.rows[0];
  if (!row) return { settings, updatedAt: null, updatedBy: null };
  return {
    settings,
    updatedAt: row.updated_at,
    updatedBy: row.has_by ? { displayName: row.display_name ?? null } : null,
  };
}

/**
 * Saves the org's points settings and writes one audit row with the old and new value of each changed field
 * (SYS-03), in one transaction. The row is ensured and locked first so a racing first write records the right old
 * values. No change = no update and no audit row.
 */
export async function savePointsSettings(
  pool: TxPool & Db,
  scope: OrgScope,
  actorSub: string,
  put: PointsSettingsPut,
): Promise<PointsSettingsAdminView> {
  await withTx(pool, async (c) => {
    await orgQuery(
      c,
      scope,
      `insert into points_settings (org_id)
       select o.org_id from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       on conflict (org_id) do nothing`,
    );
    const old = pointsSettingsFromRow(
      (await orgQuery(c, scope, `select ${COLS} from points_settings where org_id = $1 for update`))
        .rows[0],
    );
    // Absent check-in rule or music price keys (a previous client) keep the stored values.
    const next: PointsSettings = { ...old, ...put };
    const keys = Object.keys(POINTS_SETTINGS_COLUMNS) as (keyof PointsSettings)[];
    const changed: Record<string, { old: unknown; new: unknown }> = {};
    for (const k of keys) if (old[k] !== next[k]) changed[k] = { old: old[k], new: next[k] };
    if (Object.keys(changed).length === 0) return;
    const sets = keys.map((k, i) => `${POINTS_SETTINGS_COLUMNS[k]} = $${i + 3}`).join(", ");
    await orgQuery(
      c,
      scope,
      `update points_settings set ${sets}, updated_by = $2::uuid, updated_at = now() where org_id = $1`,
      [actorSub, ...keys.map((k) => next[k])],
    );
    if (!old.enabled && next.enabled) await reanchorOnPointsOn(c, scope);
    await writeAudit(c, scope, {
      actorSub,
      action: "points.settings_update",
      entity: "points_settings",
      entityId: null,
      meta: { changed },
    });
  });
  return readPointsSettingsAdmin(pool, scope);
}
