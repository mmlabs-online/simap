import { describe, expect, it } from "vitest";
import { keptFlags } from "./from-plan";

const FINAL = { code: "C-77", name: "Phòng họp", w: 12, h: 9 };

describe("keptFlags", () => {
  it("identical -> all true", () => {
    expect(keptFlags({ ...FINAL }, FINAL)).toEqual({ code: true, name: true, size: true });
  });
  it("each difference clears only its flag", () => {
    expect(keptFlags({ ...FINAL, code: "X" }, FINAL)).toEqual({
      code: false,
      name: true,
      size: true,
    });
    expect(keptFlags({ ...FINAL, name: "X" }, FINAL)).toEqual({
      code: true,
      name: false,
      size: true,
    });
    expect(keptFlags({ ...FINAL, w: 5 }, FINAL).size).toBe(false);
    expect(keptFlags({ ...FINAL, h: 5 }, FINAL).size).toBe(false);
  });
  it("an empty suggested code or name is never kept", () => {
    expect(
      keptFlags({ ...FINAL, code: "", name: "" }, { ...FINAL, code: "", name: "" }),
    ).toMatchObject({
      code: false,
      name: false,
    });
  });
  it("missing, null, array or wrong types -> all false", () => {
    for (const s of [undefined, null, [], "x", 3, {}]) {
      expect(keptFlags(s, FINAL)).toEqual({ code: false, name: false, size: false });
    }
  });
});
