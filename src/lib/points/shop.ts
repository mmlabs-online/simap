import type { LookOptions, LookV2Key, PixelLookV2 } from "@/lib/character-look/types";

/** The keys that can name a priced wardrobe item (colours and hair styles are never priced). */
const ITEM_KEYS = ["top", "headwear", "face", "pet"] as const satisfies readonly LookV2Key[];

/** What the look save needs to know about the shop. `prices` holds priced items only, and is empty when points are off. */
export type ShopState = {
  pointsEnabled: boolean;
  owned: ReadonlySet<string>;
  prices: ReadonlyMap<string, number>;
};

/** PTS-09: POST /api/wardrobe-items/{id}/unlock answer (201 new, 200 replay). */
export type UnlockResponse = {
  unlock: { itemId: string; price: number; unlockedAt: string };
  spend: number;
};

/** PTS-09: GET /api/me/wardrobe-unlocks answer, oldest unlock first. */
export type OwnedItemsDto = { itemIds: string[] };

/**
 * A priced item blocks a look only while points are on, the member has not unlocked it and does not wear it in that
 * key now (kept until they change it). Hidden does not matter here.
 */
export function isItemLocked(a: {
  price: number | null;
  owned: boolean;
  wornNow: boolean;
  pointsEnabled: boolean;
}): boolean {
  return a.pointsEnabled && a.price !== null && !a.owned && !a.wornNow;
}

/** The first of top / headwear / face / pet whose item is locked for this member, else null. Unknown ids are not locked. */
export function lockedLookKey(
  look: Partial<PixelLookV2>,
  worn: Partial<PixelLookV2>,
  shop: ShopState,
): LookV2Key | null {
  for (const key of ITEM_KEYS) {
    const id = look[key];
    if (id === undefined) continue;
    const price = shop.prices.get(id);
    if (price === undefined) continue;
    if (
      isItemLocked({
        price,
        owned: shop.owned.has(id),
        wornNow: worn[key] === id,
        pointsEnabled: shop.pointsEnabled,
      })
    ) {
      return key;
    }
  }
  return null;
}

/** An item the member unlocked stays wearable when the Admin hides it: a copy with `hidden: false` on owned items. */
export function withOwnedVisible(opts: LookOptions, owned: ReadonlySet<string>): LookOptions {
  return {
    ...opts,
    items: opts.items.map((i) => (owned.has(i.id) && i.hidden ? { ...i, hidden: false } : i)),
  };
}

export type UnlockRefusalCode =
  | "already_unlocked"
  | "not_allowed"
  | "price_changed"
  | "not_enough_points";

/**
 * The first reason an Unlock is refused, else null: owned, hidden or free (`not_allowed`), a different price than the
 * member saw (`price_changed`, only when `expectedPrice` is given), then the balance.
 */
export function unlockRefusal(a: {
  owned: boolean;
  hidden: boolean;
  price: number | null;
  spend: number;
  expectedPrice?: number | null;
}): UnlockRefusalCode | null {
  if (a.owned) return "already_unlocked";
  if (a.hidden || a.price === null) return "not_allowed";
  if (a.expectedPrice != null && a.expectedPrice !== a.price) return "price_changed";
  if (a.spend < a.price) return "not_enough_points";
  return null;
}
