import { describe, expect, it } from "vitest";
import { moveForKey } from "./keys";

const press = (o: Partial<Parameters<typeof moveForKey>[0]>) =>
  moveForKey({ key: "", code: "", ...o });

describe("moveForKey", () => {
  it("1, 2, 3 by key", () => {
    expect([..."123"].map((key) => press({ key }))).toEqual(["attack", "guard", "special"]);
  });

  it("Digit and Numpad codes as fallback", () => {
    expect(press({ key: "&", code: "Digit1" })).toBe("attack");
    expect(press({ key: "ArrowDown", code: "Numpad2" })).toBe("guard");
    expect(press({ key: '"', code: "Digit3" })).toBe("special");
  });

  it("repeat, Ctrl, Alt, Meta and text inputs are ignored", () => {
    for (const extra of [
      { repeat: true },
      { ctrlKey: true },
      { altKey: true },
      { metaKey: true },
    ]) {
      expect(press({ key: "1", ...extra })).toBeNull();
    }
    for (const target of [
      { tagName: "INPUT" },
      { tagName: "TEXTAREA" },
      { isContentEditable: true },
    ]) {
      expect(press({ key: "1", target })).toBeNull();
    }
    expect(press({ key: "1", target: { tagName: "BUTTON" } })).toBe("attack");
  });

  it("other keys give null", () => {
    for (const key of ["4", "0", "a", "Enter", " "])
      expect(press({ key, code: "KeyA" })).toBeNull();
  });
});
