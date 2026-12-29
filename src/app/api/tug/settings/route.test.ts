import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { readTugSettingsView, saveTugSettings } from "@/server/tug/settings";
import { GET, PUT } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/tug/settings", () => ({
  readTugSettingsView: vi.fn(),
  saveTugSettings: vi.fn(),
}));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };
const BODY = { enabled: true };

const fakeAuth = (orgRoles: string[]) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async (authorization: string | null) =>
          authorization === null
            ? { ok: false as const, code: "missing" as const }
            : { ok: true, identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles } },
      },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
};

const req = (method = "GET", body?: unknown, auth = true) =>
  new Request("http://x/api/tug/settings", {
    method,
    headers: { ...(auth ? { authorization: "Bearer t" } : {}), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

const services = () => [readTugSettingsView, saveTugSettings];
const withPool = (pool: unknown = {}) => vi.mocked(getPool).mockReturnValue(pool as never);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/tug/settings", () => {
  it("every export goes through withAuth", () => {
    for (const h of [GET, PUT]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("any member reads: a User gets 200 with no-store", async () => {
    fakeAuth(["simap:user"]);
    withPool();
    vi.mocked(readTugSettingsView).mockResolvedValue({ marker: 1 } as never);
    const r = await GET(req(), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ marker: 1 });
    expect(vi.mocked(readTugSettingsView).mock.calls[0]![2]).toBe("user");
  });

  it("Manager and User get 403 on PUT before any service call", async () => {
    for (const role of ["simap:manager", "simap:user"]) {
      fakeAuth([role]);
      withPool();
      const r = await PUT(req("PUT", BODY), ctx);
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
      for (const m of services()) expect(m).not.toHaveBeenCalled();
    }
  });

  it("no token: 401", async () => {
    fakeAuth(["simap:admin"]);
    for (const r of [
      await GET(req("GET", undefined, false), ctx),
      await PUT(req("PUT", BODY, false), ctx),
    ]) {
      expect(r.status).toBe(401);
    }
    for (const m of services()) expect(m).not.toHaveBeenCalled();
  });

  it("PUT 400 invalid_request for invalid JSON and a wrong body", async () => {
    fakeAuth(["simap:admin"]);
    withPool();
    for (const body of [
      "{",
      [BODY],
      {},
      { enabled: "yes" },
      { ...BODY, extra: 1 },
      { ...BODY, available: true },
    ]) {
      const r = await PUT(req("PUT", body), ctx);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(saveTugSettings).not.toHaveBeenCalled();
  });

  it("PUT 409 with the service's code", async () => {
    fakeAuth(["simap:admin"]);
    withPool();
    for (const code of ["not_allowed", "points_off"] as const) {
      vi.mocked(saveTugSettings).mockResolvedValue({ ok: false, code });
      const r = await PUT(req("PUT", BODY), ctx);
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: { code } });
    }
    expect(readTugSettingsView).not.toHaveBeenCalled();
  });

  it("PUT success saves with four arguments (never `available`) and returns the view", async () => {
    fakeAuth(["simap:admin"]);
    const pool = {};
    withPool(pool);
    vi.mocked(saveTugSettings).mockResolvedValue({ ok: true });
    vi.mocked(readTugSettingsView).mockResolvedValue({ marker: 2 } as never);
    const r = await PUT(req("PUT", BODY), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ marker: 2 });
    const args = vi.mocked(saveTugSettings).mock.calls[0]!;
    expect(args).toHaveLength(4);
    expect(args[0]).toBe(pool);
    expect(args[1]).toMatchObject({ orgId: "o1" });
    expect(args.slice(2)).toEqual(["s1", true]);
    expect(vi.mocked(readTugSettingsView).mock.calls[0]![2]).toBe("admin");
  });

  it("503 unavailable without a pool (GET, and PUT after validation)", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue(null);
    for (const r of [await GET(req(), ctx), await PUT(req("PUT", BODY), ctx)]) {
      expect(r.status).toBe(503);
    }
    for (const m of services()) expect(m).not.toHaveBeenCalled();
  });
});
