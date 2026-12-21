import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SNOW_LOOKS } from "@/lib/snow";
import { PALETTE, ROOT, SPRITES, geometry, svg } from "./tet-blossoms.mjs";

const dir = join(ROOT, "public/seasons/tet");
const kinds = SPRITES as ("mai" | "dao" | "petal")[];
const file = (k: string) => readFileSync(join(dir, `${k}.svg`), "utf8");

describe("Tết blossom art", () => {
  it("committed mai/dao/petal.svg equal the generator output byte for byte", () => {
    for (const k of kinds) expect(file(k)).toBe(svg(k));
  });

  it("each SVG: viewBox 0 0 64 64, width/height 64; no text, image, script, foreignObject, external href or url(", () => {
    for (const k of kinds) {
      const s = file(k);
      expect(s).toContain('viewBox="0 0 64 64" width="64" height="64"');
      expect(s).not.toMatch(/<(text|image|script|foreignObject)\b/i);
      expect(s).not.toContain("url(");
      for (const m of s.matchAll(/href="([^"]*)"/g)) expect(m[1]!.startsWith("#")).toBe(true);
    }
  });

  it("every #rrggbb in each file is in that sprite's PALETTE; mai uses the gold fill, dao and petal the pink fill", () => {
    for (const k of kinds) {
      const allowed = Object.values(PALETTE[k]);
      for (const m of file(k).matchAll(/#[0-9a-f]{6}\b/gi)) expect(allowed).toContain(m[0]);
    }
    expect(file("mai")).toContain(`fill="${PALETTE.mai.fill}"`);
    expect(PALETTE.mai.fill).toBe("#f7c61c");
    expect(PALETTE.dao.fill).toBe("#f6a5bd");
    expect(PALETTE.petal.fill).toBe("#f6a5bd");
    expect(file("dao")).not.toContain("#f7c61c");
    expect(file("petal")).not.toContain("#f7c61c");
  });

  it("every geometry point (incl. control points) is within 30 units of (32,32)", () => {
    for (const k of kinds)
      for (const [x, y] of geometry(k) as [number, number][])
        expect(Math.hypot(x - 32, y - 32)).toBeLessThanOrEqual(30);
  });

  it("mai and dao have five petals turned by 72 degrees", () => {
    for (const k of ["mai", "dao"] as const) {
      const s = file(k);
      expect(s.match(/<use /g)).toHaveLength(5);
      for (const a of [0, 72, 144, 216, 288]) expect(s).toContain(`rotate(${a} 32 32)`);
    }
    expect(file("petal")).not.toContain("<use");
  });

  it("SNOW_LOOKS.tet sprite URLs exist under public/", () => {
    const urls = SNOW_LOOKS.tet!.dark.blossom!.sprites;
    expect(urls).toHaveLength(3);
    for (const u of urls) expect(existsSync(join(ROOT, "public", u))).toBe(true);
  });
});
