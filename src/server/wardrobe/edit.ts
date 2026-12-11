import "server-only";
import type { WardrobeItemDto, WardrobeItemPatchValue, WardrobeSlot } from "@/lib/wardrobe/types";
import { writeAudit } from "@/server/audit/write";
import {
  Abort,
  inTx,
  refuse,
  sameSet,
  type Db,
  type EditResult,
} from "@/server/character-options/edit";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import { ITEM_COLS, itemToDto, listSlotItems, type ItemRow } from "./wardrobe";

/** Rename, hide or show, and set or clear the price (never touches existing unlocks). Items are never deleted (D136); hiding the last visible item is allowed (A4). */
export function updateWardrobeItem(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  id: string,
  v: WardrobeItemPatchValue,
): Promise<EditResult<WardrobeItemDto>> {
  return inTx(db, scope, async (c) => {
    const { rows } = await orgQuery<ItemRow>(
      c,
      scope,
      `select ${ITEM_COLS} from wardrobe_items where org_id = $1 and id = $2 for update`,
      [id],
    );
    const cur = rows[0];
    if (!cur) throw new Abort(refuse(404, "not_found"));
    const fields: string[] = [];
    if (v.name !== undefined && v.name !== cur.name) fields.push("name");
    if (v.hidden !== undefined && v.hidden !== cur.hidden) fields.push("hidden");
    if (v.price !== undefined && v.price !== cur.price) fields.push("price");
    if (fields.length === 0) return itemToDto(cur);
    const { rows: up } = await orgQuery<ItemRow>(
      c,
      scope,
      `update wardrobe_items set name = $3, hidden = $4, price = $5, updated_at = now()
       where org_id = $1 and id = $2 returning ${ITEM_COLS}`,
      [id, v.name ?? cur.name, v.hidden ?? cur.hidden, v.price !== undefined ? v.price : cur.price],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "wardrobe_item.update",
      entity: "wardrobe_item",
      entityId: id,
      meta: {
        slot: cur.slot,
        builtinKey: cur.builtin_key,
        fields,
        ...(fields.includes("name") && { name: { from: cur.name, to: v.name } }),
        ...(fields.includes("hidden") && { hidden: v.hidden }),
        ...(fields.includes("price") && { price: { from: cur.price, to: v.price } }),
      },
    });
    return itemToDto(up[0]!);
  });
}

export function reorderWardrobeItems(
  db: Db,
  scope: OrgScope,
  actorSub: string,
  slot: WardrobeSlot,
  ids: string[],
): Promise<EditResult<WardrobeItemDto[]>> {
  return inTx(db, scope, async (c) => {
    const { rows } = await orgQuery<{ id: string; sort: number }>(
      c,
      scope,
      "select id, sort from wardrobe_items where org_id = $1 and slot = $2 order by sort, name, id",
      [slot],
    );
    if (
      !sameSet(
        rows.map((r) => r.id),
        ids,
      )
    )
      throw new Abort(refuse(422, "invalid_order"));
    if (rows.every((r, i) => r.id === ids[i] && r.sort === i)) return listSlotItems(c, scope, slot);
    await orgQuery(
      c,
      scope,
      `update wardrobe_items w set sort = o.ord - 1, updated_at = now()
       from unnest($3::uuid[]) with ordinality as o(id, ord)
       where w.org_id = $1 and w.slot = $2 and w.id = o.id`,
      [slot, ids],
    );
    await writeAudit(c, scope, {
      actorSub,
      action: "wardrobe_item.reorder",
      entity: "wardrobe_item",
      entityId: null,
      meta: { slot, count: ids.length, order: ids },
    });
    return listSlotItems(c, scope, slot);
  });
}
