import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const getOrgSettings = vi.fn();
const setOrgSettings = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/org-settings/org-settings", () => ({
  getOrgSettings: (...a: unknown[]) => getOrgSettings(...a),
  setOrgSettings: (...a: unknown[]) => setOrgSettings(...a),
}));

const { GET, PUT } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const SA_KEY = "simap:super-admin";
const accessAudit = vi.fn(async () => {});
const fakeAuth = (orgRoles: string[] = ["simap:user"], superAdmin = false) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: {
            sub: "s1",
            email: "a@example.com",
            org: "o1",
            orgRoles,
            ...(superAdmin && { appRoles: [SA_KEY], orgAccess: "super_admin", lifetimeS: 3600 }),
          },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit,
    },
  };
};

const ctx = { params: Promise.resolve({}) };
const get = () =>
  GET(new Request("http://x/api/org/settings", { headers: { authorization: "Bearer t" } }), ctx);
const put = (body: unknown, raw = false) =>
  PUT(
    new Request("http://x/api/org/settings", {
      method: "PUT",
      body: raw ? (body as string) : JSON.stringify(body),
      headers: { "content-type": "application/json", authorization: "Bearer t" },
    }),
    ctx,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  getOrgSettings.mockReset();
  setOrgSettings.mockReset();
  accessAudit.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/org/settings", () => {
  it("user -> 200 {season, effects}, no-store; read with scope o1", async () => {
    fakeAuth();
    getOrgSettings.mockResolvedValue({ season: "christmas", effects: ["snowfall"] });
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ season: "christmas", effects: ["snowfall"] });
    expect(getOrgSettings.mock.calls[0]![1]).toMatchObject({ orgId: "o1" });
  });

  it("no pool -> 503 unavailable", async () => {
    fakeAuth();
    getPool.mockImplementation(() => null);
    const r = await get();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
  });
});

describe("PUT /api/org/settings", () => {
  it("user and manager -> 403 forbidden, setOrgSettings not called", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const r = await put({ season: "christmas", effects: ["snowfall"] });
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    }
    expect(setOrgSettings).not.toHaveBeenCalled();
  });

  it("admin PUT {season, effects} -> 200, scope o1, sub s1, effects passed", async () => {
    fakeAuth(["simap:admin"]);
    setOrgSettings.mockResolvedValue({ season: "christmas", effects: ["snowfall"] });
    const r = await put({ season: "christmas", effects: ["snowfall"] });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ season: "christmas", effects: ["snowfall"] });
    const a = setOrgSettings.mock.calls[0]!;
    expect(a[1]).toMatchObject({ orgId: "o1" });
    expect(a.slice(2)).toEqual(["s1", { season: "christmas", effects: ["snowfall"] }]);
  });

  it("admin PUT {season} only -> setOrgSettings gets no effects key", async () => {
    fakeAuth(["simap:admin"]);
    setOrgSettings.mockResolvedValue({ season: "christmas", effects: [] });
    const r = await put({ season: "christmas" });
    expect(r.status).toBe(200);
    expect(setOrgSettings.mock.calls[0]![3]).toEqual({ season: "christmas" });
    expect("effects" in setOrgSettings.mock.calls[0]![3]).toBe(false);
  });

  it("admin turns it off with null -> 200 {season:null, effects:[]}", async () => {
    fakeAuth(["simap:admin"]);
    setOrgSettings.mockResolvedValue({ season: null, effects: [] });
    const r = await put({ season: null });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ season: null, effects: [] });
    expect(setOrgSettings.mock.calls[0]![3].season).toBeNull();
  });

  it("unknown / undefined effect -> 422 invalid_effect, setOrgSettings not called", async () => {
    fakeAuth(["simap:admin"]);
    for (const b of [
      { season: "christmas", effects: ["glitter"] },
      { season: null, effects: ["snowfall"] },
    ]) {
      const r = await put(b);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "invalid_effect" } });
    }
    expect(setOrgSettings).not.toHaveBeenCalled();
  });

  it("unknown key -> 422 invalid_season, setOrgSettings not called", async () => {
    fakeAuth(["simap:admin"]);
    const r = await put({ season: "easter" });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "invalid_season" } });
    expect(setOrgSettings).not.toHaveBeenCalled();
  });

  it("malformed body -> 400 invalid_request, setOrgSettings not called", async () => {
    fakeAuth(["simap:admin"]);
    for (const [b, raw] of [
      ["not json", true],
      [[], false],
      [{}, false],
      [{ season: 1 }, false],
      [{ season: "christmas", org: "x" }, false],
      [{ season: "christmas", effects: "snowfall" }, false],
    ] as const) {
      const r = await put(b, raw);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(setOrgSettings).not.toHaveBeenCalled();
  });

  it("D86 super-admin -> 200 and the access audit is written", async () => {
    fakeAuth([], true);
    setOrgSettings.mockResolvedValue({ season: "christmas", effects: [] });
    const r = await put({ season: "christmas" });
    expect(r.status).toBe(200);
    expect(accessAudit).toHaveBeenCalled();
  });

  it("no pool -> 503 after validation", async () => {
    fakeAuth(["simap:admin"]);
    getPool.mockImplementation(() => null);
    expect((await put({ season: "christmas" })).status).toBe(503);
    expect((await put({ season: "easter" })).status).toBe(422);
    expect((await put({ season: "christmas", effects: ["glitter"] })).status).toBe(422);
    expect(setOrgSettings).not.toHaveBeenCalled();
  });
});
