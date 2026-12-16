import { describe, expect, it } from "vitest";
import { refusedKey } from "@/lib/character-look/refs";
import type { LookOptions, PixelLookV2 } from "@/lib/character-look/types";
import {
  isItemLocked,
  lockedLookKey,
  unlockRefusal,
  withOwnedVisible,
  type ShopState,
} from "./shop";

const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const BASE = { price: 10, owned: false, wornNow: false, pointsEnabled: true };

describe("isItemLocked", () => {
  it("is locked only for a priced, unowned, unworn item while points are on", () => {
    expect(isItemLocked(BASE)).toBe(true);
    expect(isItemLocked({ ...BASE, price: null })).toBe(false);
    expect(isItemLocked({ ...BASE, pointsEnabled: false })).toBe(false);
    expect(isItemLocked({ ...BASE, owned: true })).toBe(false);
    expect(isItemLocked({ ...BASE, wornNow: true })).toBe(false);
  });
});

const shop = (over: Partial<ShopState> = {}): ShopState => ({
  pointsEnabled: true,
  owned: new Set(),
  prices: new Map([[U(10), 5]]),
  ...over,
});
const required = { skin: U(1), hair: U(2), style: U(3), shirt: U(4), pants: U(5) };

describe("lockedLookKey", () => {
  it("returns the first locked key among top, headwear and face", () => {
    const s = shop({
      prices: new Map([
        [U(10), 5],
        [U(11), 7],
      ]),
    });
    expect(lockedLookKey({ ...required, headwear: U(11), top: U(10) }, {}, s)).toBe("top");
    expect(lockedLookKey({ ...required, headwear: U(11) }, {}, s)).toBe("headwear");
    expect(lockedLookKey({ ...required, face: U(10) }, {}, s)).toBe("face");
  });

  it("a priced id worn in another key does not free this key", () => {
    expect(lockedLookKey({ ...required, top: U(10) }, { headwear: U(10) }, shop())).toBe("top");
    expect(lockedLookKey({ ...required, top: U(10) }, { top: U(10) }, shop())).toBeNull();
  });

  it("owned and points-off items are free; colour keys are never locked", () => {
    expect(
      lockedLookKey({ ...required, top: U(10) }, {}, shop({ owned: new Set([U(10)]) })),
    ).toBeNull();
    expect(
      lockedLookKey({ ...required, top: U(10) }, {}, shop({ pointsEnabled: false })),
    ).toBeNull();
    expect(lockedLookKey({ ...required, skin: U(10) }, {}, shop())).toBeNull();
  });

  it("an unknown id and an empty look are null", () => {
    expect(lockedLookKey({ ...required, top: U(99) }, {}, shop())).toBeNull();
    expect(lockedLookKey({}, {}, shop())).toBeNull();
  });
});

const opts = (): LookOptions => ({
  colours: { skin: [], hair: [], shirt: [], pants: [] } as unknown as LookOptions["colours"],
  hairStyles: [],
  items: [
    {
      id: U(20),
      slot: "headwear",
      builtinKey: null,
      hairMode: null,
      recolourable: false,
      hidden: true,
      imageVersion: 1,
    },
    {
      id: U(21),
      slot: "headwear",
      builtinKey: null,
      hairMode: null,
      recolourable: false,
      hidden: true,
      imageVersion: 1,
    },
    {
      id: U(22),
      slot: "face",
      builtinKey: null,
      hairMode: null,
      recolourable: false,
      hidden: false,
      imageVersion: 1,
    },
  ],
});

describe("lockedLookKey pet", () => {
  it("priced unowned pet -> pet; owned or worn now -> null; points off -> null", () => {
    expect(lockedLookKey({ ...required, pet: U(10) }, {}, shop())).toBe("pet");
    expect(
      lockedLookKey({ ...required, pet: U(10) }, {}, shop({ owned: new Set([U(10)]) })),
    ).toBeNull();
    expect(lockedLookKey({ ...required, pet: U(10) }, { pet: U(10) }, shop())).toBeNull();
    expect(
      lockedLookKey({ ...required, pet: U(10) }, {}, shop({ pointsEnabled: false })),
    ).toBeNull();
  });
});

describe("withOwnedVisible", () => {
  it("shows owned hidden items, leaves the rest and does not mutate", () => {
    const o = opts();
    const out = withOwnedVisible(o, new Set([U(20), U(22)]));
    expect(out.items.map((i) => i.hidden)).toEqual([false, true, false]);
    expect(o.items.map((i) => i.hidden)).toEqual([true, true, false]);
  });

  it("refusedKey accepts an owned hidden item and still refuses an unowned hidden one", () => {
    const o = withOwnedVisible(opts(), new Set([U(20)]));
    const look = (id: string): Partial<PixelLookV2> => ({ headwear: id });
    expect(refusedKey(look(U(20)), {}, o, ["headwear"])).toBeNull();
    expect(refusedKey(look(U(21)), {}, o, ["headwear"])).toBe("headwear");
  });
});

describe("unlockRefusal", () => {
  const ok = { owned: false, hidden: false, price: 10, spend: 10 };
  it("orders owned, hidden, free, balance", () => {
    expect(unlockRefusal({ owned: true, hidden: true, price: null, spend: 0 })).toBe(
      "already_unlocked",
    );
    expect(unlockRefusal({ ...ok, hidden: true, spend: 0 })).toBe("not_allowed");
    expect(unlockRefusal({ ...ok, price: null, spend: 0 })).toBe("not_allowed");
    expect(unlockRefusal({ ...ok, spend: 9 })).toBe("not_enough_points");
  });

  it("price_changed sits after not_allowed and before not_enough_points; equal or absent passes", () => {
    expect(unlockRefusal({ ...ok, expectedPrice: 5, spend: 0 })).toBe("price_changed");
    expect(unlockRefusal({ ...ok, expectedPrice: 10 })).toBeNull();
    expect(unlockRefusal({ ...ok, expectedPrice: null, spend: 9 })).toBe("not_enough_points");
    expect(unlockRefusal({ ...ok, price: null, expectedPrice: 5 })).toBe("not_allowed");
    expect(unlockRefusal({ ...ok, hidden: true, expectedPrice: 5 })).toBe("not_allowed");
    expect(unlockRefusal({ ...ok, owned: true, expectedPrice: 5 })).toBe("already_unlocked");
  });

  it("a balance equal to the price passes; a negative balance does not", () => {
    expect(unlockRefusal(ok)).toBeNull();
    expect(unlockRefusal({ ...ok, spend: -1 })).toBe("not_enough_points");
  });
});
