import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DIRS,
  BLINK_GRIDS,
  BLINK_KEYS,
  DIR_COLUMNS,
  FIXED_COLOURS,
  HAIR_MAP,
  HAIR_ROWS,
  HAIR_ROW_MAP,
  HAIR_STYLE_IDS,
  HEAD_BOX,
  NECK_Y,
  LEG_CUT,
  METROCITY_KEYS,
  PAINT_PALETTE,
  SEATED_KEYS,
  SIT_DROP,
  SIT_DX,
  SIT_GRIDS,
  SIT_LIFT,
  SIT_WAVE_GRIDS,
  SIT_WAVE_KEYS,
  SIT_WAVE_RECT,
  SEAT_ROW,
  TRANS_CUT,
  TRANS_DROP,
  TRANS_KEYS,
  TRANS_LIFT,
  TYPE_GRIDS,
  WAVE_GRIDS,
  WAVE_KEYS,
  WAVE_RECT,
  mirrorPaint,
  SHADOW_COLOUR,
  SHADOW_MAP,
  SHIRT_MAP,
  SKIN_MAP,
  SKIN_ROW,
  SOURCES,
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
    for (const m of [SKIN_MAP, HAIR_MAP, ...Object.values(HAIR_ROW_MAP), SHIRT_MAP])
      for (const [from, to] of Object.entries(m)) expect(ok.has(to), `${from} -> ${to}`).toBe(true);
    expect(FIXED_COLOURS).toContain("#2a3140");
    expect(SHADOW_COLOUR).toBe("#202a3a");
    expect(Object.values(SHADOW_MAP)).toEqual([SHADOW_COLOUR]);
  });

  it("METROCITY_KEYS = GAME-006 keys + head.blink.<d> + hair.<s>.<d> for every style in HAIR_ROWS (>= 6 styles)", () => {
    expect(HAIR_STYLE_IDS.length).toBeGreaterThanOrEqual(6);
    expect(HAIR_STYLE_IDS).toEqual(HAIR_STYLE_IDS.map((_, i) => i + 1));
    expect(Object.keys(HAIR_ROWS).map(Number)).toEqual(HAIR_STYLE_IDS);
    expect(METROCITY_KEYS).toHaveLength(73 + 8 + 4 + 4 + 4 + 4 * (HAIR_STYLE_IDS.length - 3));
    expect(BLINK_KEYS).toEqual(DIRS.map((d) => `avatar.head.blink.${d}`));
    for (const k of BLINK_KEYS) expect(METROCITY_KEYS, k).toContain(k);
    for (const s of HAIR_STYLE_IDS)
      for (const d of DIRS) expect(METROCITY_KEYS).toContain(`avatar.hair.${s}.${d}`);
    expect(SEATED_KEYS).toHaveLength(16);
    for (const l of ["body", "shirt"])
      for (const d of DIRS)
        for (const k of [`avatar.${l}.sit.${d}`, `avatar.${l}.type.${d}.1`])
          expect(METROCITY_KEYS, k).toContain(k);
    expect(spriteMapEntries().sprites).toHaveProperty(["avatar.body.type.w.1"]);
  });

  it("HAIR_ROWS keeps 1:3, 2:7, 3:5 and the style 1-3 hair cells use HAIR_MAP unchanged; new rows are distinct and not 3/5/7", () => {
    expect([HAIR_ROWS[1], HAIR_ROWS[2], HAIR_ROWS[3]]).toEqual([3, 7, 5]);
    const rows = Object.values(HAIR_ROWS);
    expect(new Set(rows).size).toBe(rows.length);
    const hair = deriveSpecs()["metrocity-hair.json"].cells as Cell[];
    expect(hair).toHaveLength(4 * HAIR_STYLE_IDS.length);
    DIRS.forEach((d, r) =>
      HAIR_STYLE_IDS.forEach((style, i) => {
        const c = hair[r * HAIR_STYLE_IDS.length + i];
        expect(c.at, `${style}.${d}`).toEqual([r * 32, i * 32]);
        const row = HAIR_ROWS[style as keyof typeof HAIR_ROWS];
        expect(c.rect, `${style}.${d}`).toEqual([
          (DIR_COLUMNS[d === "w" ? "e" : d] + STAND_SRC) * 32,
          row * 32,
          32,
          32,
        ]);
        expect(c.steps.at(-1), `${style}.${d}`).toEqual(
          d === "w" ? { mirror: true } : c.steps.at(-1),
        );
        expect(
          c.steps.some((x) => "mirror" in x),
          `${style}.${d}`,
        ).toBe(d === "w");
        const map = c.steps.find((x) => "map" in x)!.map;
        if (style <= 3) expect(map).toEqual(HAIR_MAP);
        else {
          expect(map).toEqual({ ...HAIR_MAP, ...HAIR_ROW_MAP[row as keyof typeof HAIR_ROW_MAP] });
          expect(HAIR_ROW_MAP, `row ${row}`).toHaveProperty([String(row)]);
        }
      }),
    );
  });

  it("blink cells = the head cell steps plus one paint step (none for n); w grid = mirrorPaint(e); grids use only PAINT_PALETTE letters, no w", () => {
    const head = deriveSpecs()["metrocity-head.json"].cells as Cell[];
    expect(head).toHaveLength(8);
    DIRS.forEach((d, r) => {
      const open = head[r * 2];
      const blink = head[r * 2 + 1];
      expect(open.at).toEqual([r * 32, 0]);
      expect(blink.at).toEqual([r * 32, 32]);
      expect(blink.rect).toEqual(open.rect);
      const paints = blink.steps.filter((x) => "paint" in x);
      expect(blink.steps.slice(0, open.steps.length)).toEqual(open.steps);
      const grid = BLINK_GRIDS[d];
      if (grid === null) {
        expect(blink.steps).toEqual(open.steps);
        return;
      }
      expect(paints).toHaveLength(1);
      expect(blink.steps).toHaveLength(open.steps.length + 1);
      expect(paints[0].paint.rows).toEqual(grid.rows);
      expect(paints[0].paint.at).toEqual(grid.at);
      for (const ch of grid.rows.join(""))
        if (ch !== ".") {
          expect(Object.keys(PAINT_PALETTE), ch).toContain(ch);
          expect(ch).not.toBe("w");
        }
    });
    expect(BLINK_GRIDS.n).toBeNull();
    expect(BLINK_GRIDS.w).toEqual(mirrorPaint(BLINK_GRIDS.e!));
  });

  it("head and hair sprite-map rects: blink at sheet row 1, hair row i = index in HAIR_STYLE_IDS, anchor [-BX, -BY]", () => {
    const { sprites } = spriteMapEntries();
    const [bx, by, bw, bh] = HEAD_BOX;
    DIRS.forEach((d, r) => {
      expect(sprites[`avatar.head.blink.${d}`]).toMatchObject({
        sheet: "metrocity-head",
        rect: [r * 32 + bx, 32 + by, bw, NECK_Y[d] - by],
        anchor: [-bx, -by],
      });
      HAIR_STYLE_IDS.forEach((s, i) =>
        expect(sprites[`avatar.hair.${s}.${d}`]).toMatchObject({
          sheet: "metrocity-hair",
          rect: [r * 32 + bx, i * 32 + by, bw, bh],
          anchor: [-bx, -by],
        }),
      );
    });
  });

  type Cell = { at: number[]; src?: string; rect: number[]; steps: Record<string, any>[] };
  const sitCells = (layer: "body" | "shirt") =>
    deriveSpecs()[`metrocity-sit-${layer}.json`].cells as Cell[];

  it("sit specs: body and shirt use the same LEG_CUT, shift (SIT_DX, SIT_DROP) per direction; LEG_CUT clears the bottom SIT_DROP rows; 3 <= SIT_DROP <= 4; source is the stand cell of that direction", () => {
    expect(SIT_DROP >= 3 && SIT_DROP <= 4).toBe(true);
    const body = sitCells("body");
    const shirt = sitCells("shirt");
    expect(body).toHaveLength(12);
    DIRS.forEach((d, r) => {
      for (const c of [0, 1]) {
        const b = body[r * 3 + c];
        const s = shirt[r * 3 + c];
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
        const sit = cells[r * 3].steps;
        const type = cells[r * 3 + 1].steps;
        expect(type.slice(0, sit.length)).toEqual(sit);
        expect(type).toHaveLength(sit.length + 1);
        expect(Object.keys(type[sit.length])).toEqual(["paint"]);
        expect(Object.keys(sit[sit.length - 1])).toEqual(["paint"]);
      }
    }
  });

  it("TRANS_KEYS are 8 and in METROCITY_KEYS; sprite-map entries carry the head and lift anchors", () => {
    expect(TRANS_KEYS).toHaveLength(8);
    for (const k of TRANS_KEYS) expect(METROCITY_KEYS, k).toContain(k);
    const sprites = spriteMapEntries().sprites;
    for (const d of DIRS) {
      expect(sprites[`avatar.body.trans.${d}`].head).toEqual([
        HEAD_BOX[0],
        HEAD_BOX[1] + TRANS_DROP,
      ]);
      expect(sprites[`avatar.body.trans.${d}`].anchor).toEqual([0, TRANS_LIFT[d]]);
      expect(sprites[`avatar.shirt.trans.${d}`].anchor).toEqual([0, TRANS_LIFT[d]]);
      expect(sprites[`avatar.shirt.trans.${d}`]).not.toHaveProperty("head");
    }
  });

  it("WAVE_KEYS are 4 and in METROCITY_KEYS; the wave cells cut the s stand cell; body entries carry head [BX, BY] and no anchor, like stand.s", () => {
    expect(WAVE_KEYS).toHaveLength(4);
    for (const k of WAVE_KEYS) expect(METROCITY_KEYS, k).toContain(k);
    const spec = deriveSpecs()["metrocity-wave.json"];
    expect(spec.out.size).toEqual([64, 128]);
    const waveCells = (spec.cells as Cell[]).filter((c) => c.at[1] < 64);
    expect(waveCells).toHaveLength(4);
    for (const c of waveCells) {
      const body = c.at[1] === 0;
      expect(c.rect).toEqual([(DIR_COLUMNS.s + STAND_SRC) * 32, body ? SKIN_ROW * 32 : 0, 32, 32]);
      expect(c.src).toBe(body ? SOURCES.body : SOURCES.outfit);
      expect(c.steps.at(-1)).toHaveProperty("paint");
    }
    const sprites = spriteMapEntries().sprites;
    for (const f of [0, 1]) {
      expect(sprites[`avatar.body.wave.s.${f}`]).toMatchObject({
        sheet: "metrocity-wave",
        rect: [f * 32, 0, 32, 32],
        head: [HEAD_BOX[0], HEAD_BOX[1]],
      });
      expect(sprites[`avatar.body.wave.s.${f}`]).not.toHaveProperty("anchor");
      expect(sprites[`avatar.shirt.wave.s.${f}`].rect).toEqual([f * 32, 32, 32, 32]);
      expect(sprites[`avatar.shirt.wave.s.${f}`]).not.toHaveProperty("head");
    }
  });

  it("SIT_WAVE_KEYS are 4 and in METROCITY_KEYS; the seated wave cells (rows 2-3) use the sit s steps plus one paint step; entries carry the sit.s head and anchor", () => {
    expect(SIT_WAVE_KEYS).toHaveLength(4);
    for (const k of SIT_WAVE_KEYS) expect(METROCITY_KEYS, k).toContain(k);
    const spec = deriveSpecs()["metrocity-wave.json"];
    expect(spec.out.size).toEqual([64, 128]);
    expect(spec.cells).toHaveLength(8);
    const cells = spec.cells as Cell[];
    expect(cells.filter((c) => c.at[1] < 64)).toHaveLength(4);
    for (const c of cells.filter((c) => c.at[1] >= 64)) {
      const body = c.at[1] === 64;
      expect(c.rect).toEqual([(DIR_COLUMNS.s + STAND_SRC) * 32, body ? SKIN_ROW * 32 : 0, 32, 32]);
      const sitCell = deriveSpecs()[`metrocity-sit-${body ? "body" : "shirt"}.json`]
        .cells[0] as Cell;
      expect(c.steps.slice(0, -1)).toEqual(sitCell.steps);
      expect(c.steps.at(-1)).toHaveProperty("paint");
    }
    const sprites = spriteMapEntries().sprites;
    for (const f of [0, 1]) {
      expect(sprites[`avatar.body.sitwave.s.${f}`]).toMatchObject({
        sheet: "metrocity-wave",
        rect: [f * 32, 64, 32, 32],
        head: [HEAD_BOX[0] + SIT_DX.s, HEAD_BOX[1] + SIT_DROP],
        anchor: [0, SIT_LIFT.s],
      });
      expect(sprites[`avatar.shirt.sitwave.s.${f}`]).toMatchObject({
        rect: [f * 32, 96, 32, 32],
        anchor: [0, SIT_LIFT.s],
      });
      expect(sprites[`avatar.shirt.sitwave.s.${f}`]).not.toHaveProperty("head");
    }
  });

  it("SIT_WAVE_RECT is the union box of the seated wave grids; every grid letter is a PAINT_PALETTE letter, '.' or '-'; frame 0 differs from frame 1", () => {
    const [x, y, w, h] = SIT_WAVE_RECT;
    const grids = [...SIT_WAVE_GRIDS.body, ...SIT_WAVE_GRIDS.shirt];
    expect(Math.min(...grids.map((g) => g.at[0]))).toBe(x);
    expect(Math.min(...grids.map((g) => g.at[1]))).toBe(y);
    expect(Math.max(...grids.map((g) => g.at[0] + g.rows[0].length))).toBe(x + w);
    expect(Math.max(...grids.map((g) => g.at[1] + g.rows.length))).toBe(y + h);
    for (const g of grids) {
      expect(new Set(g.rows.map((r) => r.length)).size).toBe(1);
      for (const c of g.rows.join(""))
        expect(c === "." || c === "-" || c in PAINT_PALETTE).toBe(true);
    }
    expect(SIT_WAVE_GRIDS.body[0].rows).not.toEqual(SIT_WAVE_GRIDS.body[1].rows);
  });

  it("WAVE_RECT is the union box of the wave grids and every grid letter is a PAINT_PALETTE letter, '.' or '-'", () => {
    const [x, y, w, h] = WAVE_RECT;
    const grids = [...WAVE_GRIDS.body, ...WAVE_GRIDS.shirt];
    expect(Math.min(...grids.map((g) => g.at[0]))).toBe(x);
    expect(Math.min(...grids.map((g) => g.at[1]))).toBe(y);
    expect(Math.max(...grids.map((g) => g.at[0] + g.rows[0].length))).toBe(x + w);
    expect(Math.max(...grids.map((g) => g.at[1] + g.rows.length))).toBe(y + h);
    for (const g of grids) {
      expect(new Set(g.rows.map((r) => r.length)).size).toBe(1);
      for (const c of g.rows.join(""))
        expect(c === "." || c === "-" || c in PAINT_PALETTE).toBe(true);
    }
    expect(WAVE_GRIDS.body[0].rows).not.toEqual(WAVE_GRIDS.body[1].rows);
  });

  it("trans cell = stand cell, body clears the head, TRANS_CUT removed, one shift of TRANS_DROP above it; sit and type cells keep their column", () => {
    for (const layer of ["body", "shirt"] as const) {
      const cells = sitCells(layer);
      expect(cells).toHaveLength(12);
      DIRS.forEach((d, r) => {
        const c = cells[r * 3 + 2];
        expect(c.at).toEqual([64, r * 32]);
        expect(c.rect).toEqual(cells[r * 3].rect);
        const pick = (name: string) => c.steps.filter((x) => name in x).map((x) => x[name]);
        expect(pick("clear").slice(layer === "body" ? 1 : 0)).toEqual([TRANS_CUT[d]]);
        expect(pick("shift")).toEqual([
          { rect: [0, 0, 32, TRANS_CUT[d][1]], dx: 0, dy: TRANS_DROP },
        ]);
        expect(pick("paint")).toEqual([]);
        expect(TRANS_CUT[d][3]).toBe(TRANS_DROP);
      });
    }
  });

  it("trans hips row is within 1 row of the midpoint of the stand and sit hips rows, per direction", () => {
    for (const d of DIRS) {
      const stand = SEAT_ROW[d] - SIT_DROP;
      const sit = SEAT_ROW[d] - SIT_LIFT[d];
      const trans = stand + TRANS_DROP - TRANS_LIFT[d];
      expect(Math.abs(trans - (stand + sit) / 2), d).toBeLessThanOrEqual(1);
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
