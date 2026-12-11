import "server-only";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import {
  POINTS_SETTINGS_COLUMNS,
  pointsSettingsFromRow,
  type PointsSettings,
} from "@/lib/points/settings";

type Db = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/** The org's points settings; no row = off with the defaults (PTS-02). */
export async function readPointsSettings(db: Db, scope: OrgScope): Promise<PointsSettings> {
  const cols = Object.values(POINTS_SETTINGS_COLUMNS).join(", ");
  const r = await orgQuery(db, scope, `select ${cols} from points_settings where org_id = $1`);
  return pointsSettingsFromRow(r.rows[0]);
}
