import { describe, expect, it } from "vitest";
import { focusMapMember, focusMapSeat } from "./focus-map-seat";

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

describe("focusMapMember", () => {
  const run = (o: { tag: boolean; reduced?: boolean }) => {
    const log: unknown[][] = [];
    const frame = { scrollTo: (...a: unknown[]) => log.push(["scrollTo", ...a]) };
    const tag = o.tag
      ? {
          setAttribute: (...a: unknown[]) => log.push(["set", ...a]),
          removeAttribute: (...a: unknown[]) => log.push(["remove", ...a]),
        }
      : null;
    let timer: (() => void) | null = null;
    const cleanup = focusMapMember(
      frame,
      tag,
      { left: 40, top: 8 },
      {
        reduced: o.reduced ?? false,
        setTimer: (fn, ms) => {
          log.push(["timer", ms]);
          timer = fn;
          return 7;
        },
        clearTimer: (t) => log.push(["clear", t]),
      },
    );
    return { log, cleanup, fire: () => (timer as (() => void) | null)?.() };
  };

  it("FM1 scrolls smoothly (auto when reduced), marks the tag for 3 s and cleans up; no tag: scroll only", () => {
    const s = run({ tag: true });
    expect(s.log).toEqual([
      ["scrollTo", { left: 40, top: 8, behavior: "smooth" }],
      ["set", "data-found", ""],
      ["timer", 3000],
    ]);
    s.fire();
    expect(s.log.at(-1)).toEqual(["remove", "data-found"]);
    s.cleanup?.();
    expect(s.log.at(-2)).toEqual(["clear", 7]);
    expect(run({ tag: true, reduced: true }).log[0]).toEqual([
      "scrollTo",
      { left: 40, top: 8, behavior: "auto" },
    ]);
    const bare = run({ tag: false });
    expect(bare.log).toEqual([["scrollTo", { left: 40, top: 8, behavior: "smooth" }]]);
    expect(bare.cleanup).toBeUndefined();
  });
});
