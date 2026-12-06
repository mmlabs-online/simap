import "server-only";
import type { LookOptions } from "@/lib/character-look/types";
import { COLOUR_KINDS } from "@/lib/character-options/types";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

/**
 * Every option and item row of the org, hidden ones included, in display order (VIS-06). Org-scoped like every read
 * (R6). It never seeds: it also runs inside the read-only layout snapshot, and an unseeded org simply has no rows.
 */
export async function readLookOptions(db: Query, scope: OrgScope): Promise<LookOptions> {
  const { rows: colours } = await orgQuery<{
    id: string;
    kind: (typeof COLOUR_KINDS)[number];
    builtin_key: string | null;
    hex: string;
    hidden: boolean;
  }>(
    db,
    scope,
    "select id, kind, builtin_key, hex, hidden from character_colours where org_id = $1 order by kind, sort, name, id",
    [],
  );
  const { rows: styles } = await orgQuery<{
    id: string;
    style_key: number;
    hidden: boolean;
  }>(
    db,
    scope,
    "select id, style_key, hidden from character_hair_styles where org_id = $1 order by sort, name, id",
    [],
  );
  const { rows: items } = await orgQuery<{
    id: string;
    slot: LookOptions["items"][number]["slot"];
    builtin_key: string | null;
    hair_mode: LookOptions["items"][number]["hairMode"];
    recolourable: boolean;
    hidden: boolean;
    image_version: number;
  }>(
    db,
    scope,
    "select id, slot, builtin_key, hair_mode, recolourable, hidden, image_version from wardrobe_items where org_id = $1 order by slot, sort, name, id",
    [],
  );
  const out: LookOptions = {
    colours: Object.fromEntries(
      COLOUR_KINDS.map((k) => [k, []]),
    ) as unknown as LookOptions["colours"],
    hairStyles: styles.map((r) => ({ id: r.id, styleKey: r.style_key, hidden: r.hidden })),
    items: items.map((r) => ({
      id: r.id,
      slot: r.slot,
      builtinKey: r.builtin_key,
      hairMode: r.hair_mode,
      recolourable: r.recolourable,
      hidden: r.hidden,
      imageVersion: r.builtin_key === null ? r.image_version : null,
    })),
  };
  for (const r of colours) {
    out.colours[r.kind].push({ id: r.id, builtinKey: r.builtin_key, hex: r.hex, hidden: r.hidden });
  }
  return out;
}
