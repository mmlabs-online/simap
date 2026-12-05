import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const roomInOrg = vi.fn(async (..._a: unknown[]) => true);
const ensureUp = vi.fn(async (_ms: number) => true);
const subscribe = vi.fn((..._a: unknown[]) => (() => {}) as (() => void) | null);
const getRealtime = vi.fn<() => unknown>();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/realtime/room", () => ({ roomInOrg: (...a: unknown[]) => roomInOrg(...a) }));
vi.mock("@/server/realtime", () => ({ getRealtime: () => getRealtime() }));

const { GET } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

const fakeAuth = (verify?: () => Promise<unknown>) => {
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
      memberGate: async () => "active",
      log: () => {},
    },
  };
};

const get = (id: string, init: RequestInit = {}) =>
  GET(
    new Request(`http://x/api/rooms/${id}/events`, {
      headers: { authorization: "Bearer t", accept: "text/event-stream" },
      ...init,
    }),
    { params: Promise.resolve({ id }) },
  );

const readAll = async (r: Response) => {
  const reader = r.body!.getReader();
  const first = await reader.read();
  await reader.cancel();
  return new TextDecoder().decode(first.value);
};

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  roomInOrg.mockReset().mockResolvedValue(true);
  ensureUp.mockReset().mockResolvedValue(true);
  subscribe.mockReset().mockImplementation(() => () => {});
  getRealtime.mockImplementation(() => ({ hub: { subscribe }, listener: { ensureUp } }));
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("/api/rooms/[id]/events", () => {
  it("a non-uuid id is 404 without a lookup", async () => {
    expect((await get("nope")).status).toBe(404);
    expect(roomInOrg).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    const r = await get(ID);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
  });

  it("404 for a room outside the org, with the same body as a bad id", async () => {
    roomInOrg.mockResolvedValue(false);
    const r = await get(ID);
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual(await (await get("nope")).json());
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("503 when realtime is not configured, the listener is down, or the cap is reached", async () => {
    getRealtime.mockImplementation(() => null);
    expect((await get(ID)).status).toBe(503);
    getRealtime.mockImplementation(() => ({ hub: { subscribe }, listener: { ensureUp } }));
    ensureUp.mockResolvedValue(false);
    expect((await get(ID)).status).toBe(503);
    expect(subscribe).not.toHaveBeenCalled();
    ensureUp.mockResolvedValue(true);
    subscribe.mockImplementation(() => null);
    expect((await get(ID)).status).toBe(503);
  });

  it("200 with the exact headers and the ready frame first", async () => {
    const r = await get(ID);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
    expect(r.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(r.headers.get("x-accel-buffering")).toBe("no");
    expect(r.headers.get("connection")).toBeNull();
    expect(ensureUp).toHaveBeenCalledWith(3000);
    expect(await readAll(r)).toBe("retry: 5000\nevent: ready\ndata: {}\n\n");
  });

  it("subscribes with the token's org, not client input, and the path's room", async () => {
    const r = await get(`${ID}`, { headers: { authorization: "Bearer t", "x-org": "evil" } });
    await readAll(r);
    expect(subscribe.mock.calls[0]![0]).toBe("o1");
    expect(subscribe.mock.calls[0]![1]).toBe(ID);
    expect(subscribe.mock.calls[0]![2]).toBe("s1");
    expect(roomInOrg.mock.calls[0]![1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    // the caller's tier goes to the lookup, so a User never gets a disabled room (ROO-03)
    expect(roomInOrg.mock.calls[0]![2]).toBe("user");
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
    const r = await get(ID);
    const reader = r.body!.getReader();
    expect((await reader.read()).done).toBe(false);
    expect((await reader.read()).done).toBe(true);
  });

  it("auth failures come from the wrapper before any lookup", async () => {
    fakeAuth(async () => ({ ok: false, code: "claim_exp" }));
    const r = await get(ID);
    expect(r.status).toBe(401);
    expect(roomInOrg).not.toHaveBeenCalled();
    expect(getRealtime).not.toHaveBeenCalled();
  });

  it("the handler itself never returns 401 or 403", async () => {
    for (const setup of [
      () => getPool.mockImplementation(() => null),
      () => roomInOrg.mockResolvedValue(false),
      () => ensureUp.mockResolvedValue(false),
    ]) {
      setup();
      const s = (await get(ID)).status;
      expect([401, 403]).not.toContain(s);
    }
  });
});
