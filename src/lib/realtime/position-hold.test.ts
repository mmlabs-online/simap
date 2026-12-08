import { describe, expect, it } from "vitest";
import { EMPTY_HOLD, holdCleared, holdKey, type HoldInput, type HoldState } from "./position-hold";

const a = { memberId: "a", x: 1, y: 1, sit: false };
const b = { memberId: "b", x: 2, y: 2, sit: true };
const input = (o: Partial<HoldInput> = {}): HoldInput => ({
  roomId: "r1",
  positions: [a, b],
  memberIds: new Set(["a", "b"]),
  answered: 4,
  nextSeq: 5,
  ...o,
});
const first = (): HoldState => holdCleared(EMPTY_HOLD, input()).state;

describe("holdCleared", () => {
  it("a cleared entry of a present member is held until a presence answer requested after the clear", () => {
    const r = holdCleared(first(), input({ positions: [b] }));
    expect(r.positions).toEqual([b, a]);
    const still = holdCleared(r.state, input({ positions: [b], answered: 4, nextSeq: 5 }));
    expect(still.positions).toEqual([b, a]);
    const released = holdCleared(r.state, input({ positions: [b], answered: 5, nextSeq: 6 }));
    expect(released.positions).toEqual([b]);
  });

  it("an answer to a request started before the clear does not release the hold", () => {
    const r = holdCleared(first(), input({ positions: [b], answered: 4, nextSeq: 6 }));
    const same = holdCleared(r.state, input({ positions: [b], answered: 5, nextSeq: 7 }));
    expect(r.state.held.get("a")?.until).toBe(6);
    expect(same.positions).toEqual([b, a]);
  });

  it("a held entry is dropped when the member leaves presence", () => {
    const r = holdCleared(first(), input({ positions: [b] }));
    const gone = holdCleared(r.state, input({ positions: [b], memberIds: new Set(["b"]) }));
    expect(gone.positions).toEqual([b]);
    expect(gone.state.held.size).toBe(0);
  });

  it("a held entry is released (seat) when the fresh answer still shows the member", () => {
    const r = holdCleared(first(), input({ positions: [b] }));
    const done = holdCleared(r.state, input({ positions: [b], answered: 9, nextSeq: 10 }));
    expect(done.positions).toEqual([b]);
    // And it does not start again on the next read.
    const next = holdCleared(done.state, input({ positions: [b], answered: 9, nextSeq: 10 }));
    expect(next.positions).toEqual([b]);
    expect(next.requested).toBe(false);
  });

  it("a new entry for a held member replaces the hold", () => {
    const r = holdCleared(first(), input({ positions: [b] }));
    const a2 = { ...a, x: 7 };
    const back = holdCleared(r.state, input({ positions: [b, a2] }));
    expect(back.positions).toEqual([b, a2]);
    expect(back.state.held.size).toBe(0);
  });

  it("requested is true only on the step that starts a hold", () => {
    const r = holdCleared(first(), input({ positions: [b] }));
    expect(r.requested).toBe(true);
    expect(holdCleared(r.state, input({ positions: [b] })).requested).toBe(false);
    expect(holdCleared(EMPTY_HOLD, input()).requested).toBe(false);
  });

  it("equal inputs give the same result (idempotent)", () => {
    const s = first();
    const i = input({ positions: [b] });
    const one = holdCleared(s, i);
    expect(holdCleared(s, i)).toEqual(one);
    expect(holdCleared(one.state, i).positions).toEqual(one.positions);
    expect(holdKey(holdCleared(one.state, i).state)).toBe(holdKey(one.state));
  });

  it("a null snapshot or other room clears every hold", () => {
    const r = holdCleared(first(), input({ positions: [b] }));
    expect(holdCleared(r.state, input({ positions: null })).state.held.size).toBe(0);
    const other = holdCleared(r.state, input({ roomId: "r2", positions: [b] }));
    expect(other.positions).toEqual([b]);
    expect(other.state.held.size).toBe(0);
  });
});
