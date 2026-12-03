import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadRegistry, resolveSources, ROOT } from "./pack.mjs";
import { decodePng } from "./png.mjs";
import { listColours } from "./palette.mjs";
import { crop, create, fillRect } from "./raster.mjs";
import {
  FURNITURE_PALETTE,
  RECOLOUR_SOURCES,
  SECTION3,
  SHADOW,
  beforeAfterSheet,
  offPalette,
  recolourImg,
  suggestTable,
  tableFor,
} from "./recolour.mjs";

const table = JSON.parse(readFileSync("assets/art/recolour-map.json", "utf8"));
const spriteMap = JSON.parse(readFileSync("assets/art/sprite-map.json", "utf8"));

function px(rows: [number, number, number, number][]) {
  const img = create(rows.length, 1);
  rows.forEach((c, i) => img.data.set(c, i * 4));
  return img;
}

describe("palette", () => {
  it("SECTION3 equals simap-style2.hex minus the avatar greys, plus the shadow", () => {
    const hex = readFileSync("assets/art/palette/simap-style2.hex", "utf8")
      .split("\n")
      .filter(Boolean)
      .map((h) => `#${h.trim()}`)
      .filter((h) => !["#c8c8c8", "#9a9a9a", "#6c6c6c"].includes(h));
    expect(new Set(Object.values(SECTION3).flat())).toEqual(new Set(hex));
    expect(FURNITURE_PALETTE.has(SHADOW)).toBe(true);
  });

  it("FURNITURE_PALETTE excludes the State overlay colours", () => {
    for (const c of ["#14b8a6", "#f59e0b", "#ef4444"]) expect(FURNITURE_PALETTE.has(c)).toBe(false);
  });
});

describe("recolourImg", () => {
  it("maps only table colours and keeps alpha", () => {
    const img = px([
      [0, 0, 0, 255],
      [0, 0, 0, 0x40],
      [0x2a, 0x31, 0x40, 255],
      [1, 2, 3, 255],
    ]);
    const r = recolourImg(img, { "#000000": SHADOW, "#010203": "#2a3140" });
    expect(r.unmapped).toEqual([]);
    expect([...r.img.data]).toEqual([
      0x20, 0x2a, 0x3a, 255, 0x20, 0x2a, 0x3a, 0x40, 0x2a, 0x31, 0x40, 255, 0x2a, 0x31, 0x40, 255,
    ]);
  });

  it("skips fully transparent pixels", () => {
    const img = px([[9, 9, 9, 0]]);
    expect([...recolourImg(img, { "#090909": SHADOW }).img.data]).toEqual([9, 9, 9, 0]);
  });

  it("reports unmapped non-palette colours and changes nothing", () => {
    const img = px([
      [0, 0, 0, 255],
      [1, 2, 3, 255],
    ]);
    const r = recolourImg(img, { "#000000": SHADOW });
    expect(r.unmapped).toEqual(["#010203"]);
    expect([...r.img.data]).toEqual([...img.data]);
  });

  it("is idempotent", () => {
    const img = px([
      [0, 0, 0, 255],
      [1, 2, 3, 128],
    ]);
    const t = { "#000000": SHADOW, "#010203": "#2a3140" };
    const once = recolourImg(img, t).img;
    expect([...recolourImg(once, t).img.data]).toEqual([...once.data]);
  });

  it("an empty / fully transparent image is unchanged and reports nothing", () => {
    for (const img of [create(0, 0), create(2, 2)]) {
      const r = recolourImg(img, {});
      expect(r.unmapped).toEqual([]);
      expect([...r.img.data]).toEqual([...img.data]);
    }
  });
});

describe("tableFor", () => {
  it("merges overrides over the source section; null for a source without a section", () => {
    const t = {
      "imersa-office": { "#000000": "#2a3140", "#111111": "#2a3140" },
      overrides: { k: { "#111111": SHADOW } },
    };
    expect(tableFor(t, "imersa-office", "k")).toEqual({ "#000000": "#2a3140", "#111111": SHADOW });
    expect(tableFor(t, "imersa-office", "other")).toEqual(t["imersa-office"]);
    expect(tableFor(t, "derived", "k")).toBeNull();
  });
});

describe("recolour-map.json", () => {
  const sections = RECOLOUR_SOURCES.map((s) => [s, table[s] as Record<string, string>] as const);
  it("every target is in FURNITURE_PALETTE", () => {
    const all = [
      ...sections.map(([, s]) => s),
      ...Object.values<Record<string, string>>(table.overrides),
    ];
    for (const s of all)
      for (const to of Object.values(s)) expect(FURNITURE_PALETTE.has(to), to).toBe(true);
  });

  it("every override key is an imersa-office or 2dpig-office sprite-map key", () => {
    for (const key of Object.keys(table.overrides)) {
      expect(RECOLOUR_SOURCES, key).toContain(spriteMap.sprites[key]?.source);
    }
  });

  it("no target is remapped to another colour", () => {
    for (const [key, s] of Object.entries<{ source: string }>(spriteMap.sprites)) {
      const t = tableFor(table, s.source, key);
      for (const to of Object.values(t ?? {})) expect(t![to] ?? to, `${key} ${to}`).toBe(to);
    }
  });
});

describe("generators", () => {
  it("suggestTable picks the OKLab-nearest palette colour", () => {
    const t = suggestTable(["#2a3140", "#f5f5f1"]);
    expect(t["#2a3140"]).toBe("#2a3140");
    expect(t["#f5f5f1"]).toBe("#f6f5f2");
  });

  it("beforeAfterSheet has one cell per key with a before and an after image", () => {
    const before = create(4, 2);
    fillRect(before, 0, 0, 4, 2, "#ff0000");
    const after = create(4, 2);
    fillRect(after, 0, 0, 4, 2, "#00ff00");
    const manifest = {
      frames: { "a.b.c": { x: 0, y: 0, w: 2, h: 2 }, "a.b.d": { x: 2, y: 0, w: 2, h: 2 } },
    };
    const sheet = beforeAfterSheet(before, after, manifest, ["a.b.c", "a.b.d"]);
    const colours = listColours(sheet).map((c) => c.hex);
    expect(colours).toContain("#ff0000");
    expect(colours).toContain("#00ff00");
    expect(
      listColours(sheet, [0, 0, sheet.w, sheet.h]).find((c) => c.hex === "#ff0000")?.count,
    ).toBe(2 * 4 * 2 * 2);
    expect(listColours(sheet).find((c) => c.hex === "#00ff00")?.count).toBe(2 * 4 * 2 * 2);
  });
});

describe("committed atlas", () => {
  const atlas = decodePng(readFileSync("public/sprites/office.png"));
  const manifest = JSON.parse(readFileSync("public/sprites/office.json", "utf8"));

  it("every imersa-office and 2dpig-office map frame uses only section 3 furniture colours", () => {
    const bad: string[] = [];
    for (const [key, s] of Object.entries<{ source: string }>(spriteMap.sprites)) {
      if (!RECOLOUR_SOURCES.includes(s.source)) continue;
      const f = manifest.frames[key];
      for (const c of offPalette(atlas, [f.x, f.y, f.w, f.h]))
        bad.push(`${key}: ${c.hex} x${c.count}`);
    }
    expect(bad).toEqual([]);
  });

  it("pack output equals the committed atlas for every map key whose sheet is present", () => {
    const { items } = resolveSources({ root: ROOT, registry: loadRegistry(), useMap: true });
    let compared = 0;
    for (const it of items) {
      if (it.source !== "map") continue;
      const src = spriteMap.sprites[it.key];
      const file = spriteMap.sources[src.source].files[src.sheet];
      if (!existsSync(file)) continue;
      const f = manifest.frames[it.key];
      expect([it.img.w, it.img.h], it.key).toEqual([f.w, f.h]);
      expect(
        Buffer.from(it.img.data).equals(Buffer.from(crop(atlas, f.x, f.y, f.w, f.h).data)),
        it.key,
      ).toBe(true);
      compared++;
    }
    expect(compared).toBeGreaterThanOrEqual(5);
  });
});
