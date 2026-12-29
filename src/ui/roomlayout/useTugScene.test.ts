import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flush, hooks, render, unmount } from "@/test/hook-harness";
import type { RoomTugSnapshot } from "../tug/useRoomTug";

vi.mock("react", async () => (await import("@/test/hook-harness")).hookReact);

import { useTugScene } from "./useTugScene";

/** The server is an hour ahead of this device's clock. */
const SERVER = Date.now() + 3_600_000;
const iso = (ms: number) => new Date(SERVER + ms).toISOString();

const snapshot = (enabled = true): RoomTugSnapshot => ({
  roomId: "r",
  clock: { serverMs: SERVER, atPerf: performance.now() },
  state: {
    serverNow: iso(0),
    enabled,
    pointsOn: true,
    eventRunning: false,
    machines: [
      { x: 1, y: 2, player: { memberId: "m", name: "Lan", opponent: "cat", until: iso(20_000) } },
    ],
    wins: [{ x: 3, y: 2, memberId: "n", name: "Vy", opponent: "cat", at: iso(-1000) }],
  },
});
const scene = () => hooks.result as ReturnType<typeof useTugScene>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => {
  unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useTugScene", () => {
  it("gives the same object for an unchanged read", () => {
    const first = render(() => useTugScene(snapshot()));
    expect(render(() => useTugScene(snapshot()))).toBe(first);
  });

  it("ends a win and then a play on the server's clock, with one timer at a time", () => {
    const read = snapshot();
    render(() => useTugScene(read));
    expect(scene()!.wins).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(3999);
    flush();
    expect(scene()!.wins).toHaveLength(1);
    vi.advanceTimersByTime(20);
    flush();
    expect(scene()!.wins).toEqual([]);
    expect(scene()!.busy).toHaveLength(1);
    vi.advanceTimersByTime(16_100);
    flush();
    expect(scene()!.busy).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("sets no timer and no listener without a read or with the game off", () => {
    expect(render(() => useTugScene(null))).toBeNull();
    const off = snapshot(false);
    render(() => useTugScene(off));
    expect(scene()).toMatchObject({ busy: [], wins: [] });
    expect(vi.getTimerCount()).toBe(0);
    expect(document.addEventListener).not.toHaveBeenCalled();
  });
});
