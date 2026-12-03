import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DIRS,
  DIR_COLUMNS,
  FIXED_COLOURS,
  HAIR_MAP,
  LEG_CUT,
  METROCITY_KEYS,
  PAINT_PALETTE,
  SEATED_KEYS,
  SIT_DROP,
  SIT_DX,
  SIT_GRIDS,
  TYPE_GRIDS,
  mirrorPaint,
  SHADOW_COLOUR,
  SHADOW_MAP,
  SHIRT_MAP,
  SKIN_MAP,
  STAND_SRC,
  WALK_SRC,
  deriveSpecs,
  spriteMapEntries,
} from "./metrocity.mjs";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));

describe("metrocity generator", () => {
  it("generator output equals the committed derive files and the sprite-map MetroCity entries", () => {
    for (const [name, spec] of Object.entries(deriveSpecs()))
      expect(read(`assets/art/derive/${name}`), name).toEqual(spec);
    const map = read("assets/art/sprite-map.json");
    const { source, sprites } = spriteMapEntries();
    expect(map.sources.derived).toEqual(source);
    for (const [key, entry] of Object.entries(sprites))
      expect(map.sprites[key], key).toEqual(entry);
  });

  it("cell rects are 32x32 cuts of the MetroCity grid, (dir*6+frame)*32", () => {
    const specs = deriveSpecs();
    for (const spec of [specs["metrocity-body.json"], specs["metrocity-shirt.json"]]) {
      expect(spec.cells).toHaveLength(20);
      spec.cells.forEach((c: { rect: number[] }, n: number) => {
        const d = DIRS[Math.floor(n / 5)];
        const frame = [STAND_SRC, ...WALK_SRC][n % 5];
        expect(c.rect.slice(2)).toEqual([32, 32]);
        expect(c.rect[0]).toBe((DIR_COLUMNS[d] + frame) * 32);
      });
    }
    expect(Object.values(DIR_COLUMNS)).toEqual([0, 6, 12, 18]);
  });

  it("one walk frame list: four distinct source frames from 1..5, used by body and shirt; stand is source frame 0", () => {
    expect(STAND_SRC).toBe(0);
    expect(new Set(WALK_SRC).size).toBe(4);
    for (const f of WALK_SRC) expect(f >= 1 && f <= 5).toBe(true);
    const specs = deriveSpecs();
    const xs = (s: { cells: { rect: number[] }[] }) => s.cells.map((c) => c.rect[0]);
    expect(xs(specs["metrocity-body.json"])).toEqual(xs(specs["metrocity-shirt.json"]));
  });

  it("every map target is light/mid/dark or in FIXED_COLOURS; FIXED_COLOURS contains #2a3140 and #202a3a", () => {
    const ok = new Set(["light", "mid", "dark", ...FIXED_COLOURS]);
    for (const m of [SKIN_MAP, HAIR_MAP, SHIRT_MAP])
      for (const [from, to] of Object.entries(m)) expect(ok.has(to), `${from} -> ${to}`).toBe(true);
    expect(FIXED_COLOURS).toContain("#2a3140");
    expect(SHADOW_COLOUR).toBe("#202a3a");
    expect(Object.values(SHADOW_MAP)).toEqual([SHADOW_COLOUR]);
  });

  it("METROCITY_KEYS = GAME-005 keys + body/shirt sit.{s,e,n,w} and type.{s,e,n,w}.1 (73)", () => {
    expect(METROCITY_KEYS).toHaveLength(73);
    expect(SEATED_KEYS).toHaveLength(16);
    for (const l of ["body", "shirt"])
      for (const d of DIRS)
        for (const k of [`avatar.${l}.sit.${d}`, `avatar.${l}.type.${d}.1`])
          expect(METROCITY_KEYS, k).toContain(k);
    expect(spriteMapEntries().sprites).toHaveProperty(["avatar.body.type.w.1"]);
  });

  type Cell = { at: number[]; rect: number[]; steps: Record<string, any>[] };
  const sitCells = (layer: "body" | "shirt") =>
    deriveSpecs()[`metrocity-sit-${layer}.json`].cells as Cell[];

  it("sit specs: body and shirt use the same LEG_CUT, shift (SIT_DX, SIT_DROP) per direction; LEG_CUT clears the bottom SIT_DROP rows; 3 <= SIT_DROP <= 4; source is the stand cell of that direction", () => {
    expect(SIT_DROP >= 3 && SIT_DROP <= 4).toBe(true);
    const body = sitCells("body");
    const shirt = sitCells("shirt");
    expect(body).toHaveLength(8);
    DIRS.forEach((d, r) => {
      for (const c of [0, 1]) {
        const b = body[r * 2 + c];
        const s = shirt[r * 2 + c];
        expect(b.at).toEqual([c * 32, r * 32]);
        expect(b.rect[0]).toBe((DIR_COLUMNS[d] + STAND_SRC) * 32);
        expect(s.rect[0]).toBe(b.rect[0]);
        const pick = (cell: Cell, name: string) =>
          cell.steps.filter((x) => name in x).map((x) => x[name]);
        expect(pick(b, "shift")).toEqual([
          { rect: [0, 0, 32, 32 - SIT_DROP], dx: SIT_DX[d], dy: SIT_DROP },
        ]);
        expect(pick(s, "shift")).toEqual(pick(b, "shift"));
        // body clears the head first, then the same leg cut as the shirt.
        expect(pick(b, "clear").slice(1)).toEqual(LEG_CUT[d]);
        expect(pick(s, "clear")).toEqual(LEG_CUT[d]);
        const cut = (y: number) => LEG_CUT[d].some((q) => y >= q[1] && y < q[1] + q[3]);
        for (let y = 32 - SIT_DROP; y < 32; y++) expect(cut(y), `${d} row ${y}`).toBe(true);
      }
    });
  });

  it("type.1 cells = the sit cell steps plus one paint step", () => {
    for (const layer of ["body", "shirt"] as const) {
      const cells = sitCells(layer);
      for (let r = 0; r < 4; r++) {
        const sit = cells[r * 2].steps;
        const type = cells[r * 2 + 1].steps;
        expect(type.slice(0, sit.length)).toEqual(sit);
        expect(type).toHaveLength(sit.length + 1);
        expect(Object.keys(type[sit.length])).toEqual(["paint"]);
        expect(Object.keys(sit[sit.length - 1])).toEqual(["paint"]);
      }
    }
  });

  it("w grids default to mirrorPaint of e; mirrorPaint is an involution and maps x to 32 - x - width", () => {
    const g = { at: [12, 28] as [number, number], rows: [".411.", "abc.o"] };
    expect(mirrorPaint(g)).toEqual({ at: [15, 28], rows: [".114.", "o.cba"] });
    expect(mirrorPaint(mirrorPaint(g))).toEqual(g);
    expect(SIT_GRIDS.w).toEqual(mirrorPaint(SIT_GRIDS.e));
    for (const l of ["body", "shirt"] as const)
      expect(TYPE_GRIDS[l].w).toEqual(mirrorPaint(TYPE_GRIDS[l].e));
    for (const g2 of [
      ...Object.values(SIT_GRIDS),
      ...Object.values(TYPE_GRIDS.body),
      ...Object.values(TYPE_GRIDS.shirt),
    ])
      for (const ch of g2.rows.join(""))
        expect(".-" + Object.keys(PAINT_PALETTE).join("")).toContain(ch);
  });

  it("sit/type body sprite-map entries carry head [BX + SIT_DX[d], BY + SIT_DROP]", () => {
    const { sprites } = spriteMapEntries();
    for (const d of DIRS)
      for (const k of [`avatar.body.sit.${d}`, `avatar.body.type.${d}.1`])
        expect(sprites[k].head, k).toEqual([8 + SIT_DX[d], 1 + SIT_DROP]);
    expect(sprites["avatar.shirt.sit.s"].head).toBeUndefined();
  });
});
