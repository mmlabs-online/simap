import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { readPetBattleView, savePetBattleSettings } from "@/server/pet-battle/settings";
import { settleBattlesQuietly } from "@/server/pet-battle/settle";
import { GET, PUT } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/pet-battle/settings", () => ({
  readPetBattleView: vi.fn(),
  savePetBattleSettings: vi.fn(),
}));
vi.mock("@/server/pet-battle/settle", () => ({ settleBattlesQuietly: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };
const BODY = { enabled: true, maxStake: 20, dailyStakeCap: 50 };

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
  new Request("http://x/api/pet-battles/settings", {
    method,
    headers: { ...(auth ? { authorization: "Bearer t" } : {}), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

const services = () => [readPetBattleView, savePetBattleSettings];
const withPool = (pool: unknown = {}) => vi.mocked(getPool).mockReturnValue(pool as never);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/pet-battles/settings", () => {
  it("every export goes through withAuth", () => {
    for (const h of [GET, PUT]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("any member reads: a User gets 200 with no-store", async () => {
    fakeAuth(["simap:user"]);
    withPool();
    vi.mocked(readPetBattleView).mockResolvedValue({ marker: 1 } as never);
    const r = await GET(req(), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ marker: 1 });
    expect(vi.mocked(readPetBattleView).mock.calls[0]![2]).toBe("user");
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

  it("PUT 400 invalid_request for invalid JSON, a non-object, a missing and an extra key", async () => {
    fakeAuth(["simap:admin"]);
    withPool();
    for (const body of ["{", [BODY], { enabled: true, maxStake: 20 }, { ...BODY, extra: 1 }]) {
      const r = await PUT(req("PUT", body), ctx);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(savePetBattleSettings).not.toHaveBeenCalled();
  });

  it("PUT 422 invalid_settings with the field", async () => {
    fakeAuth(["simap:admin"]);
    withPool();
    for (const [over, field] of [
      [{ enabled: "yes" }, "enabled"],
      [{ maxStake: 1001 }, "maxStake"],
      [{ dailyStakeCap: 10001 }, "dailyStakeCap"],
      [{ dailyStakeCap: 19 }, "dailyStakeCap"],
    ] as const) {
      const r = await PUT(req("PUT", { ...BODY, ...over }), ctx);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "invalid_settings", field } });
    }
    expect(savePetBattleSettings).not.toHaveBeenCalled();
  });

  it("PUT 409 points_off when the service refuses", async () => {
    fakeAuth(["simap:admin"]);
    withPool();
    vi.mocked(savePetBattleSettings).mockResolvedValue({ ok: false, code: "points_off" });
    const r = await PUT(req("PUT", BODY), ctx);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "points_off" } });
    expect(readPetBattleView).not.toHaveBeenCalled();
  });

  it("PUT success passes ctx.scope and ctx.sub and returns the view, no-store", async () => {
    fakeAuth(["simap:admin"]);
    const pool = {};
    withPool(pool);
    vi.mocked(savePetBattleSettings).mockResolvedValue({ ok: true });
    vi.mocked(readPetBattleView).mockResolvedValue({ marker: 2 } as never);
    const r = await PUT(req("PUT", BODY), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ marker: 2 });
    const [p, scope, sub, value] = vi.mocked(savePetBattleSettings).mock.calls[0]!;
    expect(p).toBe(pool);
    expect(scope).toMatchObject({ orgId: "o1" });
    expect(sub).toBe("s1");
    expect(value).toEqual(BODY);
    expect(vi.mocked(readPetBattleView).mock.calls[0]![2]).toBe("admin");
  });

  it("settles first, GET without waiting on locked matches, PUT waiting", async () => {
    fakeAuth(["simap:admin"]);
    const pool = {};
    withPool(pool);
    const order: string[] = [];
    vi.mocked(settleBattlesQuietly).mockImplementation(async (_p, _s, mode) => {
      order.push(`settle:${mode}`);
    });
    vi.mocked(readPetBattleView).mockImplementation(async () => {
      order.push("read");
      return {} as never;
    });
    vi.mocked(savePetBattleSettings).mockImplementation(async () => {
      order.push("save");
      return { ok: true };
    });
    await GET(req(), ctx);
    await PUT(req("PUT", BODY), ctx);
    expect(order).toEqual(["settle:skip", "read", "settle:wait", "save", "read"]);
  });

  it("still answers when settlement fails", async () => {
    const real = await vi.importActual<typeof import("@/server/pet-battle/settle")>(
      "@/server/pet-battle/settle",
    );
    vi.mocked(settleBattlesQuietly).mockImplementation(real.settleBattlesQuietly);
    fakeAuth(["simap:admin"]);
    withPool({ query: vi.fn().mockRejectedValue(new Error("boom")) });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(readPetBattleView).mockResolvedValue({ marker: 3 } as never);
    const r = await GET(req(), ctx);
    expect(r.status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(1);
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
