import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const getSeatHistory = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/dashboard/seat-history", () => ({
  getSeatHistory: (...a: unknown[]) => getSeatHistory(...a),
}));

const route = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const noParams = { params: Promise.resolve({}) };

const fakeAuth = (orgRoles: string[]) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};

const get = (qs = "range=30") =>
  route.GET(
    new Request(`http://x/api/dashboard/seat-history?${qs}`, {
      headers: { authorization: "Bearer t" },
    }),
    noParams,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  getSeatHistory.mockReset();
  getSeatHistory.mockResolvedValue({ ok: true, value: { range: 30, days: [] } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/dashboard/seat-history", () => {
  it("user gets 403 forbidden; the service and the pool are not touched", async () => {
    fakeAuth(["simap:user"]);
    const r = await get();
    expect(r.status).toBe(403);
    expect((await r.json()).error.code).toBe("forbidden");
    expect(getSeatHistory).not.toHaveBeenCalled();
    expect(getPool).not.toHaveBeenCalled();
  });

  it("manager and admin get 200 no-store with the body passed through", async () => {
    for (const role of ["simap:manager", "simap:admin"]) {
      fakeAuth([role]);
      const r = await get();
      expect(r.status, role).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ range: 30, days: [] });
    }
    expect(getSeatHistory.mock.calls[0]![2]).toEqual({ range: 30 });
  });

  it("invalid query gives 400 invalid_request", async () => {
    fakeAuth(["simap:manager"]);
    const r = await get("range=7");
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe("invalid_request");
    expect(getSeatHistory).not.toHaveBeenCalled();
  });

  it("no pool gives 503; a service 404 gives 404", async () => {
    fakeAuth(["simap:manager"]);
    getPool.mockImplementation(() => null);
    expect((await get()).status).toBe(503);
    getPool.mockImplementation(() => ({}));
    getSeatHistory.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    const r = await get();
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("not_found");
  });
});
