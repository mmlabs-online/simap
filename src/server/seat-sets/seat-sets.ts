import "server-only";
import { emptySetArt, setArtFromRows, type SetArtRow } from "@/lib/seat-sets/art";
import {
  SEAT_SET_LIMITS,
  type SeatSetArtDto,
  type SeatSetDto,
  type SeatSetMode,
} from "@/lib/seat-sets/types";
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

/** Art of the given sets, by set id (one plain select, no lock). A set with no rows is absent from the map. */
export async function loadSetArt(
  db: Query,
  scope: OrgScope,
  ids: readonly string[],
): Promise<Map<string, SeatSetArtDto>> {
  const out = new Map<string, SeatSetArtDto>();
  if (ids.length === 0) return out;
  const { rows } = await orgQuery<SetArtRow & { seat_set_id: string; file: string | null }>(
    db,
    scope,
    `select seat_set_id, role, dir, drive_file_id as file, image_version as version from seat_set_art
     where org_id = $1 and seat_set_id = any($2::uuid[])`,
    [ids],
  );
  const bySet = new Map<string, SetArtRow[]>();
  for (const r of rows) bySet.set(r.seat_set_id, [...(bySet.get(r.seat_set_id) ?? []), r]);
  for (const [id, list] of bySet) out.set(id, setArtFromRows(list));
  return out;
}

export const withArt = (dto: SeatSetDto, art: Map<string, SeatSetArtDto>): SeatSetDto => ({
  ...dto,
  art: art.get(dto.id) ?? emptySetArt(),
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
  const art = await loadSetArt(
    db,
    scope,
    rows.map((r) => r.id),
  );
  const sets = rows.map((r) => withArt(toDto(r), art));
  return { ok: true, value: { sets } };
}
