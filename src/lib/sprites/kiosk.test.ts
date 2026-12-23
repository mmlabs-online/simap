import { describe, expect, it } from "vitest";
import { KIOSK_HEADROOM, KIOSK_KEY, kioskBuyAnchor, kioskPlaced } from "./kiosk";

describe("kioskPlaced", () => {
  it("is true only with a kiosk.lottery fixture", () => {
    expect(kioskPlaced([{ sprite: "desk.single" }, { sprite: KIOSK_KEY }])).toBe(true);
    expect(kioskPlaced([{ sprite: "jukebox" }])).toBe(false);
    expect(kioskPlaced([])).toBe(false);
  });
});

describe("kioskBuyAnchor", () => {
  const bounds = { x: 0, y: 0, w: 192, h: 128 };
  const kiosk = { x: 48, y: 64, w: 16, h: 16 };
  const o = { width: 64, height: 44, gap: 4, lift: 0 };

  it("centres above the art top (headroom), gap applied", () => {
    const a = kioskBuyAnchor(kiosk, bounds, 2, o);
    // art top = (64 - headroom) * 2; centre x = (48 + 8) * 2
    expect(a.top).toBe((64 - KIOSK_HEADROOM) * 2 - o.gap - o.height);
    expect(a.left).toBe(112 - o.width / 2);
  });

  it("clamps to top 0 for a kiosk on the top row and inside left/right edges", () => {
    expect(kioskBuyAnchor({ ...kiosk, y: 16 }, bounds, 1, o).top).toBe(0);
    expect(kioskBuyAnchor({ ...kiosk, x: 0 }, bounds, 2, o).left).toBe(0);
    expect(kioskBuyAnchor({ ...kiosk, x: 176 }, bounds, 2, o).left).toBe(192 * 2 - o.width);
  });

  it("a 64 px wide kiosk (D214): centred on the art, clamped at both canvas edges", () => {
    const wide = { x: 64, y: 64, w: 64, h: 16 };
    expect(kioskBuyAnchor(wide, bounds, 1, o).left).toBe(96 - o.width / 2);
    expect(kioskBuyAnchor({ ...wide, x: 0 }, bounds, 1, o).left).toBe(0);
    expect(kioskBuyAnchor({ ...wide, x: 128 }, bounds, 1, o).left).toBe(192 - o.width);
  });

  it("lift moves the box up by lift px (still clamped)", () => {
    const base = kioskBuyAnchor(kiosk, bounds, 2, o);
    expect(kioskBuyAnchor(kiosk, bounds, 2, { ...o, lift: 10 }).top).toBe(base.top - 10);
    expect(kioskBuyAnchor(kiosk, bounds, 2, { ...o, lift: 999 }).top).toBe(0);
  });
});

describe("kioskBuyAnchor headroom", () => {
  const bounds = { x: 0, y: 0, w: 192, h: 128 };
  const box = { x: 48, y: 64, w: 16, h: 16 };
  const o = { width: 64, height: 44, gap: 4, lift: 0 };

  it("the default headroom is unchanged; a given one moves the anchor", () => {
    const base = kioskBuyAnchor(box, bounds, 1, o);
    expect(kioskBuyAnchor(box, bounds, 1, { ...o, headroom: KIOSK_HEADROOM })).toEqual(base);
    expect(kioskBuyAnchor(box, bounds, 1, { ...o, headroom: 0 }).top).toBe(base.top + 16);
  });
});
