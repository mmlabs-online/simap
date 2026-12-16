import { describe, expect, it } from "vitest";
import type { SeatHistoryDto } from "@/lib/dashboard/seat-history";
import type { SeatHistoryApi } from "./seat-history-api";
import {
  INITIAL_STATE,
  createLatestGate,
  loadSeatUsage,
  resultState,
  startState,
} from "./useSeatUsage";

const dto = { range: 30 } as SeatHistoryDto;
const ready = { status: "ready", data: dto, errorCode: null, refreshing: false } as const;

describe("createLatestGate", () => {
  it("only the latest is current; nothing after close", () => {
    const g = createLatestGate();
    expect(g.begin()).toBe(1);
    expect(g.begin()).toBe(2);
    expect(g.isCurrent(1)).toBe(false);
    expect(g.isCurrent(2)).toBe(true);
    g.close();
    expect(g.isCurrent(2)).toBe(false);
  });
});

describe("remount (StrictMode: mount, cleanup, mount)", () => {
  it("only a request started on the new gate produces state", async () => {
    const resolvers: ((v: { ok: true; value: SeatHistoryDto }) => void)[] = [];
    const api = {
      get: () => new Promise((res) => resolvers.push(res)),
    } as unknown as SeatHistoryApi;
    const first = createLatestGate();
    const before = loadSeatUsage(api, { range: 30, roomId: null }, first);
    first.close();
    const second = createLatestGate();
    const after = loadSeatUsage(api, { range: 30, roomId: null }, second);
    resolvers[0]!({ ok: true, value: dto });
    resolvers[1]!({ ok: true, value: dto });
    expect(await before).toBeNull();
    expect((await after)?.status).toBe("ready");
  });
});

describe("loadSeatUsage", () => {
  it("stale response is dropped", async () => {
    const resolvers: ((v: { ok: true; value: SeatHistoryDto }) => void)[] = [];
    const api = {
      get: () => new Promise((res) => resolvers.push(res)),
    } as unknown as SeatHistoryApi;
    const gate = createLatestGate();
    const older = loadSeatUsage(api, { range: 30, roomId: null }, gate);
    const newer = loadSeatUsage(api, { range: 90, roomId: null }, gate);
    resolvers[1]!({ ok: true, value: { range: 90 } as SeatHistoryDto });
    resolvers[0]!({ ok: true, value: dto });
    expect((await newer)?.data?.range).toBe(90);
    expect(await older).toBeNull();
  });
});

describe("startState", () => {
  it("keeps ready data as refreshing", () =>
    expect(startState(ready)).toEqual({ ...ready, refreshing: true }));
  it("from error or loading is loading", () => {
    expect(startState({ status: "error", data: null, errorCode: "x", refreshing: false })).toEqual(
      INITIAL_STATE,
    );
    expect(startState(INITIAL_STATE)).toEqual({
      status: "loading",
      data: null,
      errorCode: null,
      refreshing: false,
    });
  });
});

describe("resultState", () => {
  it("ok is ready", () => expect(resultState({ ok: true, value: dto })).toEqual(ready));
  it("error carries the code", () =>
    expect(resultState({ ok: false, code: "not_found" })).toEqual({
      status: "error",
      data: null,
      errorCode: "not_found",
      refreshing: false,
    }));
});
