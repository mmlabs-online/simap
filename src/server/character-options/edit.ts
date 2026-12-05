import "server-only";
import {
  CHARACTER_OPTION_LIMITS,
  type ColourCreateValue,
  type ColourDto,
  type ColourKind,
  type HairStyleDto,
  type OptionPatchValue,
} from "@/lib/character-options/types";
import { writeAudit } from "@/server/audit/write";
import { withTx, type TxClient, type TxPool } from "@/server/db/tx";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import {
  COLOUR_COLS,
  STYLE_COLS,
  colourToDto,
  listColours,
  listHairStyles,
  styleToDto,
  type ColourRow,
  type StyleRow,
} from "./character-options";
import { characterOptionConflict } from "./pg-error";

export type Db = TxPool;

export type EditRefusal = {
  ok: false;
  status: 404 | 409 | 422;
  code:
    | "not_found"
    | "last_option"
    | "option_name_taken"
    | "option_limit"
    | "invalid_option"
    | "invalid_order";
};
export type EditResult<T> = { ok: true; value: T } | EditRefusal;

export const refuse = (status: EditRefusal["status"], code: EditRefusal["code"]): EditRefusal => ({
  ok: false,
  status,
  code,
});

/** Thrown inside a transaction to roll it back and answer with a domain refusal. */
export class Abort extends Error {
  constructor(readonly refusal: EditRefusal) {
    super("abort");
  }
}

/**
 * Safety net for an org not seeded yet (colours, styles and items; no-op when seeded), then the org lock: it serialises
 * every option write of the org, so the cap, max(sort)+1, last_option and the reorder set check cannot race. Anything
 * that reads option rows and writes a member row takes this lock first (lock order: seed, catalog, option, member).
 */
export async function lockOptionCatalog(c: TxClient, scope: OrgScope): Promise<void> {
  await orgQuery(
    c,
    scope,
    `select wardrobe_items_seed(o.org_id) from (select $1::uuid as org_id) o where o.org_id = $1::uuid`,
  );
  await orgQuery(
    c,
    scope,
    "select org_id from character_option_catalogs where org_id = $1 for update",
  );
}

export async function inTx<T>(
  pool: Db,
  scope: OrgScope,
  fn: (c: TxClient) => Promise<T>,
): Promise<EditResult<T>> {
  try {
    return {
      ok: true,
      value: await withTx(pool, async (c) => {
        await lockOptionCatalog(c, scope);
        return fn(c);
      }),
    };
  } catch (err) {
    if (err instanceof Abort) return err.refusal;
    const conflict = characterOptionConflict(err);
    if (conflict) return refuse(conflict.status, conflict.code);
    throw err;
  }
}

/** Pre-check (the unique index is the race backstop). */
async function checkNameFree(
  c: TxClient,
  scope: OrgScope,
  kind: ColourKind,
  name: string,
  exceptId: string | null,
): Promise<void> {
  const { rows } = await orgQuery(
    c,
    scope,
    `select 1 from character_colours where org_id = $1 and kind = $2
     and device_type_key(name) = device_type_key($3) and ($4::uuid is null or id <> $4::uuid)`,
    [kind, name, exceptId],
  );
  if (rows.length > 0) throw new Abort(refuse(409, "option_name_taken"));
}

export function createColour(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  v: ColourCreateValue,
): Promise<EditResult<ColourDto>> {
  return inTx(db, scope, async (c) => {
    const { rows: n } = await orgQuery<{ n: number }>(
      c,
      scope,
      "select count(*)::int as n from character_colours where org_id = $1 and kind = $2",
      [v.kind],
    );
    if (n[0]!.n >= CHARACTER_OPTION_LIMITS.perList) throw new Abort(refuse(409, "option_limit"));
    await checkNameFree(c, scope, v.kind, v.name, null);
    const { rows } = await orgQuery<ColourRow>(
      c,
      scope,
      `insert into character_colours (org_id, kind, name, hex, sort)
       select o.org_id, $2, $3, $4,
         (select coalesce(max(sort), -1) + 1 from character_colours where org_id = $1 and kind = $2)
       from (select $1::uuid as org_id) o where o.org_id = $1::uuid
       returning ${COLOUR_COLS}`,
      [v.kind, v.name, v.hex],
    );
    const dto = colourToDto(rows[0]!);
    await writeAudit(c, scope, {
      actorSub,
      action: "character_colour.create",
      entity: "character_colour",
      entityId: dto.id,
      meta: { kind: v.kind, name: v.name, hex: v.hex },
    });
    return dto;
  });
}

export function updateColour(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  v: OptionPatchValue,
): Promise<EditResult<ColourDto>> {
  return inTx(db, scope, async (c) => {
    const { rows } = await orgQuery<ColourRow>(
      c,
      scope,
      `select ${COLOUR_COLS} from character_colours where org_id = $1 and id = $2 for update`,
      [id],
    );
    const cur = rows[0];
    if (!cur) throw new Abort(refuse(404, "not_found"));
    const fields: string[] = [];
    if (v.name !== undefined && v.name !== cur.name) fields.push("name");
    if (v.hidden !== undefined && v.hidden !== cur.hidden) fields.push("hidden");
    if (fields.length === 0) return colourToDto(cur);
    if (fields.includes("hidden") && v.hidden === true) {
      const { rows: other } = await orgQuery<{ n: number }>(
        c,
        scope,
        `select count(*)::int as n from character_colours
         where org_id = $1 and kind = $2 and not hidden and id <> $3`,
        [cur.kind, id],
      );
      if (other[0]!.n === 0) throw new Abort(refuse(409, "last_option"));
    }
    if (fields.includes("name")) await checkNameFree(c, scope, cur.kind, v.name!, id);
    const { rows: up } = await orgQuery<ColourRow>(
      c,
      scope,
      `update character_colours set name = $3, hidden = $4, updated_at = now()
       where org_id = $1 and id = $2 returning ${COLOUR_COLS}`,
      [id, v.name ?? cur.name, v.hidden ?? cur.hidden],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "character_colour.update",
      entity: "character_colour",
      entityId: id,
      meta: {
        kind: cur.kind,
        fields,
        ...(fields.includes("name") && { name: { from: cur.name, to: v.name } }),
        ...(fields.includes("hidden") && { hidden: v.hidden }),
      },
    });
    return colourToDto(up[0]!);
  });
}

export function updateHairStyle(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  v: OptionPatchValue,
): Promise<EditResult<HairStyleDto>> {
  return inTx(db, scope, async (c) => {
    const { rows } = await orgQuery<StyleRow>(
      c,
      scope,
      `select ${STYLE_COLS} from character_hair_styles where org_id = $1 and id = $2 for update`,
      [id],
    );
    const cur = rows[0];
    if (!cur) throw new Abort(refuse(404, "not_found"));
    const fields: string[] = [];
    if (v.name !== undefined && v.name !== cur.name) fields.push("name");
    if (v.hidden !== undefined && v.hidden !== cur.hidden) fields.push("hidden");
    if (fields.length === 0) return styleToDto(cur);
    if (fields.includes("hidden") && v.hidden === true) {
      const { rows: other } = await orgQuery<{ n: number }>(
        c,
        scope,
        `select count(*)::int as n from character_hair_styles
         where org_id = $1 and not hidden and id <> $2`,
        [id],
      );
      if (other[0]!.n === 0) throw new Abort(refuse(409, "last_option"));
    }
    const { rows: up } = await orgQuery<StyleRow>(
      c,
      scope,
      `update character_hair_styles set name = $3, hidden = $4, updated_at = now()
       where org_id = $1 and id = $2 returning ${STYLE_COLS}`,
      [id, v.name ?? cur.name, v.hidden ?? cur.hidden],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "character_hair_style.update",
      entity: "character_hair_style",
      entityId: id,
      meta: {
        styleKey: cur.style_key,
        fields,
        ...(fields.includes("name") && { name: { from: cur.name, to: v.name } }),
        ...(fields.includes("hidden") && { hidden: v.hidden }),
      },
    });
    return styleToDto(up[0]!);
  });
}

/** True when `ids` is exactly the current set of ids (no missing, extra or duplicate). */
export function sameSet(current: string[], ids: string[]): boolean {
  return (
    current.length === ids.length &&
    new Set(ids).size === ids.length &&
    ids.every((i) => current.includes(i))
  );
}

export function reorderColours(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  kind: ColourKind,
  ids: string[],
): Promise<EditResult<ColourDto[]>> {
  return inTx(db, scope, async (c) => {
    const { rows } = await orgQuery<{ id: string; sort: number }>(
      c,
      scope,
      "select id, sort from character_colours where org_id = $1 and kind = $2 order by sort, name, id",
      [kind],
    );
    if (
      !sameSet(
        rows.map((r) => r.id),
        ids,
      )
    )
      throw new Abort(refuse(422, "invalid_order"));
    if (rows.every((r, i) => r.id === ids[i] && r.sort === i)) return listColours(c, scope, kind);
    await orgQuery(
      c,
      scope,
      `update character_colours c set sort = o.ord - 1, updated_at = now()
       from unnest($3::uuid[]) with ordinality as o(id, ord)
       where c.org_id = $1 and c.kind = $2 and c.id = o.id`,
      [kind, ids],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "character_colour.reorder",
      entity: "character_colour",
      entityId: null,
      meta: { kind, count: ids.length, order: ids },
    });
    return listColours(c, scope, kind);
  });
}

export function reorderHairStyles(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  ids: string[],
): Promise<EditResult<HairStyleDto[]>> {
  return inTx(db, scope, async (c) => {
    const { rows } = await orgQuery<{ id: string; sort: number }>(
      c,
      scope,
      "select id, sort from character_hair_styles where org_id = $1 order by sort, name, id",
      [],
    );
    if (
      !sameSet(
        rows.map((r) => r.id),
        ids,
      )
    )
      throw new Abort(refuse(422, "invalid_order"));
    if (rows.every((r, i) => r.id === ids[i] && r.sort === i)) return listHairStyles(c, scope);
    await orgQuery(
      c,
      scope,
      `update character_hair_styles s set sort = o.ord - 1, updated_at = now()
       from unnest($2::uuid[]) with ordinality as o(id, ord)
       where s.org_id = $1 and s.id = o.id`,
      [ids],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "character_hair_style.reorder",
      entity: "character_hair_style",
      entityId: null,
      meta: { count: ids.length, order: ids },
    });
    return listHairStyles(c, scope);
  });
}
