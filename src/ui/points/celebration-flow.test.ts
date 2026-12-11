import { describe, expect, it } from "vitest";
import {
  flowStep,
  initialFlow,
  type Celebrate,
  type FlowEvent,
  type FlowState,
} from "./celebration-flow";

const cel = (newestId: string): Celebrate => ({
  kind: "celebrate",
  newestId,
  total: 5,
  lines: [],
  more: 0,
  markerId: null,
  cutoff: null,
});
const run = (events: FlowEvent[], from: FlowState = initialFlow) => {
  let state = from;
  const checks: boolean[] = [];
  for (const e of events) {
    const r = flowStep(state, e);
    state = r.state;
    checks.push(r.check);
  }
  return { state, checks };
};

describe("flowStep triggers", () => {
  it("mount checks once", () => {
    const r = run([{ type: "mount" }]);
    expect(r.checks).toEqual([true]);
    expect(r.state.inFlight).toBe(true);
  });
  it("balance rise checks, no rise does not", () => {
    const r = run([
      { type: "balance", value: 10 },
      { type: "balance", value: 10 },
      { type: "balance", value: 8 },
      { type: "balance", value: null },
      { type: "balance", value: 12 },
    ]);
    expect(r.checks).toEqual([false, false, false, false, true]);
    expect(r.state.lastBalance).toBe(12);
  });
  it("own check-in checks", () => {
    expect(run([{ type: "ownCheckIn" }]).checks).toEqual([true]);
  });
  it("one in flight, re-run once", () => {
    const r = run([
      { type: "mount" },
      { type: "ownCheckIn" },
      { type: "ownCheckIn" },
      { type: "checked", celebrate: null },
      { type: "checked", celebrate: null },
    ]);
    expect(r.checks).toEqual([true, false, false, true, false]);
    expect(r.state.inFlight).toBe(false);
    expect(r.state.again).toBe(false);
  });
  it("failed check changes nothing", () => {
    const r = run([{ type: "mount" }, { type: "failed" }]);
    expect(r.state).toEqual(initialFlow);
  });
});

describe("flowStep results", () => {
  it("celebrate becomes pending; newer replaces it; none keeps it", () => {
    const r = run([
      { type: "mount" },
      { type: "checked", celebrate: cel("a") },
      { type: "ownCheckIn" },
      { type: "checked", celebrate: cel("b") },
    ]);
    expect(r.state.pending?.newestId).toBe("b");
    expect(
      run([{ type: "ownCheckIn" }, { type: "checked", celebrate: null }], r.state).state.pending
        ?.newestId,
    ).toBe("b");
  });
  it("never stacked: a result found while open stays pending until closed", () => {
    let r = run([{ type: "mount" }, { type: "checked", celebrate: cel("a") }, { type: "opened" }]);
    expect(r.state.open?.newestId).toBe("a");
    expect(r.state.pending).toBeNull();
    r = run([{ type: "ownCheckIn" }, { type: "checked", celebrate: cel("b") }], r.state);
    expect(r.state.open?.newestId).toBe("a");
    expect(r.state.pending?.newestId).toBe("b");
    r = run([{ type: "closed" }], r.state);
    expect(r.state.open).toBeNull();
    expect(r.state.pending?.newestId).toBe("b");
  });
  it("points off drops pending", () => {
    const r = run([
      { type: "mount" },
      { type: "checked", celebrate: cel("a") },
      { type: "dropped" },
    ]);
    expect(r.state.pending).toBeNull();
  });
});
