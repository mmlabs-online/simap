import { describe, expect, it } from "vitest";
import { closesOnFocusOut, pickerKeyAction } from "./emoji-keys";

describe("pickerKeyAction", () => {
  it("Esc closes from anywhere", () => {
    expect(pickerKeyAction("Escape", false, true)).toBe("close");
    expect(pickerKeyAction("Escape", true, false)).toBe("close");
  });
  it("Enter in the search field never falls through to the form", () => {
    expect(pickerKeyAction("Enter", true, true)).toBe("pickFirst");
    expect(pickerKeyAction("Enter", true, false)).toBe("swallow");
  });
  it("Enter on a button and other keys are left alone", () => {
    expect(pickerKeyAction("Enter", false, true)).toBe("none");
    expect(pickerKeyAction("a", true, true)).toBe("none");
    expect(pickerKeyAction("Tab", false, true)).toBe("none");
  });
});

describe("closesOnFocusOut", () => {
  it("closes only when focus lands on an element outside the box", () => {
    expect(closesOnFocusOut(true, false)).toBe(true);
    expect(closesOnFocusOut(true, true)).toBe(false);
    expect(closesOnFocusOut(false, false)).toBe(false);
  });
});
