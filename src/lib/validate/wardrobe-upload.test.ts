import { describe, expect, it } from "vitest";
import {
  isWardrobeTemplateSize,
  validateWardrobeCreateQuery,
  validateWardrobeReplaceQuery,
} from "./wardrobe-upload";

const q = (s: string) => validateWardrobeCreateQuery(new URLSearchParams(s));
const code = (s: string) => {
  const r = q(s);
  return r.ok ? "ok" : `${r.status} ${r.code}`;
};

describe("validateWardrobeCreateQuery", () => {
  it("accepts a top, outfit, headwear (with hairMode) and face", () => {
    expect(q("slot=top&name=Polo&recolourable=true&licence=confirmed")).toEqual({
      ok: true,
      value: { slot: "top", name: "Polo", recolourable: true, hairMode: null },
    });
    expect(code("slot=outfit&name=Suit&licence=confirmed")).toBe("ok");
    expect(q("slot=headwear&name=Cap&hairMode=trim&licence=confirmed")).toMatchObject({
      ok: true,
      value: { slot: "headwear", hairMode: "trim", recolourable: false },
    });
    expect(code("slot=face&name=Glasses&recolourable=false&licence=confirmed")).toBe("ok");
  });

  it("slot=pet with name and licence is ok", () => {
    expect(q("slot=pet&name=x&licence=confirmed")).toMatchObject({
      ok: true,
      value: { slot: "pet", recolourable: false, hairMode: null },
    });
    expect(code("slot=pet&name=x")).toBe("422 licence_not_confirmed");
  });

  it("pet with recolourable=true or any hairMode is 422 invalid_option", () => {
    expect(code("slot=pet&name=x&recolourable=true&licence=confirmed")).toBe("422 invalid_option");
    expect(code("slot=pet&name=x&hairMode=full&licence=confirmed")).toBe("422 invalid_option");
  });

  it("normalises a Vietnamese name to NFC and refuses blank or over-long names", () => {
    const nfd = "Áo  dài";
    const r = q(`slot=top&name=${encodeURIComponent(nfd)}&licence=confirmed`);
    expect(r).toMatchObject({ ok: true, value: { name: "Áo dài" } });
    expect(code(`slot=top&name=${"a".repeat(41)}&licence=confirmed`)).toBe("422 invalid_option");
    expect(code(`slot=top&name=${"ệ".repeat(40)}&licence=confirmed`)).toBe("ok");
    expect(code("slot=top&name=%20%20&licence=confirmed")).toBe("422 invalid_option");
  });

  it("mirrors the item constraints", () => {
    expect(code("slot=top&name=x&hairMode=full&licence=confirmed")).toBe("422 invalid_option");
    expect(code("slot=headwear&name=x&licence=confirmed")).toBe("422 invalid_option");
    expect(code("slot=headwear&name=x&hairMode=bald&licence=confirmed")).toBe("422 invalid_option");
    expect(code("slot=headwear&name=x&hairMode=full&recolourable=true&licence=confirmed")).toBe(
      "422 invalid_option",
    );
    expect(code("slot=face&name=x&recolourable=true&licence=confirmed")).toBe("422 invalid_option");
    expect(code("slot=cape&name=x&licence=confirmed")).toBe("422 invalid_option");
    expect(code("slot=top&name=x&recolourable=yes&licence=confirmed")).toBe("400 invalid_request");
  });

  it("is strict: unknown, repeated or missing parameters are 400", () => {
    expect(code("slot=top&name=x&org=o2&licence=confirmed")).toBe("400 invalid_request");
    expect(code("slot=top&slot=face&name=x&licence=confirmed")).toBe("400 invalid_request");
    expect(code("name=x&licence=confirmed")).toBe("400 invalid_request");
    expect(code("slot=top&licence=confirmed")).toBe("400 invalid_request");
  });

  it("refuses a missing or wrong licence, only once the rest is valid", () => {
    expect(code("slot=top&name=x")).toBe("422 licence_not_confirmed");
    expect(code("slot=top&name=x&licence=yes")).toBe("422 licence_not_confirmed");
    expect(code("slot=top&name=x&licence=")).toBe("422 licence_not_confirmed");
    expect(code("slot=cape&name=x")).toBe("422 invalid_option");
  });
});

describe("isWardrobeTemplateSize", () => {
  it("is true for the template sizes only", () => {
    expect(isWardrobeTemplateSize(160, 336)).toBe(true);
    expect(isWardrobeTemplateSize(160, 48)).toBe(true);
    expect(isWardrobeTemplateSize(128, 128)).toBe(true);
    expect(isWardrobeTemplateSize(160, 100)).toBe(false);
    expect(isWardrobeTemplateSize(336, 160)).toBe(false);
  });
});

describe("validateWardrobeReplaceQuery", () => {
  const r = (s: string) => {
    const v = validateWardrobeReplaceQuery(new URLSearchParams(s));
    return v.ok ? "ok" : `${v.status} ${v.code}`;
  };

  it("accepts only licence=confirmed", () => {
    expect(r("licence=confirmed")).toBe("ok");
  });

  it("extra key or repeated licence is 400; missing or other licence is 422 licence_not_confirmed", () => {
    expect(r("licence=confirmed&slot=top")).toBe("400 invalid_request");
    expect(r("licence=confirmed&licence=confirmed")).toBe("400 invalid_request");
    expect(r("name=x")).toBe("400 invalid_request");
    expect(r("")).toBe("422 licence_not_confirmed");
    expect(r("licence=yes")).toBe("422 licence_not_confirmed");
  });
});
