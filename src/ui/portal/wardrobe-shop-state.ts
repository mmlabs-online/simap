import { unlockRefusal, type UnlockResponse } from "@/lib/points/shop";
import { portalCopy } from "../copy/portal";
import type { PointsMemberResult } from "../points/points-member-api";
import type { PickerNotice } from "./pixel-look-state";

const copy = portalCopy.profile.character;
type Load = "loading" | "ready" | "failed";

/** The points shop as the picker sees it. Everything is inert while `on` is false (OQ-143). */
export type ShopState = {
  on: boolean;
  /** Item ids the member unlocked; null until loaded (priced items stay locked: fail closed). */
  owned: string[] | null;
  ownedStatus: Load;
  /** The spend balance of the current org only (D161). */
  spend: number | null;
  balanceStatus: Load;
  /** The item id in the confirm dialog. */
  confirm: string | null;
  unlocking: boolean;
  dialogError: string | null;
  notice: PickerNotice | null;
};

export const SHOP_OFF: ShopState = {
  on: false,
  owned: null,
  ownedStatus: "loading",
  spend: null,
  balanceStatus: "loading",
  confirm: null,
  unlocking: false,
  dialogError: null,
  notice: null,
};

export type UnlockCheck =
  | { ok: true }
  | { ok: false; reason: "short"; need: number }
  | { ok: false; reason: "loading" | "unavailable" };

/** Whether Unlock is enabled for a price: the same affordability rule as the server (balance equal to the price is enough). */
export function unlockCheck(shop: ShopState, price: number): UnlockCheck {
  if (shop.balanceStatus === "failed" || shop.ownedStatus === "failed") {
    return { ok: false, reason: "unavailable" };
  }
  if (shop.spend === null || shop.owned === null) return { ok: false, reason: "loading" };
  const refusal = unlockRefusal({ owned: false, hidden: false, price, spend: shop.spend });
  return refusal === "not_enough_points"
    ? { ok: false, reason: "short", need: price - shop.spend }
    : { ok: true };
}

export function checkReason(check: UnlockCheck): string | null {
  if (check.ok) return null;
  if (check.reason === "short") return copy.shop.needMore(check.need);
  return check.reason === "loading" ? copy.shop.reasonLoading : copy.shop.reasonUnavailable;
}

export type RequestRef = { itemId: string; id: string };

/** The request id for an unlock: the kept one only for the same item, else a new one (D168; another item would be refused). */
export const unlockRequestId = (
  prev: RequestRef | null,
  itemId: string,
  gen: () => string,
): RequestRef => (prev && prev.itemId === itemId ? prev : { itemId, id: gen() });

export type ShopEffects = {
  reloadOwned: boolean;
  reloadBalance: boolean;
  reloadLists: boolean;
  markOff: boolean;
  /** The unlocked item is now owned: pick it into the draft (SIM-225). */
  select: boolean;
};
const NO_EFFECTS: ShopEffects = {
  reloadOwned: false,
  reloadBalance: false,
  reloadLists: false,
  markOff: false,
  select: false,
};

const status = (text: string): PickerNotice => ({ tone: "status", text });
const error = (text: string): PickerNotice => ({ tone: "error", text });
const closed = { confirm: null, unlocking: false, dialogError: null } as const;

/** Applies the answer of an unlock call. */
export function settleUnlock(
  shop: ShopState,
  item: { id: string; name: string },
  r: PointsMemberResult<UnlockResponse>,
): { shop: ShopState; effects: ShopEffects } {
  const done = (patch: Partial<ShopState>, effects: Partial<ShopEffects>) => ({
    shop: { ...shop, ...patch },
    effects: { ...NO_EFFECTS, ...effects },
  });
  if (r.ok) {
    const owned = shop.owned?.includes(item.id) ? shop.owned : [...(shop.owned ?? []), item.id];
    return done(
      { ...closed, owned, spend: r.value.spend, notice: status(copy.shop.unlocked(item.name)) },
      { reloadOwned: true, select: true },
    );
  }
  switch (r.code) {
    case "already_unlocked": {
      const owned = shop.owned?.includes(item.id) ? shop.owned : [...(shop.owned ?? []), item.id];
      return done(
        { ...closed, owned, notice: status(copy.shop.alreadyOwned(item.name)) },
        { reloadOwned: true, reloadBalance: true, select: true },
      );
    }
    case "not_enough_points":
      return done(
        { confirm: shop.confirm, unlocking: false, dialogError: copy.errors.notEnoughPoints },
        { reloadBalance: true },
      );
    case "not_allowed":
    case "not_found":
      return done(
        { ...closed, notice: error(copy.shop.notForSale) },
        { reloadOwned: true, reloadLists: true },
      );
    case "price_changed":
      return done(
        { ...closed, notice: error(copy.shop.priceChanged) },
        { reloadLists: true, reloadBalance: true },
      );
    case "points_off":
      return done({ ...closed, notice: status(copy.shop.pointsOff) }, { markOff: true });
    default:
      return done({ unlocking: false, dialogError: copy.errors.unlockRetry }, {});
  }
}

/** The own unlocks loaded (or failed): a failure leaves `owned` null so priced items stay locked. */
export function ownedLoaded(
  shop: ShopState,
  r: { ok: true; value: { itemIds: string[] } } | { ok: false },
): ShopState {
  return r.ok
    ? { ...shop, owned: r.value.itemIds, ownedStatus: "ready" }
    : { ...shop, owned: null, ownedStatus: "failed" };
}

/** The balance loaded (or failed). A `points_off` answer asks the caller to mark the gate off. */
export function balanceLoaded(
  shop: ShopState,
  r: { ok: true; value: { spend: number } } | { ok: false; code: string },
): { shop: ShopState; markOff: boolean } {
  if (r.ok)
    return { shop: { ...shop, spend: r.value.spend, balanceStatus: "ready" }, markOff: false };
  return {
    shop: { ...shop, spend: null, balanceStatus: "failed" },
    markOff: r.code === "points_off",
  };
}

/** The points gate changed: off clears the balance and any open confirm; on starts with the balance loading. */
export function shopGate(shop: ShopState, on: boolean): ShopState {
  if (on === shop.on) return shop;
  return on
    ? { ...shop, on: true, spend: null, balanceStatus: "loading" }
    : { ...shop, on: false, spend: null, balanceStatus: "loading", ...closed, notice: null };
}
