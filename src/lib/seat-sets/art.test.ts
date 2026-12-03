import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIBRARY_ITEMS } from "@/lib/map-items/library";
import { MAP_ITEM_DIRS } from "@/lib/map-items/types";
import { seatSetItemOk } from "@/lib/validate/seat-sets";
import {
  SET_ART_ITEM,
  emptySetArt,
  seatSetArtRole,
  seatSetImageFits,
  setArtDirAllowed,
  setArtFromRows,
  setArtRoleUsed,
} from "./art";
import { SEAT_SET_ART_ROLES } from "./types";

const px = (width: number, height: number) => ({ width, height });

describe("seat set art rules", () => {
  it("seatSetArtRole accepts desk and chair only", () => {
    expect(seatSetArtRole("desk")).toBe("desk");
    expect(seatSetArtRole("chair")).toBe("chair");
    for (const bad of ["Desk", "", "seat", "chair "]) expect(seatSetArtRole(bad)).toBeNull();
  });

  it("seatSetImageFits desk: n/s 64x32 to 64x64, e/w 32x64 to 32x96; refuses 63x32, 64x31, 64x65, 32x64 at n", () => {
    for (const d of ["n", "s"] as const) {
      expect(seatSetImageFits("desk", d, px(64, 32))).toBe(true);
      expect(seatSetImageFits("desk", d, px(64, 64))).toBe(true);
    }
    for (const d of ["e", "w"] as const) {
      expect(seatSetImageFits("desk", d, px(32, 64))).toBe(true);
      expect(seatSetImageFits("desk", d, px(32, 96))).toBe(true);
    }
    for (const [w, h] of [
      [63, 32],
      [64, 31],
      [64, 65],
      [32, 64],
    ] as const) {
      expect(seatSetImageFits("desk", "n", px(w, h))).toBe(false);
    }
  });

  it("seatSetImageFits chair: 32x32 to 32x64 every dir; refuses 33x32, 32x31, 32x65", () => {
    for (const d of MAP_ITEM_DIRS) {
      expect(seatSetImageFits("chair", d, px(32, 32))).toBe(true);
      expect(seatSetImageFits("chair", d, px(32, 64))).toBe(true);
      expect(seatSetImageFits("chair", d, px(33, 32))).toBe(false);
      expect(seatSetImageFits("chair", d, px(32, 31))).toBe(false);
      expect(seatSetImageFits("chair", d, px(32, 65))).toBe(false);
    }
  });

  it("SET_ART_ITEM agrees with the library: every key accepted for a role has that size and kind, and both kinds are fixedSize", () => {
    for (const role of SEAT_SET_ART_ROLES) {
      const keys = LIBRARY_ITEMS.filter((i) => seatSetItemOk(role, i.builtinKey));
      expect(keys.length).toBeGreaterThan(0);
      for (const k of keys) {
        expect([k.kind, k.w, k.h, k.fixedSize]).toEqual([
          SET_ART_ITEM[role].kind,
          SET_ART_ITEM[role].w,
          SET_ART_ITEM[role].h,
          true,
        ]);
      }
    }
  });

  it("setArtRoleUsed per mode", () => {
    expect([setArtRoleUsed("desk_chair", "desk"), setArtRoleUsed("desk_chair", "chair")]).toEqual([
      true,
      true,
    ]);
    expect([setArtRoleUsed("desk", "desk"), setArtRoleUsed("desk", "chair")]).toEqual([
      true,
      false,
    ]);
    expect([setArtRoleUsed("chair", "desk"), setArtRoleUsed("chair", "chair")]).toEqual([
      false,
      true,
    ]);
  });

  it("setArtDirAllowed: desk.single and chair.office allow n/e/s/w; an unknown key allows nothing; an NS-only item refuses e", () => {
    for (const d of MAP_ITEM_DIRS) {
      expect(setArtDirAllowed("desk.single", d)).toBe(true);
      expect(setArtDirAllowed("chair.office", d)).toBe(true);
      expect(setArtDirAllowed("nope", d)).toBe(false);
      expect(setArtDirAllowed(null, d)).toBe(false);
    }
    expect(setArtDirAllowed("clock.wall", "n")).toBe(true);
    expect(setArtDirAllowed("clock.wall", "e")).toBe(false);
  });

  it("emptySetArt has 8 entries {hasImage:false, imageVersion:0}; setArtFromRows maps rows, keeps the version of a removed image, ignores unknown role/dir", () => {
    const e = emptySetArt();
    const all = [...Object.values(e.desk), ...Object.values(e.chair)];
    expect(all).toHaveLength(8);
    for (const i of all) expect(i).toEqual({ hasImage: false, imageVersion: 0 });
    const art = setArtFromRows([
      { role: "desk", dir: "n", file: "f1", version: 2 },
      { role: "chair", dir: "s", file: null, version: 3 },
      { role: "seat", dir: "n", file: "f", version: 9 },
      { role: "desk", dir: "x", file: "f", version: 9 },
    ]);
    expect(art.desk.n).toEqual({ hasImage: true, imageVersion: 2 });
    expect(art.chair.s).toEqual({ hasImage: false, imageVersion: 3 });
    expect(Object.values(art.desk).filter((i) => i.hasImage || i.imageVersion)).toHaveLength(1);
    expect(Object.values(art.chair).filter((i) => i.hasImage || i.imageVersion)).toHaveLength(1);
  });

  it("seat_set_art migration sync: role and dir lists equal SEAT_SET_ART_ROLES and MAP_ITEM_DIRS; file-id regex equals the map_items one", () => {
    const sql = readFileSync("db/migrations/20261203200000_seat_set_art.sql", "utf8");
    const list = (name: string) =>
      [...(sql.match(new RegExp(`${name} in \\(([^)]*)\\)`))?.[1] ?? "").matchAll(/'(\w+)'/g)].map(
        (m) => m[1],
      );
    expect(list("role")).toEqual([...SEAT_SET_ART_ROLES]);
    expect(list("dir")).toEqual([...MAP_ITEM_DIRS]);
    const re = "^[A-Za-z0-9_-]{10,200}$";
    expect(sql).toContain(`'${re}'`);
    expect(readFileSync("db/migrations/20261125200000_map_items.sql", "utf8")).toContain(`'${re}'`);
  });
});
