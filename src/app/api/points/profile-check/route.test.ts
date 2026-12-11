import { beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({ pool: true }));
const checkOwnProfileComplete = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/points/auto", () => ({
  checkOwnProfileComplete: (...a: unknown[]) => checkOwnProfileComplete(...a),
}));

const { POST } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const SA_KEY = "simap:super-admin";
const fakeAuth = (superAdmin = false) => {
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
            orgRoles: superAdmin ? [] : ["simap:user"],
            ...(superAdmin && { appRoles: [SA_KEY], orgAccess: "super_admin", lifetimeS: 3600 }),
          },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit: async () => {},
    },
  };
};

const ctx = { params: Promise.resolve({}) };
const post = () =>
  POST(
    new Request("http://x/api/points/profile-check", {
      method: "POST",
      headers: { authorization: "Bearer t" },
    }),
    ctx,
  );

beforeEach(() => {
  vi.clearAllMocks();
  getPool.mockReturnValue({ pool: true });
  fakeAuth();
});

describe("POST /api/points/profile-check", () => {
  it("204 with an empty body and no-store; the service gets (pool, scope, sub)", async () => {
    const res = await post();
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(checkOwnProfileComplete).toHaveBeenCalledTimes(1);
    const a = checkOwnProfileComplete.mock.calls[0]!;
    expect(a[0]).toEqual({ pool: true });
    expect(a[1]).toMatchObject({ orgId: "o1" });
    expect(a[2]).toBe("s1");
  });

  it("503 unavailable with no pool and the service is not called", async () => {
    getPool.mockReturnValue(null);
    const res = await post();
    expect(res.status).toBe(503);
    expect(checkOwnProfileComplete).not.toHaveBeenCalled();
  });

  it("a super-admin also gets 204", async () => {
    fakeAuth(true);
    expect((await post()).status).toBe(204);
  });
});
