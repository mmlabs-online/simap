import { describe, expect, it } from "vitest";
import { portalCopy } from "../copy/portal";
import type { PointsMemberResult } from "../points/points-member-api";
import { submitOutcome } from "../points/request-id";
import { shopOn } from "./test-look";
import {
  balanceLoaded,
  checkReason,
  ownedLoaded,
  SHOP_OFF,
  settleUnlock,
  shopGate,
  unlockCheck,
  unlockRequestId,
} from "./wardrobe-shop-state";

const copy = portalCopy.profile.character;
const item = { id: "i1", name: "Tee" };
const ok = (status = 201, spend = 50): PointsMemberResult<never> =>
  ({
    ok: true,
    status,
    value: { unlock: { itemId: "i1", price: 250, unlockedAt: "t" }, spend },
  }) as never;
const fail = (code: string, status: number | null): PointsMemberResult<never> => ({
  ok: false,
  code,
  status,
});
const open = () => shopOn({ confirm: "i1", unlocking: true });

describe("unlockCheck", () => {
  it("enough, equal and short balances", () => {
    expect(unlockCheck(shopOn({ spend: 300 }), 250)).toEqual({ ok: true });
    expect(unlockCheck(shopOn({ spend: 250 }), 250)).toEqual({ ok: true });
    expect(unlockCheck(shopOn({ spend: 210 }), 250)).toEqual({
      ok: false,
      reason: "short",
      need: 40,
    });
    expect(unlockCheck(shopOn({ spend: -5 }), 250)).toMatchObject({ reason: "short", need: 255 });
  });

  it("loading and failed loads are not ok", () => {
    expect(unlockCheck(shopOn({ spend: null, balanceStatus: "loading" }), 1)).toEqual({
      ok: false,
      reason: "loading",
    });
    expect(unlockCheck(shopOn({ owned: null, ownedStatus: "loading" }), 1)).toMatchObject({
      reason: "loading",
    });
    expect(unlockCheck(shopOn({ balanceStatus: "failed", spend: null }), 1)).toMatchObject({
      reason: "unavailable",
    });
    expect(unlockCheck(shopOn({ ownedStatus: "failed", owned: null }), 1)).toMatchObject({
      reason: "unavailable",
    });
  });

  it("checkReason texts", () => {
    expect(checkReason({ ok: true })).toBeNull();
    expect(checkReason({ ok: false, reason: "short", need: 40 })).toBe("You need 40 more cookies");
    expect(checkReason({ ok: false, reason: "loading" })).toBe(copy.shop.reasonLoading);
    expect(checkReason({ ok: false, reason: "unavailable" })).toBe(copy.shop.reasonUnavailable);
  });
});

describe("unlockRequestId", () => {
  const gen = () => "new";
  it("keeps the id for the same item only", () => {
    expect(unlockRequestId({ itemId: "a", id: "kept" }, "a", gen)).toEqual({
      itemId: "a",
      id: "kept",
    });
    expect(unlockRequestId({ itemId: "a", id: "kept" }, "b", gen)).toEqual({
      itemId: "b",
      id: "new",
    });
    expect(unlockRequestId(null, "a", gen)).toEqual({ itemId: "a", id: "new" });
  });
});

describe("settleUnlock select", () => {
  it("select is true for ok and already_unlocked, false otherwise", () => {
    expect(settleUnlock(open(), item, ok()).effects.select).toBe(true);
    expect(settleUnlock(open(), item, fail("already_unlocked", 409)).effects.select).toBe(true);
    for (const code of ["not_enough_points", "not_allowed", "price_changed", "points_off", "x"])
      expect(settleUnlock(open(), item, fail(code, 409)).effects.select).toBe(false);
  });
});

describe("settleUnlock", () => {
  it("201 and 200: owned gains the item, spend from the response, dialog closed, success notice", () => {
    for (const status of [201, 200]) {
      const { shop, effects } = settleUnlock(open(), item, ok(status, 50));
      expect(shop).toMatchObject({ owned: ["i1"], spend: 50, confirm: null, unlocking: false });
      expect(shop.notice).toEqual({ tone: "status", text: copy.shop.unlocked("Tee") });
      expect(effects).toMatchObject({ reloadOwned: true, markOff: false });
    }
  });

  it("409 already_unlocked: treated as owned, neutral notice, reloads owned and balance", () => {
    const { shop, effects } = settleUnlock(open(), item, fail("already_unlocked", 409));
    expect(shop.owned).toEqual(["i1"]);
    expect(shop.confirm).toBeNull();
    expect(shop.notice?.text).toBe(copy.shop.alreadyOwned("Tee"));
    expect(effects).toMatchObject({ reloadOwned: true, reloadBalance: true });
  });

  it("422 not_enough_points: dialog stays open with the error, reloads the balance", () => {
    const { shop, effects } = settleUnlock(open(), item, fail("not_enough_points", 422));
    expect(shop).toMatchObject({
      confirm: "i1",
      unlocking: false,
      dialogError: copy.errors.notEnoughPoints,
    });
    expect(effects).toMatchObject({ reloadBalance: true, reloadOwned: false });
  });

  it("not_allowed and not_found: dialog closed, error notice, reloads lists and owned", () => {
    for (const code of ["not_allowed", "not_found"]) {
      const { shop, effects } = settleUnlock(open(), item, fail(code, 409));
      expect(shop.confirm).toBeNull();
      expect(shop.notice).toEqual({ tone: "error", text: copy.shop.notForSale });
      expect(effects).toMatchObject({ reloadLists: true, reloadOwned: true });
    }
  });

  it("409 price_changed: dialog closed, error notice, reloads lists and balance; a definite outcome", () => {
    const r = fail("price_changed", 409);
    const { shop, effects } = settleUnlock(open(), item, r);
    expect(shop.confirm).toBeNull();
    expect(shop.notice).toEqual({ tone: "error", text: copy.shop.priceChanged });
    expect(effects).toMatchObject({ reloadLists: true, reloadBalance: true });
    expect(submitOutcome(r)).toBe("refused");
  });

  it("409 points_off: marks the gate off and closes", () => {
    const { shop, effects } = settleUnlock(open(), item, fail("points_off", 409));
    expect(effects.markOff).toBe(true);
    expect(shop.confirm).toBeNull();
    expect(shop.notice?.text).toBe(copy.shop.pointsOff);
  });

  it("unknown outcome: dialog stays open with a retry error, no reloads", () => {
    for (const status of [null, 503]) {
      const { shop, effects } = settleUnlock(open(), item, fail("unavailable", status));
      expect(shop).toMatchObject({
        confirm: "i1",
        unlocking: false,
        dialogError: copy.errors.unlockRetry,
      });
      expect(Object.values(effects).some(Boolean)).toBe(false);
    }
  });
});

describe("loads and gate", () => {
  it("ownedLoaded: failure leaves owned null and status failed", () => {
    expect(ownedLoaded(SHOP_OFF, { ok: true, value: { itemIds: ["a"] } })).toMatchObject({
      owned: ["a"],
      ownedStatus: "ready",
    });
    expect(ownedLoaded(shopOn(), { ok: false })).toMatchObject({
      owned: null,
      ownedStatus: "failed",
    });
  });

  it("balanceLoaded: ready, failed, and points_off asks to mark off", () => {
    expect(balanceLoaded(shopOn({ spend: null }), { ok: true, value: { spend: 9 } })).toMatchObject(
      {
        shop: { spend: 9, balanceStatus: "ready" },
        markOff: false,
      },
    );
    expect(balanceLoaded(shopOn(), { ok: false, code: "unavailable" })).toMatchObject({
      shop: { spend: null, balanceStatus: "failed" },
      markOff: false,
    });
    expect(balanceLoaded(shopOn(), { ok: false, code: "points_off" }).markOff).toBe(true);
  });

  it("shopGate: off clears the balance, the confirm and the notice; on starts loading", () => {
    const off = shopGate(shopOn({ confirm: "i1", notice: { tone: "status", text: "x" } }), false);
    expect(off).toMatchObject({ on: false, spend: null, confirm: null, notice: null });
    expect(shopGate(SHOP_OFF, true)).toMatchObject({
      on: true,
      spend: null,
      balanceStatus: "loading",
    });
    const same = shopOn();
    expect(shopGate(same, true)).toBe(same);
  });
});
