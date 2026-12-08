import { describe, expect, it } from "vitest";
import { EMPTY_QUEUE, due, queueWrite, writeDone, type PositionWrite } from "./position-queue";

const m = (x: number): PositionWrite => ({ kind: "move", x, y: 1, sit: false });

describe("position-queue", () => {
  it("first write sends; a write while in flight is queued; a newer one replaces it; done ok sends the queued one", () => {
    let s = queueWrite(EMPTY_QUEUE, m(1));
    const a = due(s, 0);
    expect(a.send).toEqual(m(1));
    s = queueWrite(a.state, m(2));
    expect(due(s, 0).send).toBeNull();
    s = queueWrite(s, m(3));
    s = writeDone(s, { ok: true }, 10).state;
    expect(due(s, 10).send).toEqual(m(3));
  });

  it("429: nothing is sent before retryAt; at retryAt the refused write, or a newer queued one, is sent", () => {
    let s = due(queueWrite(EMPTY_QUEUE, m(1)), 0).state;
    const d = writeDone(s, { ok: false, code: "too_many_moves", retryAfterS: 2 }, 100);
    expect(d.limited).toBe(true);
    expect(due(d.state, 1000)).toMatchObject({ send: null, wakeAt: 2100 });
    expect(due(d.state, 2100).send).toEqual(m(1));
    s = due(queueWrite(EMPTY_QUEUE, m(1)), 0).state;
    s = queueWrite(s, m(2));
    const e = writeDone(s, { ok: false, code: "too_many_moves", retryAfterS: 1 }, 0);
    expect(due(e.state, 1000).send).toEqual(m(2));
  });

  it("409/422 and unavailable: dropped, not retried, refused is reported; the queued write still goes", () => {
    for (const code of ["spot_taken", "position_invalid", "unavailable"]) {
      let s = due(queueWrite(EMPTY_QUEUE, m(1)), 0).state;
      s = queueWrite(s, m(2));
      const d = writeDone(s, { ok: false, code }, 5);
      expect(d.refused).toEqual({ code, write: m(1) });
      expect(d.limited).toBe(false);
      expect(due(d.state, 5).send).toEqual(m(2));
      const e = writeDone(due(queueWrite(EMPTY_QUEUE, m(1)), 0).state, { ok: false, code }, 5);
      expect(due(e.state, 5).send).toBeNull();
    }
  });

  it("the empty state drops in-flight bookkeeping and the queue", () => {
    const s = queueWrite(due(queueWrite(EMPTY_QUEUE, m(1)), 0).state, m(2));
    expect(s.inFlight).not.toBeNull();
    expect(due(EMPTY_QUEUE, 0)).toEqual({ state: EMPTY_QUEUE, send: null, wakeAt: null });
  });
});
