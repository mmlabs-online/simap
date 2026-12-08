import { describe, expect, it } from "vitest";
import { focusMapSeat } from "./focus-map-seat";

function setup(flash: boolean, reduced = false) {
  const log: unknown[][] = [];
  const el = {
    focus: (...a: unknown[]) => log.push(["focus", ...a]),
    scrollIntoView: (...a: unknown[]) => log.push(["scroll", ...a]),
    setAttribute: (...a: unknown[]) => log.push(["set", ...a]),
    removeAttribute: (...a: unknown[]) => log.push(["remove", ...a]),
  };
  let timer: (() => void) | null = null;
  const cleanup = focusMapSeat(el, {
    flash,
    reduced,
    setTimer: (fn, ms) => {
      log.push(["timer", ms]);
      timer = fn;
      return 7;
    },
    clearTimer: (t) => log.push(["clear", t]),
  });
  return { log, cleanup, fire: () => (timer as (() => void) | null)?.() };
}

describe("focusMapSeat", () => {
  it("flash: focus without scrolling, smooth scroll, data-found for 3 s", () => {
    const s = setup(true);
    expect(s.log).toEqual([
      ["focus", { preventScroll: true }],
      ["scroll", { block: "center", inline: "center", behavior: "smooth" }],
      ["set", "data-found", ""],
      ["timer", 3000],
    ]);
    s.fire();
    expect(s.log.at(-1)).toEqual(["remove", "data-found"]);
  });

  it("flash with reduced motion scrolls instantly", () => {
    const s = setup(true, true);
    expect(s.log[1]).toEqual(["scroll", { block: "center", inline: "center", behavior: "auto" }]);
  });

  it("flash cleanup clears the timer and the mark", () => {
    const s = setup(true);
    s.cleanup?.();
    expect(s.log.slice(-2)).toEqual([
      ["clear", 7],
      ["remove", "data-found"],
    ]);
  });

  it("no flash: plain focus, no behavior, no data-found", () => {
    const s = setup(false);
    expect(s.log).toEqual([["focus"], ["scroll", { block: "center", inline: "center" }]]);
    expect(s.cleanup).toBeUndefined();
  });
});
