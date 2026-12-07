import { describe, expect, it, vi } from "vitest";
import { createKeySteer } from "./useKeySteer";

const setup = () => {
  const onStep = vi.fn();
  const onRelease = vi.fn();
  const frame = {};
  const s = createKeySteer({ onStep, onRelease, isFrame: (t) => t === frame });
  const ev = (key: string, o: Record<string, unknown> = {}) => ({
    key,
    target: frame,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    preventDefault: vi.fn(),
    ...o,
  });
  return { s, onStep, onRelease, ev };
};

describe("createKeySteer", () => {
  it("steps on every arrow keydown on the frame and prevents default", () => {
    const { s, onStep, ev } = setup();
    const e = ev("ArrowLeft");
    s.keydown(e);
    s.keydown(ev("ArrowLeft"));
    expect(onStep).toHaveBeenCalledTimes(2);
    expect(onStep).toHaveBeenCalledWith("w");
    expect(e.preventDefault).toHaveBeenCalled();
  });
  it("ignores other targets, modifiers and other keys without preventing", () => {
    const { s, onStep, ev } = setup();
    const cases = [
      ev("ArrowUp", { target: {} }),
      ev("ArrowUp", { shiftKey: true }),
      ev("ArrowUp", { ctrlKey: true }),
      ev("ArrowUp", { altKey: true }),
      ev("ArrowUp", { metaKey: true }),
      ev("a"),
    ];
    for (const e of cases) {
      s.keydown(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    expect(onStep).not.toHaveBeenCalled();
  });
  it("releases on arrow keyup and blur", () => {
    const { s, onRelease } = setup();
    s.keyup({ key: "ArrowDown" });
    s.keyup({ key: "a" });
    expect(onRelease).toHaveBeenCalledTimes(1);
    s.blur();
    expect(onRelease).toHaveBeenCalledTimes(2);
  });
});
