import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { readPointsSettings } from "@/server/points/settings";
import { grantPoints, readGrantLimits } from "@/server/points/grants";
import { listGrantedBy, listOwnHistory, readOwnBalance } from "@/server/points/history";
import { settleDueQuietly } from "@/server/lottery/settle";
import { settleOwnBattleQuietly } from "@/server/pet-battle/settle";
import { settleOwnXidachQuietly } from "@/server/xidach/settle";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { GET as SETTINGS } from "./settings/route";
import { GET as LIMITS } from "./limits/route";
import { GET as ME } from "./me/route";
import { GET as MY_HISTORY } from "./me/history/route";
import { GET as GRANTED } from "./granted/route";
import { POST as GRANT } from "./grants/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/points/settings", () => ({ readPointsSettings: vi.fn() }));
vi.mock("@/server/points/grants", () => ({ grantPoints: vi.fn(), readGrantLimits: vi.fn() }));
vi.mock("@/server/lottery/settle", () => ({ settleDueQuietly: vi.fn() }));
vi.mock("@/server/pet-battle/settle", () => ({ settleOwnBattleQuietly: vi.fn() }));
vi.mock("@/server/xidach/settle", () => ({ settleOwnXidachQuietly: vi.fn() }));
vi.mock("@/server/points/history", () => ({
  readOwnBalance: vi.fn(),
  listOwnHistory: vi.fn(),
  listGrantedBy: vi.fn(),
}));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };
const U1 = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const U2 = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";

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
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
};
const USER = "simap:user";
const MANAGER = "simap:manager";

const req = (url: string, body?: unknown) =>
  new Request(`http://x${url}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("points routes", () => {
  it("every export goes through withAuth", () => {
    for (const h of [SETTINGS, LIMITS, ME, MY_HISTORY, GRANTED, GRANT]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("a User gets 403 forbidden on grants, limits and granted; the service mocks are not called", async () => {
    fakeAuth([USER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const rs = [
      await GRANT(
        req("/api/points/grants", { memberId: U1, amount: 5, reason: "x", requestId: U2 }),
        ctx,
      ),
      await LIMITS(req("/api/points/limits"), ctx),
      await GRANTED(req("/api/points/granted"), ctx),
    ];
    for (const r of rs) {
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    }
    expect(grantPoints).not.toHaveBeenCalled();
    expect(readGrantLimits).not.toHaveBeenCalled();
    expect(listGrantedBy).not.toHaveBeenCalled();
  });

  it("public settings: 200, no caps, no-store", async () => {
    fakeAuth([USER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(readPointsSettings).mockResolvedValue({
      enabled: false,
      checkinOn: false,
      checkinPoints: 2,
      checkinEarlyOn: true,
      checkinEarlyPoints: 5,
      deviceReturnOnTimeOn: true,
      deviceReturnOnTimePoints: 5,
      profileCompleteOn: true,
      profileCompletePoints: 5,
      checkinCutoffMinutes: 540,
      kudosPoints: 5,
      kudosWeeklyBudget: 3,
      kudosPairLimit: 2,
      managerGrantCap: 50,
      managerWeeklyBudget: 300,
      adminGrantCap: 500,
      musicUploadPrice: 1,
      musicQueuePrice: 1,
      musicSkipPrice: 2,
      eventRankingOn: false,
    });
    const r = await SETTINGS(req("/api/points/settings"), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const body = await r.json();
    expect(body.enabled).toBe(false);
    expect(body).not.toHaveProperty("managerGrantCap");
    expect(body).not.toHaveProperty("adminGrantCap");
    expect([body.musicUploadPrice, body.musicQueuePrice, body.musicSkipPrice]).toEqual([1, 1, 2]);
  });

  it("/api/points/me starts the lottery settle before readOwnBalance, also when points are off (409 points_off)", async () => {
    fakeAuth([USER]);
    const pool = {};
    vi.mocked(getPool).mockReturnValue(pool as never);
    const order: string[] = [];
    vi.mocked(settleDueQuietly).mockImplementation(() => void order.push("settle"));
    vi.mocked(readOwnBalance).mockImplementation(async () => {
      order.push("balance");
      return { ok: false, status: 409, code: "points_off" } as const;
    });
    const r = await ME(req("/api/points/me"), ctx);
    expect(r.status).toBe(409);
    expect(order).toEqual(["settle", "balance"]);
    expect(vi.mocked(settleDueQuietly).mock.calls[0]![0]).toBe(pool);
  });

  it("/api/points/me does not wait for the settle (a never-resolving settle still returns the balance)", async () => {
    fakeAuth([USER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(settleDueQuietly).mockImplementation((() => new Promise(() => {})) as never);
    vi.mocked(readOwnBalance).mockResolvedValue({ ok: true, value: { balance: 7 } } as never);
    const r = await ME(req("/api/points/me"), ctx);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ balance: 7 });
  });

  it("/api/points/me settles the own battle before the balance, also while points are off", async () => {
    fakeAuth([USER]);
    const pool = {};
    vi.mocked(getPool).mockReturnValue(pool as never);
    const order: string[] = [];
    vi.mocked(settleOwnBattleQuietly).mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
      order.push("battle");
    });
    vi.mocked(readOwnBalance).mockImplementation(async () => {
      order.push("balance");
      return { ok: false, status: 409, code: "points_off" } as const;
    });
    expect((await ME(req("/api/points/me"), ctx)).status).toBe(409);
    expect(order).toEqual(["battle", "balance"]);
    expect(vi.mocked(settleOwnBattleQuietly).mock.calls[0]).toEqual([
      pool,
      expect.objectContaining({ orgId: expect.any(String) }),
      "s1",
    ]);
  });

  it("/api/points/me: a failed battle settlement does not fail the balance; D86 skips it", async () => {
    const real = await vi.importActual<typeof import("@/server/pet-battle/settle")>(
      "@/server/pet-battle/settle",
    );
    vi.mocked(settleOwnBattleQuietly).mockImplementation(real.settleOwnBattleQuietly);
    fakeAuth([USER]);
    vi.mocked(getPool).mockReturnValue({
      query: vi.fn().mockRejectedValue(new Error("boom")),
    } as never);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(readOwnBalance).mockResolvedValue({ ok: true, value: { balance: 7 } } as never);
    const r = await ME(req("/api/points/me"), ctx);
    expect(await r.json()).toEqual({ balance: 7 });
    expect(spy).toHaveBeenCalledTimes(1);

    vi.mocked(settleOwnBattleQuietly).mockClear();
    const deps = globalThis.__simapAuth!.deps;
    deps.superAdminRole = "simap:super";
    deps.verifier = {
      verify: async () => ({
        ok: true,
        identity: {
          sub: "s9",
          email: "root@example.com",
          org: "o1",
          orgRoles: [],
          appRoles: ["simap:super"],
          orgAccess: "super_admin",
          lifetimeS: 60,
        },
      }),
    };
    expect((await ME(req("/api/points/me"), ctx)).status).toBe(200);
    expect(settleOwnBattleQuietly).not.toHaveBeenCalled();
  });

  it("/api/points/me settles the own xì dách round before the balance", async () => {
    fakeAuth([USER]);
    const pool = {};
    vi.mocked(getPool).mockReturnValue(pool as never);
    const order: string[] = [];
    vi.mocked(settleOwnXidachQuietly).mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
      order.push("xidach");
    });
    vi.mocked(readOwnBalance).mockImplementation(async () => {
      order.push("balance");
      return { ok: true, value: { balance: 7 } } as never;
    });
    expect((await ME(req("/api/points/me"), ctx)).status).toBe(200);
    expect(order).toEqual(["xidach", "balance"]);
    expect(vi.mocked(settleOwnXidachQuietly).mock.calls[0]).toEqual([
      pool,
      expect.objectContaining({ orgId: "o1" }),
      "s1",
    ]);
  });

  it("/api/points/me: a failed xì dách settlement does not fail the balance; D86 skips it", async () => {
    const real =
      await vi.importActual<typeof import("@/server/xidach/settle")>("@/server/xidach/settle");
    vi.mocked(settleOwnXidachQuietly).mockImplementation(real.settleOwnXidachQuietly);
    fakeAuth([USER]);
    vi.mocked(getPool).mockReturnValue({
      query: vi.fn().mockRejectedValue(new Error("boom")),
    } as never);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(readOwnBalance).mockResolvedValue({ ok: true, value: { balance: 7 } } as never);
    const r = await ME(req("/api/points/me"), ctx);
    expect(await r.json()).toEqual({ balance: 7 });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();

    vi.mocked(settleOwnXidachQuietly).mockClear();
    const deps = globalThis.__simapAuth!.deps;
    deps.superAdminRole = "simap:super";
    deps.verifier = {
      verify: async () => ({
        ok: true,
        identity: {
          sub: "s9",
          email: "root@example.com",
          org: "o1",
          orgRoles: [],
          appRoles: ["simap:super"],
          orgAccess: "super_admin",
          lifetimeS: 60,
        },
      }),
    };
    expect((await ME(req("/api/points/me"), ctx)).status).toBe(200);
    expect(settleOwnXidachQuietly).not.toHaveBeenCalled();
  });

  it("points_off maps to 409 on every read and the limits", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const off = { ok: false, status: 409, code: "points_off" } as const;
    vi.mocked(readOwnBalance).mockResolvedValue(off);
    vi.mocked(listOwnHistory).mockResolvedValue(off);
    vi.mocked(listGrantedBy).mockResolvedValue(off);
    vi.mocked(readGrantLimits).mockResolvedValue(off);
    vi.mocked(grantPoints).mockResolvedValue(off);
    const rs = [
      await ME(req("/api/points/me"), ctx),
      await MY_HISTORY(req("/api/points/me/history"), ctx),
      await GRANTED(req("/api/points/granted"), ctx),
      await LIMITS(req("/api/points/limits"), ctx),
      await GRANT(
        req("/api/points/grants", { memberId: U1, amount: 5, reason: "x", requestId: U2 }),
        ctx,
      ),
    ];
    for (const r of rs) {
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: { code: "points_off" } });
    }
  });

  it("list queries: bad limit, before or memberId -> 400; the caller's verified sub is passed", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const r of [
      await MY_HISTORY(req("/api/points/me/history?limit=0"), ctx),
      await MY_HISTORY(req("/api/points/me/history?before=x"), ctx),
      await GRANTED(req("/api/points/granted?memberId=x"), ctx),
    ]) {
      expect(r.status).toBe(400);
    }
    vi.mocked(listGrantedBy).mockResolvedValue({
      ok: true,
      value: { items: [], nextCursor: null },
    });
    const r = await GRANTED(req(`/api/points/granted?memberId=${U1}`), ctx);
    expect(r.status).toBe(200);
    expect(listGrantedBy).toHaveBeenCalledWith({}, expect.anything(), "s1", {
      limit: 20,
      before: null,
      memberId: U1,
    });
  });

  it("grant: bad JSON and unknown key -> 400; validator 422 codes; 201 vs replay 200; no service call on invalid input", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const good = { memberId: U1, amount: 5, reason: "Great", requestId: U2 };
    expect((await GRANT(req("/api/points/grants", "{nope"), ctx)).status).toBe(400);
    expect((await GRANT(req("/api/points/grants", { ...good, extra: 1 }), ctx)).status).toBe(400);
    const a = await GRANT(req("/api/points/grants", { ...good, amount: 0 }), ctx);
    expect([a.status, await a.json()]).toEqual([422, { error: { code: "invalid_points" } }]);
    const b = await GRANT(req("/api/points/grants", { ...good, reason: " " }), ctx);
    expect([b.status, await b.json()]).toEqual([422, { error: { code: "invalid_reason" } }]);
    expect(grantPoints).not.toHaveBeenCalled();
    const entry = { id: "e1" } as never;
    vi.mocked(grantPoints).mockResolvedValueOnce({ ok: true, status: 201, entry });
    vi.mocked(grantPoints).mockResolvedValueOnce({ ok: true, status: 200, entry });
    const first = await GRANT(req("/api/points/grants", good), ctx);
    const again = await GRANT(req("/api/points/grants", good), ctx);
    expect([first.status, again.status]).toEqual([201, 200]);
    expect(await first.json()).toEqual(await again.json());
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect(grantPoints).toHaveBeenCalledWith(
      {},
      expect.anything(),
      { sub: "s1", tier: "manager" },
      good,
    );
  });

  it("grant_limit body has code, limit, cap and remaining; domain refusals keep their status", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const body = { memberId: U1, amount: 5, reason: "Great", requestId: U2 };
    vi.mocked(grantPoints).mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "weekly",
      cap: 300,
      remaining: 10,
    });
    const r = await GRANT(req("/api/points/grants", body), ctx);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({
      error: { code: "grant_limit", limit: "weekly", cap: 300, remaining: 10 },
    });
    vi.mocked(grantPoints).mockResolvedValueOnce({ ok: false, status: 422, code: "self_grant" });
    const s = await GRANT(req("/api/points/grants", body), ctx);
    expect([s.status, await s.json()]).toEqual([422, { error: { code: "self_grant" } }]);
    vi.mocked(grantPoints).mockResolvedValueOnce({ ok: false, status: 404, code: "not_found" });
    expect((await GRANT(req("/api/points/grants", body), ctx)).status).toBe(404);
  });

  it("limits body carries weeklyBudget and the deprecated monthlyBudget alias", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const value = {
      perGrantCap: 50,
      weeklyBudget: 300,
      monthlyBudget: 300,
      used: 5,
      remaining: 295,
    };
    vi.mocked(readGrantLimits).mockResolvedValue({ ok: true, value });
    const r = await LIMITS(req("/api/points/limits"), ctx);
    expect([r.status, await r.json()]).toEqual([200, value]);
  });
});
