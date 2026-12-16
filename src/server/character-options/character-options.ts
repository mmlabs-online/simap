import "server-only";
import type {
  CharacterOptionsDto,
  ColourDto,
  ColourKind,
  HairStyleDto,
} from "@/lib/character-options/types";
import { COLOUR_KINDS } from "@/lib/character-options/types";
import { colourTones } from "@/lib/character-options/tones";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type ColourRow = {
  id: string;
  kind: ColourKind;
  builtin_key: string | null;
  name: string;
  hex: string;
  hidden: boolean;
};
export type StyleRow = { id: string; style_key: number; name: string; hidden: boolean };

export const COLOUR_COLS = "id, kind, builtin_key, name, hex, hidden";
export const STYLE_COLS = "id, style_key, name, hidden";

export const colourToDto = (r: ColourRow): ColourDto => ({
  id: r.id,
  kind: r.kind,
  builtinKey: r.builtin_key,
  name: r.name,
  hex: r.hex,
  // the hex is checked by the table, so the tones always exist
  tones: colourTones(r.hex)!,
  hidden: r.hidden,
});

export const styleToDto = (r: StyleRow): HairStyleDto => ({
  id: r.id,
  styleKey: r.style_key,
  name: r.name,
  hidden: r.hidden,
});

/** The org's colours of one kind in display order, hidden included. */
export async function listColours(
  db: Query,
  scope: OrgScope,
  kind: ColourKind,
): Promise<ColourDto[]> {
  const { rows } = await orgQuery<ColourRow>(
    db,
    scope,
    `select ${COLOUR_COLS} from character_colours where org_id = $1 and kind = $2 order by sort, name, id`,
    [kind],
  );
  return rows.map(colourToDto);
}

/** The org's hair styles in display order, hidden included. */
export async function listHairStyles(db: Query, scope: OrgScope): Promise<HairStyleDto[]> {
  const { rows } = await orgQuery<StyleRow>(
    db,
    scope,
    `select ${STYLE_COLS} from character_hair_styles where org_id = $1 order by sort, name, id`,
    [],
  );
  return rows.map(styleToDto);
}

/** Seeds colours, styles and items of an org that has none yet (no-op once seeded). */
export async function seedIfMissing(db: Query, scope: OrgScope): Promise<void> {
  await orgQuery(
    db,
    scope,
    `select wardrobe_items_seed(o.org_id) from (select $1::uuid as org_id) o
     where o.org_id = $1::uuid
       and not exists (select 1 from character_option_catalogs k
                       where k.org_id = $1 and k.wardrobe_seeded_at is not null
                         and k.pets_seeded_at is not null)`,
    [],
  );
}

/** Every option of the org, hidden ones flagged; callers filter for pickers. */
export async function listCharacterOptions(
  db: Query,
  scope: OrgScope,
): Promise<CharacterOptionsDto> {
  await seedIfMissing(db, scope);
  const { rows } = await orgQuery<ColourRow>(
    db,
    scope,
    `select ${COLOUR_COLS} from character_colours where org_id = $1 order by kind, sort, name, id`,
    [],
  );
  const colours = Object.fromEntries(COLOUR_KINDS.map((k) => [k, [] as ColourDto[]])) as Record<
    ColourKind,
    ColourDto[]
  >;
  for (const r of rows) colours[r.kind].push(colourToDto(r));
  return { colours, hairStyles: await listHairStyles(db, scope) };
}
