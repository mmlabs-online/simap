import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiAccessError, type ApiAccessCode } from "@/lib/api/fetch";
import { createTugPlayApi, TUG_TRY_MS } from "./play-api";
import { ME } from "./tug-fixtures";

const PLAY = {
  id: "p 1",
  opponent: "cat",
  status: "running",
  rulesVersion: 1,
  seed: 7,
  startedAt: "a",
  matchEndsAt: "b",
  resultUntil: "c",
  fee: 50,
  reward: 50,
};
const STARTED = { serverNow: ME.serverNow, play: PLAY };
const SETTLED = {
  play: { id: "p 1", opponent: "cat", status: "won", reward: 50, rewardPaid: true },
};
const START = {
  requestId: "q",
  roomId: "room",
  x: 1,
  y: 2,
  opponent: "cat",
  rulesVersion: 1,
} as const;

function api(body: unknown, init: ResponseInit = { status: 200 }) {
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const a = createTugPlayApi(
    async (path, o = {}) => {
      calls.push({ path, method: o.method, ...(o.body ? { body: JSON.parse(`${o.body}`) } : {}) });
      return new Response(typeof body === "string" ? body : JSON.stringify(body), init);
    },
    () => 0,
  );
  return { a, calls };
}

afterEach(() => vi.useRealTimers());

describe("tug api", () => {
  it("sends the paths, methods and exact keys", async () => {
    const { a, calls } = api({});
    await a.mine();
    await a.start({ ...START, extra: 1 } as never);
    await a.result("p 1", { hold: true, input: [1, 2] });
    expect(calls).toEqual([
      { path: "/api/tug/me", method: "GET" },
      { path: "/api/tug/plays", method: "POST", body: START },
      { path: "/api/tug/plays/p%201/result", method: "POST", body: { hold: true, input: [1, 2] } },
    ]);
  });

  it("accepts the server's shapes and refuses others", async () => {
    expect((await api(ME).a.mine()).ok).toBe(true);
    expect((await api(STARTED, { status: 201 }).a.start(START)).ok).toBe(true);
    expect((await api(SETTLED).a.result("p", { hold: false, input: [] })).ok).toBe(true);
    const bad = { ok: false, code: "internal", status: 200 };
    expect(await api({ ...ME, opponents: [{}] }).a.mine()).toEqual(bad);
    expect(await api({ ...STARTED, play: { ...PLAY, seed: "7" } }).a.start(START)).toEqual(bad);
    expect(await api(STARTED).a.result("p", { hold: false, input: [] })).toEqual(bad);
    expect(await api("<html>").a.mine()).toEqual(bad);
  });

  it("gives the code, the status and Retry-After of a refusal", async () => {
    const init = { status: 429, headers: { "retry-after": "1" } };
    expect(await api({ error: { code: "too_many_tug_requests" } }, init).a.start(START)).toEqual({
      ok: false,
      code: "too_many_tug_requests",
      status: 429,
      retryAfterS: 1,
    });
    expect(await api("nope", { status: 502 }).a.start(START)).toEqual({
      ok: false,
      code: "internal",
      status: 502,
    });
  });

  it.each([
    ["signed_out", "unauthenticated"],
    ["member_deactivated", "member_deactivated"],
    ["org_maintenance", "org_maintenance"],
  ] as [ApiAccessCode, string][])("maps a thrown %s", async (thrown, code) => {
    const a = createTugPlayApi(async () => {
      throw new ApiAccessError(thrown);
    });
    expect(await a.mine()).toEqual({ ok: false, code, status: null });
  });

  it("is unavailable on a network error, and after 10 s without an answer", async () => {
    const down = createTugPlayApi(async () => {
      throw new TypeError("network");
    });
    expect(await down.mine()).toEqual({ ok: false, code: "unavailable", status: null });

    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    const hangs = createTugPlayApi((_, o) => {
      signal = o?.signal;
      return new Promise<Response>(() => {});
    });
    const done = vi.fn();
    void hangs.mine().then(done);
    await vi.advanceTimersByTimeAsync(TUG_TRY_MS - 1);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledWith({ ok: false, code: "unavailable", status: null });
    expect(signal!.aborted).toBe(true);
  });
});
