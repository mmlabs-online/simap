import "server-only";
import { MENTIONABLE_LIMITS } from "@/lib/chat/mentions";
import type { MentionableMember } from "@/lib/chat/types";
import { escapeLike } from "@/lib/members/search";
import { foldSql } from "@/lib/search/fold";
import { characterOfStored } from "@/lib/character-look/resolve";
import { readLookOptions } from "@/server/character-options/look-options";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

type Row = {
  id: string;
  display_name: string;
  pixel_look_v2: unknown;
  has_photo: boolean;
  photo_version: number;
};

/**
 * PRE-08: active members of the caller's org whose display name contains `folded` (already folded with
 * `foldText`), best first: whole-name prefix, word start, then anywhere; alphabetical inside a tier; at most 8.
 * Only the five public fields are selected (no email, seat or device data).
 */
export async function listMentionable(
  db: Query,
  scope: OrgScope,
  folded: string,
): Promise<MentionableMember[]> {
  const f = foldSql("m.display_name");
  const e = escapeLike(folded);
  const { rows } = await orgQuery<Row>(
    db,
    scope,
    `select m.id, m.display_name, m.pixel_look_v2,
            (m.photo_drive_file_id is not null) as has_photo, m.photo_version
       from members m
      where m.org_id = $1 and m.status = 'active' and btrim(m.display_name) <> ''
        and ${f} like $2 escape '\\'
      order by case when ${f} like $3 escape '\\' then 0
                    when (' ' || ${f}) like $4 escape '\\' then 1 else 2 end,
               lower(m.display_name), m.id
      limit ${MENTIONABLE_LIMITS.maxResults}`,
    [`%${e}%`, `${e}%`, `% ${e}%`],
  );
  if (rows.length === 0) return [];
  const opts = await readLookOptions(db, scope);
  return rows.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    character: characterOfStored({ v2: r.pixel_look_v2, v1: null, seed: r.id }, opts),
    hasPhoto: r.has_photo,
    photoVersion: r.photo_version,
  }));
}
