import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TugRoomState } from "@/lib/tug/play";
import { flush, hooks, render, unmount } from "@/test/hook-harness";

vi.mock("react", async () => (await import("@/test/hook-harness")).hookReact);

import { POSITIONS_POLL_MS } from "../checkin/usePositions";
import type { RoomTugApi } from "./room-api";
import { useRoomTug } from "./useRoomTug";

const state = (enabled = true): TugRoomState => ({
  serverNow: "2027-01-04T03:00:00.000Z",
  enabled,
  pointsOn: true,
  eventRunning: false,
  machines: [],
  wins: [],
});

function fake() {
  const server = { enabled: true, fail: false };
  const read = vi.fn(async (_roomId: string) =>
    server.fail
      ? ({ ok: false, code: "unavailable", status: null } as const)
      : ({
          ok: true,
          value: { value: state(server.enabled), sentAtPerf: 0, receivedAtPerf: 0 },
        } as const),
  );
  return { api: { room: read } satisfies RoomTugApi, read, server };
}

const o = { active: true, live: true, layoutVersion: 1 };
const settle = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms);
  flush();
};
const run = (api: RoomTugApi, roomId: string | null, over: Partial<typeof o> = {}) =>
  render(() => useRoomTug(api, roomId, { ...o, ...over }));
const result = () => hooks.result as ReturnType<typeof useRoomTug>;

beforeEach(() => {
  vi.useFakeTimers();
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

describe("useRoomTug", () => {
  it("does nothing without a machine: no read, timer, listener or second render", async () => {
    const { api, read } = fake();
    run(api, "r", { active: false, live: false });
    result().refresh();
    run(api, "r", { active: false, live: false, layoutVersion: 2 });
    const renders = hooks.renders;
    await settle(10 * POSITIONS_POLL_MS);
    expect(read).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(document.addEventListener).not.toHaveBeenCalled();
    expect(hooks.renders).toBe(renders);
  });

  it("reads once, and again only on refresh while the stream is live", async () => {
    const { api, read } = fake();
    run(api, "r");
    await settle();
    expect(result().snapshot).toMatchObject({ roomId: "r", state: state() });
    await settle(10 * POSITIONS_POLL_MS);
    expect(read).toHaveBeenCalledTimes(1);
    result().refresh();
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("polls while the stream is down and stops when it is back", async () => {
    const { api, read } = fake();
    run(api, "r", { live: false });
    await settle();
    await settle(POSITIONS_POLL_MS);
    expect(read).toHaveBeenCalledTimes(2);
    run(api, "r", { live: true });
    await settle(5 * POSITIONS_POLL_MS);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("does not poll a game that is off, and a second off answer changes nothing", async () => {
    const { api, read, server } = fake();
    server.enabled = false;
    run(api, "r", { live: false });
    await settle();
    await settle(5 * POSITIONS_POLL_MS);
    expect(read).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    const renders = hooks.renders;
    result().refresh();
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
    expect(hooks.renders).toBe(renders);
  });

  it("reads again after a layout change, and not twice on the first read", async () => {
    const { api, read } = fake();
    run(api, "r");
    await settle();
    run(api, "r", { layoutVersion: 2 });
    await settle();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("reads once when a room's layout arrives: active and the version change together", async () => {
    const { api, read } = fake();
    run(api, "r", { active: false, layoutVersion: 0 });
    run(api, "r", { layoutVersion: 3 });
    await settle();
    expect(read).toHaveBeenCalledTimes(1);
    // Another room: inactive until its layout is there.
    run(api, "other", { active: false, layoutVersion: 0 });
    run(api, "other", { layoutVersion: 5 });
    await settle();
    expect(read.mock.calls.map((c) => c[0])).toEqual(["r", "other"]);
    run(api, "other", { layoutVersion: 6 });
    await settle();
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("does not show another room's answer, and keeps the last one after a failed read", async () => {
    const { api, server } = fake();
    run(api, "r");
    await settle();
    server.fail = true;
    result().refresh();
    await settle();
    expect(result().snapshot?.roomId).toBe("r");
    expect(run(api, "other").snapshot).toBeNull();
  });
});
