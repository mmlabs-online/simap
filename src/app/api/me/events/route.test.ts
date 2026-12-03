import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const myMemberId = vi.fn<(...a: unknown[]) => Promise<string | null>>(async () => "m1");
const ensureUp = vi.fn(async (_ms: number) => true);
const subscribeMember = vi.fn((..._a: unknown[]) => (() => {}) as (() => void) | null);
const getRealtime = vi.fn<() => unknown>();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/notifications/read", () => ({
  myMemberId: (...a: unknown[]) => myMemberId(...a),
}));
vi.mock("@/server/realtime", () => ({ getRealtime: () => getRealtime() }));

const { GET } = await import("./route");

const ISSUER = "https://api.mmlabs.online";

const fakeAuth = (verify?: () => Promise<unknown>, gate = "active") => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify:
          (verify as never) ??
          (async () => ({
            ok: true,
            identity: {
              sub: "s1",
              email: "a@example.com",
              org: "o1",
              orgRoles: ["simap:user"],
              exp: Math.floor(Date.now() / 1000) + 600,
            },
          })),
      },
      memberGate: async () => gate,
      log: () => {},
    },
  } as never;
};

const get = (init: RequestInit = {}, url = "http://x/api/me/events") =>
  GET(
    new Request(url, {
      headers: { authorization: "Bearer t", accept: "text/event-stream" },
      ...init,
    }),
    { params: Promise.resolve({}) },
  );

const readAll = async (r: Response) => {
  const reader = r.body!.getReader();
  const first = await reader.read();
  await reader.cancel();
  return new TextDecoder().decode(first.value);
};

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  myMemberId.mockReset().mockResolvedValue("m1");
  ensureUp.mockReset().mockResolvedValue(true);
  subscribeMember.mockReset().mockImplementation(() => () => {});
  getRealtime.mockReset().mockImplementation(() => ({
    hub: { subscribeMember },
    listener: { ensureUp },
  }));
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("/api/me/events", () => {
  it("503 without a pool, before any lookup", async () => {
    getPool.mockImplementation(() => null);
    const r = await get();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
    expect(myMemberId).not.toHaveBeenCalled();
  });

  it("no member row or super-admin grant: 404, nothing subscribed, realtime untouched", async () => {
    myMemberId.mockResolvedValue(null);
    const r = await get();
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: { code: "not_found" } });
    expect(getRealtime).not.toHaveBeenCalled();
    expect(subscribeMember).not.toHaveBeenCalled();
  });

  it("member lookup uses the token's org and sub, not client input", async () => {
    const r = await get(
      { headers: { authorization: "Bearer t", "x-org": "evil" } },
      "http://x/api/me/events?member=other",
    );
    await readAll(r);
    expect(myMemberId.mock.calls[0]![1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(myMemberId.mock.calls[0]![2]).toBe("s1");
    expect(subscribeMember.mock.calls[0]![0]).toBe("o1");
    expect(subscribeMember.mock.calls[0]![1]).toBe("m1");
  });

  it("503 when realtime is null, the listener is down or the cap is reached", async () => {
    getRealtime.mockImplementation(() => null);
    expect((await get()).status).toBe(503);
    getRealtime.mockImplementation(() => ({ hub: { subscribeMember }, listener: { ensureUp } }));
    ensureUp.mockResolvedValue(false);
    expect((await get()).status).toBe(503);
    expect(subscribeMember).not.toHaveBeenCalled();
    ensureUp.mockResolvedValue(true);
    subscribeMember.mockImplementation(() => null);
    expect((await get()).status).toBe(503);
  });

  it("200 with the exact headers and the ready frame first", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(r.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(r.headers.get("x-accel-buffering")).toBe("no");
    expect(ensureUp).toHaveBeenCalledWith(3000);
    expect(await readAll(r)).toBe("retry: 5000\nevent: ready\ndata: {}\n\n");
  });

  it("a token that expires closes the stream right after ready", async () => {
    fakeAuth(async () => ({
      ok: true,
      identity: {
        sub: "s1",
        email: null,
        org: "o1",
        orgRoles: ["simap:user"],
        exp: Math.floor(Date.now() / 1000) - 1,
      },
    }));
    const r = await get();
    const reader = r.body!.getReader();
    expect((await reader.read()).done).toBe(false);
    expect((await reader.read()).done).toBe(true);
  });

  it("401 and a deactivated member (403) come from the wrapper before any lookup", async () => {
    fakeAuth(async () => ({ ok: false, code: "claim_exp" }));
    expect((await get()).status).toBe(401);
    fakeAuth(undefined, "deactivated");
    const r = await get();
    expect(r.status).toBe(403);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("member_deactivated");
    expect(myMemberId).not.toHaveBeenCalled();
    expect(getRealtime).not.toHaveBeenCalled();
  });

  it("the handler itself never returns 401 or 403", async () => {
    for (const setup of [
      () => getPool.mockImplementation(() => null),
      () => myMemberId.mockResolvedValue(null),
      () => ensureUp.mockResolvedValue(false),
    ]) {
      setup();
      expect([401, 403]).not.toContain((await get()).status);
    }
  });
});
