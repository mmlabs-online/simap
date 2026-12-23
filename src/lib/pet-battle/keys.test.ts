import { describe, expect, it } from "vitest";
import { moveForKey, moveForKeyDown } from "./keys";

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

/** As a browser's `KeyboardEvent`: every field is a getter on the prototype, which a spread does not copy. */
class KeyDown {
  constructor(private init: Partial<Parameters<typeof moveForKey>[0]>) {}
  get key() {
    return this.init.key ?? "1";
  }
  get code() {
    return this.init.code ?? "Digit1";
  }
  get repeat() {
    return this.init.repeat ?? false;
  }
  get ctrlKey() {
    return this.init.ctrlKey ?? false;
  }
  get altKey() {
    return this.init.altKey ?? false;
  }
  get metaKey() {
    return this.init.metaKey ?? false;
  }
  get isComposing() {
    return this.init.isComposing ?? false;
  }
  get target() {
    return { tagName: "BUTTON" };
  }
}

describe("moveForKeyDown", () => {
  const down = (init: Partial<Parameters<typeof moveForKey>[0]>) => {
    return moveForKeyDown({ nativeEvent: new KeyDown(init) });
  };

  it("chooses on a plain key", () => {
    expect(down({})).toBe("attack");
  });

  it.each(["repeat", "ctrlKey", "altKey", "metaKey", "isComposing"] as const)(
    "ignores a key with %s set on the real event",
    (flag) => {
      expect(down({ [flag]: true })).toBeNull();
    },
  );
});
