import { describe, expect, it } from "vitest";
import { flowReducer, IDLE, type FlowEvent, type FlowState } from "./flow";

const run = (events: FlowEvent[], from: FlowState = IDLE) => events.reduce(flowReducer, from);
const place = (p: string | null): FlowEvent => ({ type: "place", place: p });
const start: FlowEvent = { type: "start" };
const tick: FlowEvent = { type: "tick" };
const counting = run([place("a"), start]);
const taken = run([tick, tick, tick], counting);
const open = run([{ type: "flashed" }, { type: "made" }], taken);
const kind = (s: FlowState) => s.flow.kind;

describe("flowReducer", () => {
  it("counts 3, 2, 1, flashes and opens the preview", () => {
    const steps = [counting, run([tick], counting), run([tick, tick], counting)];
    expect(steps.map((s) => (s.flow.kind === "countdown" ? s.flow.step : 0))).toEqual([3, 2, 1]);
    expect(taken.flow).toMatchObject({ kind: "preview", flash: true, status: "making" });
    expect(open.flow).toMatchObject({ kind: "preview", flash: false, status: "ready" });
  });

  it("starts only on a place", () => {
    expect(kind(run([start]))).toBe("idle");
    expect(kind(run([place("a"), place(null), start]))).toBe("idle");
  });

  it("Cancel, a hidden tab, another place and no place end the countdown", () => {
    for (const e of [{ type: "cancel" }, { type: "hidden" }, place("b"), place(null)] as const)
      expect(kind(run([tick, e], counting))).toBe("idle");
    expect(kind(run([place("a")], counting))).toBe("countdown");
    expect(kind(run([{ type: "cancel" }], taken))).toBe("idle");
  });

  it("keeps the picture when the place is lost or the tab hidden after the flash", () => {
    for (const from of [taken, open]) {
      expect(kind(run([place(null)], from))).toBe("preview");
      expect(kind(run([{ type: "hidden" }], from))).toBe("preview");
    }
    expect(kind(run([{ type: "cancel" }], open))).toBe("preview");
    expect(kind(run([{ type: "close" }], open))).toBe("idle");
  });

  it("names are off on every preview", () => {
    const named = run([{ type: "names", on: true }], open);
    expect(named.flow).toMatchObject({ names: true });
    const again = run([start, tick, tick, tick], named);
    expect(again.flow).toMatchObject({ kind: "preview", names: false });
  });

  it("Retake works only on a place", () => {
    expect(kind(run([start], open))).toBe("countdown");
    expect(kind(run([place(null), start], open))).toBe("preview");
  });

  it("a failure can be tried again", () => {
    const failed = run([{ type: "failed" }], open);
    expect(failed.flow).toMatchObject({ status: "failed" });
    expect(run([{ type: "retry" }], failed).flow).toMatchObject({ status: "making" });
  });

  it("a switch of names clears the copy message", () => {
    const copied = run([{ type: "copied", ok: false }], open);
    expect(copied.flow).toMatchObject({ copy: "failed" });
    expect(run([{ type: "names", on: true }], copied).flow).toMatchObject({ copy: "none" });
  });
});
