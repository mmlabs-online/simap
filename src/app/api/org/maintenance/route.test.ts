import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const setMaintenance = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/org-settings/org-settings", () => ({
  setMaintenance: (...a: unknown[]) => setMaintenance(...a),
}));

const { GET, PUT } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const SA_KEY = "simap:super-admin";
const accessAudit = vi.fn(async () => {});
const fakeAuth = (
  orgRoles: string[],
  opts: { superAdmin?: boolean; maintenance?: boolean } = {},
) => {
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
            ...(opts.superAdmin && {
              appRoles: [SA_KEY],
              orgAccess: "super_admin",
              lifetimeS: 3600,
            }),
          },
        }),
      },
      memberGate: async () => (opts.maintenance ? "maintenance" : "active"),
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit,
    },
  };
};

const ctx = { params: Promise.resolve({}) };
const get = () =>
  GET(new Request("http://x/api/org/maintenance", { headers: { authorization: "Bearer t" } }), ctx);
const put = (body: unknown, raw = false) =>
  PUT(
    new Request("http://x/api/org/maintenance", {
      method: "PUT",
      body: raw ? (body as string) : JSON.stringify(body),
      headers: { "content-type": "application/json", authorization: "Bearer t" },
    }),
    ctx,
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  setMaintenance.mockReset();
  setMaintenance.mockImplementation(async (_p, _s, _a, enabled: boolean) => ({ enabled }));
  accessAudit.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("/api/org/maintenance", () => {
  it("user and manager: 403 on GET and PUT, nothing written", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      for (const maintenance of [false, true]) {
        fakeAuth([role], { maintenance });
        const code = maintenance ? "org_maintenance" : "forbidden";
        for (const r of [await get(), await put({ enabled: false })]) {
          expect(r.status).toBe(403);
          expect(await r.json()).toEqual({ error: { code } });
        }
      }
    }
    expect(setMaintenance).not.toHaveBeenCalled();
  });

  it("GET -> the switch as the member gate read it, no-store", async () => {
    for (const maintenance of [false, true]) {
      fakeAuth(["simap:admin"], { maintenance });
      const r = await get();
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ enabled: maintenance });
    }
  });

  it("Admin and D86 PUT -> 200, scope o1, sub s1; D86 writes the access audit", async () => {
    for (const superAdmin of [false, true]) {
      fakeAuth(superAdmin ? [] : ["simap:admin"], { superAdmin });
      const r = await put({ enabled: true });
      expect(r.status).toBe(200);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ enabled: true });
    }
    expect(setMaintenance.mock.calls.map((c) => [c[1], c[2], c[3]])).toEqual([
      [{ orgId: "o1" }, "s1", true],
      [{ orgId: "o1" }, "s1", true],
    ]);
    expect(accessAudit).toHaveBeenCalledTimes(1);
  });

  it("an Admin can turn it off while it is on", async () => {
    fakeAuth(["simap:admin"], { maintenance: true });
    const r = await put({ enabled: false });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ enabled: false });
    expect(setMaintenance.mock.calls[0]![3]).toBe(false);
  });

  it("bad bodies -> 400 invalid_request, nothing written", async () => {
    fakeAuth(["simap:admin"]);
    for (const [b, raw] of [
      ["not json", true],
      [[], false],
      [{}, false],
      [{ enabled: "true" }, false],
      [{ enabled: true, org: "x" }, false],
    ] as const) {
      const r = await put(b, raw);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(setMaintenance).not.toHaveBeenCalled();
  });

  it("no pool -> 503", async () => {
    fakeAuth(["simap:admin"]);
    getPool.mockImplementation(() => null);
    const r = await put({ enabled: true });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: { code: "unavailable" } });
    expect(setMaintenance).not.toHaveBeenCalled();
  });
});
