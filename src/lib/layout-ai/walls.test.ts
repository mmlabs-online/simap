import { describe, expect, it } from "vitest";
import { roomFrame } from "./frame";
import { COMPILE_CATALOG, row, testCtx } from "./test-catalog";
import { placeOpening, visibleWallKeys, wallRing, type Fixture } from "./walls";
import type { WallSide } from "./types";

const ctxOf = (w: number, h: number, hide: string[] = []) =>
  testCtx(w, h, {
    items: COMPILE_CATALOG.map((i) => (hide.includes(i.builtinKey) ? { ...i, hidden: true } : i)),
  });
const ringOf = (ctx: ReturnType<typeof ctxOf>) => wallRing(ctx.frame, ctx.specs, ctx.visibleWalls);
/** Row-major, one line per y, `key@x` per tile. */
const picture = (tiles: Fixture[]) => {
  const byY = new Map<number, string[]>();
  for (const t of tiles)
    byY.set(t.y, [...(byY.get(t.y) ?? []), `${t.sprite.replace("wall.", "")}@${t.x}`]);
  return [...byY].map(([y, xs]) => `${y}: ${xs.join(" ")}`);
};

describe("wallRing", () => {
  it("golden ring 6x5 and 12x8 (inline snapshot of key@x,y)", () => {
    expect(picture(ringOf(ctxOf(6, 5)).tiles)).toMatchInlineSnapshot(`
      [
        "0: corner.nw@0 top@1 top@2 top@3 top@4 corner.ne@5",
        "1: corner.nw.face@0 face@1 face@2 face@3 face@4 corner.ne.face@5",
        "2: side.w@0 side.e@5",
        "3: side.w@0 side.e@5",
        "4: corner.sw@0 front@1 front@2 front@3 front@4 corner.se@5",
      ]
    `);
    const big = ringOf(ctxOf(12, 8)).tiles;
    expect(big).toHaveLength(12 * 2 + 5 * 2 + 12 + 0);
    expect(picture(big)).toMatchInlineSnapshot(`
      [
        "0: corner.nw@0 top@1 top@2 top@3 top@4 top@5 top@6 top@7 top@8 top@9 top@10 corner.ne@11",
        "1: corner.nw.face@0 face@1 face@2 face@3 face@4 face@5 face@6 face@7 face@8 face@9 face@10 corner.ne.face@11",
        "2: side.w@0 side.e@11",
        "3: side.w@0 side.e@11",
        "4: side.w@0 side.e@11",
        "5: side.w@0 side.e@11",
        "6: side.w@0 side.e@11",
        "7: corner.sw@0 front@1 front@2 front@3 front@4 front@5 front@6 front@7 front@8 front@9 front@10 corner.se@11",
      ]
    `);
    expect(big.every((t) => t.rotation === 0)).toBe(true);
  });

  it("hidden wall.top falls back to wall.base; resized wall row falls back", () => {
    const hidden = ringOf(ctxOf(6, 5, ["wall.top"]));
    expect(hidden.tiles.filter((t) => t.y === 0).map((t) => t.sprite)).toEqual([
      "wall.corner.nw",
      "wall.base",
      "wall.base",
      "wall.base",
      "wall.base",
      "wall.corner.ne",
    ]);
    expect(hidden.missing).toEqual([]);
    const items = COMPILE_CATALOG.map((i) => (i.builtinKey === "wall.face" ? { ...i, w: 2 } : i));
    const resized = ringOf(testCtx(6, 5, { items }));
    expect(resized.tiles.find((t) => t.x === 2 && t.y === 1)?.sprite).toBe("wall.base");
  });

  it("all wall keys and wall.base hidden -> no walls + walls_missing; some roles -> walls_missing detail", () => {
    const keys = COMPILE_CATALOG.filter((i) => i.group === "wall").map((i) => i.builtinKey);
    const none = ringOf(ctxOf(6, 5, keys));
    expect(none.tiles).toEqual([]);
    expect(none.missing).toHaveLength(11);
    const some = ringOf(ctxOf(6, 5, ["wall.top", "wall.base"]));
    expect(some.missing).toEqual(["top"]);
    expect(some.tiles.some((t) => t.y === 0 && t.x === 2)).toBe(false);
  });

  it("no ring without a perimeter", () => {
    const ctx = testCtx(6, 5, { perimeter: false });
    expect(wallRing(ctx.frame, ctx.specs, ctx.visibleWalls).tiles).toEqual([]);
  });

  it("visibleWallKeys lists visible wall rows only", () => {
    const keys = visibleWallKeys([
      ...COMPILE_CATALOG,
      row("wall.front", "x", "wall", 1, 1, { hidden: true }),
    ]);
    expect(keys.has("wall.top")).toBe(true);
    expect(keys.has("wall.base")).toBe(true);
    expect(keys.has("door")).toBe(false);
  });
});

describe("placeOpening", () => {
  const frame = roomFrame(10, 8, true);
  const ctx = ctxOf(10, 8);
  const door = (wall: WallSide, offset: number) =>
    placeOpening({ id: "d", wall, offset, item: "door" }, "door", frame, ctx.specs);
  const win = (wall: WallSide, offset: number, item = "window.single") =>
    placeOpening({ id: "w", wall, offset, item }, "window", frame, ctx.specs);

  it("door on each wall: rotation, position flush with outer edge, wall tiles removed, entry tile reserved", () => {
    const at = (r: ReturnType<typeof door>) => {
      if (!r.ok) throw new Error(r.code);
      return {
        f: [r.fixture.x, r.fixture.y, r.fixture.rotation],
        tiles: r.tiles.map((t) => `${t.x},${t.y}`),
        reserved: r.reserved.map((t) => `${t.x},${t.y}`),
      };
    };
    expect(at(door("n", 4))).toEqual({ f: [4, 0, 180], tiles: ["4,0", "4,1"], reserved: ["4,2"] });
    expect(at(door("s", 4))).toEqual({
      f: [4, 6, 0],
      tiles: ["4,6", "4,7"],
      reserved: ["4,6", "4,5"],
    });
    expect(at(door("e", 3))).toEqual({
      f: [8, 3, 90],
      tiles: ["8,3", "9,3"],
      reserved: ["8,3", "7,3"],
    });
    expect(at(door("w", 3))).toEqual({
      f: [0, 3, 270],
      tiles: ["0,3", "1,3"],
      reserved: ["1,3", "2,3"],
    });
  });

  it("window on each wall: inner edge", () => {
    const pos = (r: ReturnType<typeof win>) => (r.ok ? [r.fixture.x, r.fixture.y] : r.code);
    expect(pos(win("n", 3))).toEqual([3, 1]);
    expect(pos(win("s", 3))).toEqual([3, 7]);
    expect(pos(win("e", 3))).toEqual([9, 3]);
    expect(pos(win("w", 3))).toEqual([0, 3]);
    const wide = win("n", 3, "window.double");
    expect(wide.ok && wide.tiles).toEqual([
      { x: 3, y: 1 },
      { x: 4, y: 1 },
    ]);
  });

  it("window.double on e/w -> opening_too_deep", () => {
    expect(win("e", 3, "window.double")).toEqual({ ok: false, code: "opening_too_deep" });
    expect(win("w", 3, "window.double")).toEqual({ ok: false, code: "opening_too_deep" });
  });

  it("door deeper than wall + 1 -> opening_too_deep; unknown item -> not_in_palette", () => {
    const deep = (w: number, h: number) => ({
      ...ctx.specs("door")!,
      w,
      h,
    });
    const specs = (k: string) => (k === "deep" ? deep(1, 4) : ctx.specs(k));
    expect(
      placeOpening({ id: "d", wall: "s", offset: 3, item: "deep" }, "door", frame, specs),
    ).toEqual({
      ok: false,
      code: "opening_too_deep",
    });
    expect(
      placeOpening({ id: "d", wall: "s", offset: 3, item: "nope" }, "door", frame, specs),
    ).toEqual({
      ok: false,
      code: "not_in_palette",
    });
  });
});
