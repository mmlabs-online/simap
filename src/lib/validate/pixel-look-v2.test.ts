import { describe, expect, it } from "vitest";
import { validatePixelLookV2 } from "./pixel-look-v2";

const U = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const base = { skin: U(1), hair: U(2), style: U(3), shirt: U(4), pants: U(5) };

describe("validatePixelLookV2", () => {
  it("accepts the 5 required ids; optional ids absent or null; output in canonical key order without nulls", () => {
    expect(validatePixelLookV2(base)).toEqual({ ok: true, value: base });
    const r = validatePixelLookV2({
      face: U(8),
      top: null,
      pants: U(5),
      shirt: U(4),
      style: U(3),
      hair: U(2),
      skin: U(1),
      headwear: U(7),
    });
    expect(r.ok && Object.keys(r.value)).toEqual([
      "skin",
      "hair",
      "style",
      "shirt",
      "pants",
      "headwear",
      "face",
    ]);
  });

  it("non-object / array / null -> field body", () => {
    for (const b of [null, [], "x", 3, undefined]) {
      expect(validatePixelLookV2(b)).toEqual({ ok: false, field: "body" });
    }
  });

  it('an extra key (incl. "outfit", "hairMode", "__proto__") -> field = that key', () => {
    for (const k of ["outfit", "hairMode", "extra"]) {
      expect(validatePixelLookV2({ ...base, [k]: U(9) })).toEqual({ ok: false, field: k });
    }
    const body = JSON.parse(`{"skin":"${U(1)}","__proto__":{"a":1}}`);
    expect(validatePixelLookV2(body)).toEqual({ ok: false, field: "__proto__" });
  });

  it("missing required key, uppercase or non-canonical uuid, number, empty string -> field = that key", () => {
    const { skin: _s, ...noSkin } = base;
    expect(validatePixelLookV2(noSkin)).toEqual({ ok: false, field: "skin" });
    expect(validatePixelLookV2({ ...base, hair: U(10).toUpperCase() })).toEqual({
      ok: false,
      field: "hair",
    });
    expect(validatePixelLookV2({ ...base, style: 3 })).toEqual({ ok: false, field: "style" });
    expect(validatePixelLookV2({ ...base, shirt: "" })).toEqual({ ok: false, field: "shirt" });
    expect(validatePixelLookV2({ ...base, top: "nope" })).toEqual({ ok: false, field: "top" });
    expect(validatePixelLookV2({ ...base, pants: null })).toEqual({ ok: false, field: "pants" });
  });
});

describe("validatePixelLookV2 pet", () => {
  it("pet: uuid kept last; null or absent = no pet; non-uuid gives field pet; not required", () => {
    const r = validatePixelLookV2({ ...base, pet: U(9), face: U(8) });
    expect(r.ok && Object.keys(r.value).at(-1)).toBe("pet");
    expect(r.ok && r.value.pet).toBe(U(9));
    expect(validatePixelLookV2({ ...base, pet: null })).toEqual({ ok: true, value: base });
    expect(validatePixelLookV2(base)).toEqual({ ok: true, value: base });
    expect(validatePixelLookV2({ ...base, pet: "x" })).toEqual({ ok: false, field: "pet" });
  });
});
