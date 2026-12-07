import "server-only";
import { libraryItem } from "@/lib/map-items/library";
import {
  MAP_ITEM_LIMITS,
  type MapItemArtDto,
  type MapItemDto,
  type MapItemListResponse,
} from "@/lib/map-items/types";
import { customItemSpec, type CustomSpecInput } from "@/lib/sprites/item-spec";
import type { Direction } from "@/lib/sprites/types";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type Result<T> = { ok: true; value: T };

const DIRS: readonly Direction[] = ["n", "e", "s", "w"];

export type Row = {
  builtin_key: string;
  name: string;
  group_name: string;
  w: number;
  h: number;
  hidden: boolean;
  origin: string;
  kind: string | null;
  blocks: boolean | null;
  directional: boolean | null;
} & {
  [K in `art_${Direction}_${"sprite" | "has_image" | "image_version"}`]:
    | string
    | boolean
    | number
    | null;
};

/** Never selects a Drive file id: only whether an image exists and its version. */
export const COLS = `builtin_key, name, group_name, w, h, hidden, origin, kind, blocks, directional, ${DIRS.map(
  (d) =>
    `art_${d}_sprite, (art_${d}_drive_file_id is not null) as art_${d}_has_image, art_${d}_image_version`,
).join(", ")}`;

/** The columns of an Admin-created row (never `created_by`), or null for a library row or a malformed one. */
export function customOf(r: {
  origin: string;
  kind: string | null;
  blocks: boolean | null;
  directional: boolean | null;
}): CustomSpecInput | null {
  if (r.origin !== "custom") return null;
  const { kind, blocks, directional } = r;
  if (kind !== "furniture" && kind !== "wall" && kind !== "floor") return null;
  if (typeof blocks !== "boolean" || typeof directional !== "boolean") return null;
  return { kind, blocks, directional };
}

/** The narrow projection the save path reads under lock: size plus the custom columns. */
export const SPEC_COLS = "builtin_key, w, h, hidden, origin, kind, blocks, directional";

export type SpecRow = Parameters<typeof customOf>[0] & {
  builtin_key: string;
  w: number;
  h: number;
};

/** A `catalogSpecs` row from a `SPEC_COLS` row. */
export function specRowOf(r: SpecRow): {
  builtinKey: string;
  w: number;
  h: number;
  custom?: CustomSpecInput;
} {
  const custom = customOf(r);
  return { builtinKey: r.builtin_key, w: r.w, h: r.h, ...(custom ? { custom } : {}) };
}

/** The DTO of a row, or null when it cannot be drawn (a key that is neither a current library item nor a well-formed custom row). */
export function toDto(r: Row): MapItemDto | null {
  let kind: MapItemDto["kind"];
  let directional: boolean;
  let fixedSize: boolean;
  let custom: CustomSpecInput | undefined;
  if (r.origin === "custom") {
    const c = customOf(r);
    const spec = c && customItemSpec({ builtinKey: r.builtin_key, w: r.w, h: r.h, custom: c });
    if (!c || !spec || spec.kind === null) return null;
    kind = spec.kind;
    directional = spec.directional;
    fixedSize = c.kind === "floor";
    custom = c;
  } else {
    const lib = libraryItem(r.builtin_key);
    if (!lib) return null;
    kind = lib.kind;
    directional = lib.directional;
    fixedSize = lib.fixedSize;
  }
  const art = {} as Record<Direction, MapItemArtDto>;
  for (const d of DIRS) {
    art[d] = {
      sprite: r[`art_${d}_sprite`] as string | null,
      hasImage: r[`art_${d}_has_image`] as boolean,
      imageVersion: r[`art_${d}_image_version`] as number,
    };
  }
  return {
    builtinKey: r.builtin_key,
    name: r.name,
    group: r.group_name,
    w: r.w,
    h: r.h,
    hidden: r.hidden,
    kind,
    directional,
    fixedSize,
    ...(custom ? { custom } : {}),
    art,
  };
}

/** Any member lists the org's catalog by name; hidden rows only for Admins (D67 1, 2). Order is by code point (collate "C"), independent of the database locale; the UI re-sorts linguistically. */
export async function listMapItems(
  db: Query,
  scope: OrgScope,
  opts: { includeHidden: boolean },
): Promise<Result<MapItemListResponse>> {
  const { rows } = await orgQuery<Row>(
    db,
    scope,
    `select ${COLS} from map_items where org_id = $1 and ($2::boolean or not hidden)
     order by lower(name) collate "C", builtin_key collate "C" limit ${MAP_ITEM_LIMITS.list}`,
    [opts.includeHidden],
  );
  const items = rows.map(toDto).filter((i): i is MapItemDto => i !== null);
  return { ok: true, value: { items } };
}
