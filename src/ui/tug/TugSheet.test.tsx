import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TUG_FEE } from "@/lib/tug/rules";
import { flush, hooks, render, unmount } from "@/test/hook-harness";
import type { TugPlayApi } from "./play-flow";
import { TugSheet, type TugSheetHandle } from "./TugSheet";
import type { Tug } from "./useTug";

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  ...(await import("@/test/hook-harness")).hookReact,
}));
vi.mock("../auth/api-fetch-context", () => ({ useApiFetch: () => apiFetch }));

const TARGET = { roomId: "room-1", x: 3, y: 4 };
const timers = new Set<number>();
let timerNo = 0;

function fakeApi() {
  const answer = <T,>(value: T) => {
    const now = performance.now();
    return { ok: true as const, value: { value, sentAtPerf: now, receivedAtPerf: now } };
  };
  return {
    mine: vi.fn<TugPlayApi["mine"]>(async () =>
      answer({
        serverNow: new Date().toISOString(),
        enabled: true,
        pointsOn: true,
        eventRunning: false,
        canPlay: true,
        balance: 500,
        fee: TUG_FEE,
        busyUntil: null,
        opponents: [{ id: "cat" as const, reward: 50, state: "open" as const }],
      }),
    ),
    start: vi.fn<TugPlayApi["start"]>(async () =>
      answer({
        serverNow: new Date().toISOString(),
        play: {
          id: "play-1",
          opponent: "cat" as const,
          status: "running" as const,
          rulesVersion: 1,
          seed: 7,
          startedAt: new Date().toISOString(),
          matchEndsAt: new Date(Date.now() + 18_000).toISOString(),
          resultUntil: new Date(Date.now() + 120_000).toISOString(),
          fee: TUG_FEE,
          reward: 50,
        },
      }),
    ),
    result: vi.fn<TugPlayApi["result"]>(),
  };
}

const handle: { current: TugSheetHandle | null } = { current: null };
const onOpenChange = vi.fn();
const onMatch = vi.fn();
let api = fakeApi();

type Sheet = ReactElement<{ tug: Tug }> | null;
let props = { handle, owner: "o/a", onOpenChange, onMatch, api };
const sheet = () => hooks.result as Sheet;
const tug = () => sheet()!.props.tug;
const settle = async () => {
  await new Promise((r) => setImmediate(r));
  flush();
};
const mount = () => render(() => TugSheet(props));

beforeEach(() => {
  api = fakeApi();
  props = { handle, owner: "o/a", onOpenChange, onMatch, api };
  onOpenChange.mockClear();
  onMatch.mockClear();
  apiFetch.mockClear();
  timers.clear();
  const events = { addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal("window", {
    ...events,
    setInterval: () => (timers.add(++timerNo), timerNo),
    clearInterval: (id: number) => timers.delete(id),
    localStorage: { getItem: () => null, setItem: () => {} },
  });
  vi.stubGlobal("document", events);
});
afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
});

async function playing() {
  mount();
  handle.current!.open(TARGET);
  flush();
  await settle();
  tug().pay();
  flush();
  await settle();
  expect(tug().state.phase).toBe("playing");
}

describe("TugSheet", () => {
  it("closed: renders nothing once, sends no request and tells nothing", async () => {
    mount();
    await settle();
    expect(sheet()).toBeNull();
    expect(hooks.renders).toBe(1);
    expect(apiFetch).not.toHaveBeenCalled();
    for (const call of [api.mine, api.start, api.result, onOpenChange, onMatch])
      expect(call).not.toHaveBeenCalled();
    expect(timers.size).toBe(0);
  });

  it("opens through the handle and pays for the pressed machine with the six keys", async () => {
    await playing();
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    const [body] = api.start.mock.calls[0]!;
    expect(Object.keys(body).sort()).toEqual(
      ["opponent", "requestId", "roomId", "rulesVersion", "x", "y"].sort(),
    );
    expect(body).toMatchObject({ ...TARGET, opponent: "cat" });
    expect(body.requestId).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    expect(onMatch).toHaveBeenCalledTimes(1);
  });

  it("keeps the running match through new props of the page", async () => {
    await playing();
    const game = tug().state.game;
    const other = { onOpenChange: vi.fn(), onMatch: vi.fn() };
    props = { ...props, ...other };
    mount();
    handle.current!.open({ roomId: "room-2", x: 9, y: 9 });
    flush();
    expect(tug().state.phase).toBe("playing");
    expect(tug().state.game).toBe(game);
    expect(other.onOpenChange).not.toHaveBeenCalled();
    expect(other.onMatch).not.toHaveBeenCalled();
    expect(api.start).toHaveBeenCalledTimes(1);
  });

  it("tells the page on the result and on closing, and then renders nothing", async () => {
    vi.useFakeTimers({ toFake: ["performance", "Date"] });
    let tick = () => {};
    (window as unknown as { setInterval: (f: () => void) => number }).setInterval = (f) => {
      tick = f;
      timers.add(++timerNo);
      return timerNo;
    };
    api.result.mockImplementation(async () => ({ ok: false, code: "play_closed", status: 409 }));
    await playing();
    onMatch.mockClear();
    // The whole match runs out by the clock.
    for (let i = 0; i < 40 && tug().state.phase === "playing"; i++) {
      vi.advanceTimersByTime(1000);
      tick();
      flush();
    }
    await settle();
    expect(tug().state.phase).toBe("failed");
    expect(onMatch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    tick();
    flush();
    tug().close();
    flush();
    expect(sheet()).toBeNull();
    expect(onMatch).toHaveBeenCalledTimes(2);
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    vi.useRealTimers();
  });

  it("unmount drops the match, closes the page's flag and takes the handle away", async () => {
    await playing();
    expect(timers.size).toBeGreaterThan(0);
    unmount();
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(handle.current).toBeNull();
    expect(timers.size).toBe(0);
    expect(api.result).not.toHaveBeenCalled();
  });
});
