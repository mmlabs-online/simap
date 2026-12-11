import { describe, expect, it } from "vitest";
import {
  normaliseHex,
  validateColourCreate,
  validateColourOrder,
  validateColourPatch,
  validateHairStyleOrder,
  validateHairStylePatch,
} from "./character-options";

const uuid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
const status = (r: { ok: boolean }) => (r.ok ? "ok" : (r as unknown as { status: number }).status);
const code = (r: { ok: boolean }) => (r.ok ? "ok" : (r as unknown as { code: string }).code);

describe("character option validators", () => {
  it("normaliseHex lowercases and trims; refuses other shapes", () => {
    expect(normaliseHex("#FFFFFF")).toBe("#ffffff");
    expect(normaliseHex(" #A1b2C3 ")).toBe("#a1b2c3");
    for (const b of ["#fff", "ffffff", "#gggggg", "#ffffffff", 123])
      expect(normaliseHex(b)).toBeNull();
  });

  it("create: normalises; 400 for shape, 422 for field rules", () => {
    const ok = validateColourCreate({
      kind: "skin",
      name: "  Da   nâu ".normalize("NFD"),
      hex: "#ABCDEF",
    });
    expect(ok).toEqual({
      ok: true,
      value: { kind: "skin", name: "Da nâu".normalize("NFC"), hex: "#abcdef" },
    });
    const base = { kind: "skin", name: "x", hex: "#ffffff" };
    for (const b of [
      null,
      [],
      { kind: "skin", name: "x" },
      { ...base, hidden: false },
      { ...base, orgId: "o" },
      { ...base, builtinKey: "a" },
      { ...base, name: 1 },
    ]) {
      expect([status(validateColourCreate(b)), code(validateColourCreate(b))]).toEqual([
        400,
        "invalid_request",
      ]);
    }
    for (const b of [
      { ...base, kind: "shoes" },
      { ...base, name: "  " },
      { ...base, name: "a".repeat(41) },
      { ...base, name: "a\u0007b" },
      { ...base, hex: "#fff" },
    ]) {
      expect([status(validateColourCreate(b)), code(validateColourCreate(b))]).toEqual([
        422,
        "invalid_option",
      ]);
    }
    expect(validateColourCreate({ ...base, name: "a".repeat(40) }).ok).toBe(true);
  });

  it("patches (colour and hair style): 400 shape, 422 name, ok forms", () => {
    for (const f of [validateColourPatch, validateHairStylePatch]) {
      for (const b of [
        {},
        [],
        { hex: "#ffffff" },
        { kind: "skin" },
        { sort: 1 },
        { name: 1 },
        { hidden: "true" },
      ]) {
        expect(status(f(b))).toBe(400);
      }
      expect([status(f({ name: "  " })), code(f({ name: "  " }))]).toEqual([422, "invalid_option"]);
      expect(f({ hidden: false }).ok).toBe(true);
      expect(f({ name: " A ", hidden: true })).toEqual({
        ok: true,
        value: { name: "A", hidden: true },
      });
    }
  });

  it("colour/hair-style patch with price -> 400 (never priced)", () => {
    expect(status(validateColourPatch({ name: "A", price: 5 }))).toBe(400);
    expect(status(validateHairStylePatch({ price: null }))).toBe(400);
  });

  it("colour order: 400 shape, 422 ids and kind", () => {
    expect(status(validateColourOrder({ kind: "skin", ids: "x" }))).toBe(400);
    expect(status(validateColourOrder({ ids: [] }))).toBe(400);
    expect(code(validateColourOrder({ kind: "shoes", ids: [uuid(1)] }))).toBe("invalid_option");
    for (const ids of [
      ["nope"],
      [uuid(1), uuid(1)],
      [],
      Array.from({ length: 101 }, (_, i) => uuid(i + 1)),
    ]) {
      expect(code(validateColourOrder({ kind: "skin", ids }))).toBe("invalid_order");
    }
    const ids = Array.from({ length: 100 }, (_, i) => uuid(i + 1));
    expect(validateColourOrder({ kind: "hair", ids }).ok).toBe(true);
  });

  it("hair-style order: same id rules; unknown key is 400", () => {
    expect(code(validateHairStyleOrder({ ids: [uuid(1), uuid(1)] }))).toBe("invalid_order");
    expect(status(validateHairStyleOrder({ ids: [uuid(1)], kind: "skin" }))).toBe(400);
    expect(validateHairStyleOrder({ ids: [uuid(1)] }).ok).toBe(true);
  });
});
