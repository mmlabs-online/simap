import { beforeEach, describe, expect, it, vi } from "vitest";
import { dealtFixture, FIXTURE_NOW, roomStateFixture } from "../xidach/xidach-fixtures";
import { roundViewFor } from "@/lib/xidach/view";
import type { RoomXidachSnapshot } from "../xidach/useRoomXidach";

// The hook without a renderer: one ref kept across calls, effects not run.
const kept = vi.hoisted(() => ({ ref: { current: null as unknown } }));
vi.mock("react", () => ({
  useState: (v: unknown) => [v, () => {}],
  useRef: () => kept.ref,
  useEffect: () => {},
}));

import { useXidachScene } from "./useXidachScene";

const NOW = Date.parse(FIXTURE_NOW);
const snapshot = (readNo: number, status: "players" | "finished" = "players") =>
  ({
    roomId: "r",
    readNo,
    clock: { serverMs: NOW, atPerf: performance.now() },
    state: {
      ...roomStateFixture,
      round: roundViewFor("nobody", dealtFixture({ status }), NOW),
    },
  }) satisfies RoomXidachSnapshot;

describe("useXidachScene", () => {
  beforeEach(() => {
    kept.ref.current = null;
    vi.useRealTimers();
  });

  it("gives the same object for an unchanged read", () => {
    const first = useXidachScene(snapshot(1));
    expect(useXidachScene(snapshot(2))).toBe(first);
  });

  it("is null once the reveal is over, without a new read", () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const read = snapshot(1, "finished");
    expect(useXidachScene(read)).not.toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(useXidachScene(read)).toBeNull();
  });
});
