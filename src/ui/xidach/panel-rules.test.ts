import { describe, expect, it, vi } from "vitest";
import { focusMove, isBusy, isPanel, panelKey } from "./panel-rules";

describe("shell", () => {
  it("is a panel on a wide screen for waiting, play and result", () => {
    for (const intent of ["round", "open", "bet"] as const) {
      for (const sheet of ["waiting", "play", "result"] as const) {
        expect(isPanel(true, intent, sheet)).toBe(true);
      }
    }
  });

  it("follows a round through loading and ended, never a form", () => {
    for (const sheet of ["loading", "ended"] as const) {
      expect(isPanel(true, "round", sheet)).toBe(true);
      expect(isPanel(true, "bet", sheet)).toBe(false);
    }
    expect(isPanel(true, "open", "loading")).toBe(false);
    expect(isPanel(true, "open", "open")).toBe(false);
    expect(isPanel(true, "bet", "bet")).toBe(false);
  });

  it("is a dialog, or nothing, on a narrow screen, one of unknown width or without a slot", () => {
    expect(isPanel(false, "round", "play")).toBe(false);
    expect(isPanel(true, undefined, "closed")).toBe(false);
  });
});

describe("focus", () => {
  const move = (o: Partial<Parameters<typeof focusMove>[0]>) =>
    focusMove({
      was: "panel",
      now: "panel",
      byHand: false,
      inside: false,
      lost: false,
      narrowed: false,
      tookOutside: false,
      ...o,
    });

  it("stays put when the panel opens or changes by itself", () => {
    expect(move({ was: "closed" })).toBeNull();
    expect(move({})).toBeNull();
    // Nothing focused, and it was never in the panel.
    expect(move({ lost: true })).toBeNull();
  });

  it("goes to the panel when the member opens it, or its focused control leaves", () => {
    expect(move({ was: "closed", byHand: true })).toBe("section");
    expect(move({ inside: true, lost: true })).toBe("section");
    expect(move({ inside: true })).toBeNull();
  });

  it("goes back to the opener at a close from inside only", () => {
    expect(move({ now: "closed", inside: true, lost: true })).toBe("opener");
    expect(move({ now: "closed" })).toBeNull();
    expect(move({ now: "closed", inside: true })).toBeNull();
  });

  it("takes the dialog's text at a narrowing, and no other change to a dialog", () => {
    expect(move({ now: "dialog", narrowed: true })).toBe("body");
    expect(move({ now: "dialog", narrowed: true, inside: true })).toBe("body");
    // A form opened from the panel keeps the dialog's own rules.
    expect(move({ now: "dialog" })).toBeNull();
  });

  it("returns to the panel from a dialog, unless the dialog had taken it from outside", () => {
    expect(move({ was: "dialog" })).toBe("section");
    expect(move({ was: "dialog", tookOutside: true })).toBeNull();
  });
});

describe("busy", () => {
  it("a focused field blocks the dialog and not the panel", () => {
    expect(isBusy({ modal: false, field: true, panel: false })).toBe(true);
    expect(isBusy({ modal: false, field: true, panel: true })).toBe(false);
  });

  it("an open modal blocks both", () => {
    for (const panel of [true, false]) {
      expect(isBusy({ modal: true, field: false, panel })).toBe(true);
      expect(isBusy({ modal: false, field: false, panel })).toBe(false);
    }
  });
});

describe("Escape", () => {
  const press = (key: string, repeat = false) => {
    const e = { key, repeat, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    const close = vi.fn();
    panelKey(e, close);
    return { e, close };
  };

  it("closes once and nothing else hears it", () => {
    const { e, close } = press("Escape");
    expect(close).toHaveBeenCalledTimes(1);
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it("a held key closes no more, other keys pass", () => {
    expect(press("Escape", true).close).not.toHaveBeenCalled();
    const { e, close } = press("Enter");
    expect(close).not.toHaveBeenCalled();
    expect(e.stopPropagation).not.toHaveBeenCalled();
  });
});
