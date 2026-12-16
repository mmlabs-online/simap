import "server-only";
import { seedIfMissing } from "@/server/character-options/character-options";
import { orgQuery, type OrgScope } from "@/server/http/org-scope";
import type { HairMode } from "@/lib/sprites/character";
import {
  WARDROBE_SLOTS,
  type WardrobeItemDto,
  type WardrobeItemsDto,
  type WardrobeSlot,
} from "@/lib/wardrobe/types";

type Query = { query(text: string, values: unknown[]): Promise<{ rows: any[] }> };

export type ItemRow = {
  id: string;
  slot: WardrobeSlot;
  builtin_key: string | null;
  name: string;
  hair_mode: HairMode | null;
  recolourable: boolean;
  hidden: boolean;
  image_version: number;
  price: number | null;
};

export const ITEM_COLS =
  "id, slot, builtin_key, name, hair_mode, recolourable, hidden, image_version, price";

export const itemToDto = (r: ItemRow): WardrobeItemDto => ({
  id: r.id,
  slot: r.slot,
  builtinKey: r.builtin_key,
  name: r.name,
  hairMode: r.hair_mode,
  recolourable: r.recolourable,
  hidden: r.hidden,
  imageVersion: r.builtin_key === null ? r.image_version : null,
  price: r.price,
});

/** The org's items of one slot in display order, hidden included. */
export async function listSlotItems(
  db: Query,
  scope: OrgScope,
  slot: WardrobeSlot,
): Promise<WardrobeItemDto[]> {
  const { rows } = await orgQuery<ItemRow>(
    db,
    scope,
    `select ${ITEM_COLS} from wardrobe_items where org_id = $1 and slot = $2 order by sort, name, id`,
    [slot],
  );
  return rows.map(itemToDto);
}

/** Every item of the org by slot, hidden ones flagged; callers filter for pickers. Seeds an unseeded org first. */
export async function listWardrobeItems(db: Query, scope: OrgScope): Promise<WardrobeItemsDto> {
  await seedIfMissing(db, scope);
  const { rows } = await orgQuery<ItemRow>(
    db,
    scope,
    `select ${ITEM_COLS} from wardrobe_items where org_id = $1 order by sort, name, id`,
    [],
  );
  const items = Object.fromEntries(
    WARDROBE_SLOTS.map((s) => [s, [] as WardrobeItemDto[]]),
  ) as Record<WardrobeSlot, WardrobeItemDto[]>;
  for (const r of rows) {
    // A slot this image does not know (added by a newer release) is left out, not a 500.
    if (!(WARDROBE_SLOTS as readonly string[]).includes(r.slot)) continue;
    items[r.slot].push(itemToDto(r));
  }
  return { items };
}
