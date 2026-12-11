import { describe, expect, it } from "vitest";
import { celebrationGate, isEditableTarget } from "./celebration-gate";

const clear = {
  pointsOn: true,
  visible: true,
  modalOpen: false,
  whatsNewOpen: false,
  editableFocused: false,
  celebrationOpen: false,
};

describe("celebrationGate", () => {
  it("opens when clear", () => {
    expect(celebrationGate(clear)).toBe("open");
  });
  it.each(["visible", "modalOpen", "whatsNewOpen", "editableFocused", "celebrationOpen"] as const)(
    "waits on %s",
    (k) => {
      expect(celebrationGate({ ...clear, [k]: k === "visible" ? false : true })).toBe("wait");
    },
  );
  it("points off drops, even with blockers", () => {
    expect(celebrationGate({ ...clear, pointsOn: false })).toBe("drop");
    expect(celebrationGate({ ...clear, pointsOn: false, modalOpen: true })).toBe("drop");
  });
});

describe("isEditableTarget", () => {
  it("true for text fields", () => {
    expect(isEditableTarget({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isEditableTarget({ tagName: "INPUT", type: "email" })).toBe(true);
    expect(isEditableTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isEditableTarget({ tagName: "SELECT" })).toBe(true);
    expect(isEditableTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
  it("false for buttons, checkboxes, radios and null", () => {
    expect(isEditableTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isEditableTarget({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isEditableTarget({ tagName: "INPUT", type: "radio" })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
