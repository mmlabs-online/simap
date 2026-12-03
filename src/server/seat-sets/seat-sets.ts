import "server-only";
import { SEAT_SET_LIMITS, type SeatSetDto, type SeatSetMode } from "@/lib/seat-sets/types";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type Row = {
  id: string;
  name: string;
  mode: SeatSetMode;
  desk_key: string | null;
  chair_key: string | null;
  hidden: boolean;
  is_default: boolean;
};

export const COLS = "id, name, mode, desk_key, chair_key, hidden, is_default";

export const toDto = (r: Row): SeatSetDto => ({
  id: r.id,
  name: r.name,
  mode: r.mode,
  deskKey: r.desk_key,
  chairKey: r.chair_key,
  hidden: r.hidden,
  isDefault: r.is_default,
});

/** The org's sets, default first. Hidden sets are included (the map still draws their seats); callers filter. */
export async function listSeatSets(
  db: Query,
  scope: OrgScope,
): Promise<{ ok: true; value: { sets: SeatSetDto[] } }> {
  const { rows } = await orgQuery<Row>(
    db,
    scope,
    `select ${COLS} from seat_sets
     where org_id = $1 order by is_default desc, lower(name) collate "C", id limit ${SEAT_SET_LIMITS.list}`,
    [],
  );
  const sets = rows.map(toDto);
  return { ok: true, value: { sets } };
}
