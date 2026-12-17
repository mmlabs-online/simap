import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { readLotteryAdmin, saveLotterySettings } from "@/server/lottery/admin-settings";
import { logSettleFailure, settleDue } from "@/server/lottery/settle";
import { GET, PUT } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/lottery/admin-settings", () => ({
  readLotteryAdmin: vi.fn(),
  saveLotterySettings: vi.fn(),
}));
vi.mock("@/server/lottery/settle", () => ({ settleDue: vi.fn(), logSettleFailure: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };
const BODY = {
  enabled: true,
  intervalMinutes: 240,
  ticketPrice: 10,
  startingJackpot: 1000,
  showWinnerNames: true,
  twoDigitPrize: 100,
};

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
  new Request("http://x/api/lottery/settings", {
    method,
    headers: { ...(auth ? { authorization: "Bearer t" } : {}), "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

const services = () => [readLotteryAdmin, saveLotterySettings, settleDue];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("/api/lottery/settings", () => {
  it("every export goes through withAuth", () => {
    for (const h of [GET, PUT]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("Manager and User get 403 on GET and PUT before any service mock is called", async () => {
    for (const role of ["simap:manager", "simap:user"]) {
      fakeAuth([role]);
      vi.mocked(getPool).mockReturnValue({} as never);
      for (const r of [await GET(req(), ctx), await PUT(req("PUT", BODY), ctx)]) {
        expect(r.status).toBe(403);
        expect(await r.json()).toEqual({ error: { code: "forbidden" } });
      }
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

  it("PUT 400 invalid_request for invalid JSON and a bad shape; save not called", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const body of ["{", { ...BODY, ticketCap: 10 }, { ...BODY, enabled: "yes" }]) {
      const r = await PUT(req("PUT", body), ctx);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(saveLotterySettings).not.toHaveBeenCalled();
  });

  it("PUT 422 invalid_settings with the field for 1001; save not called", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const r = await PUT(req("PUT", { ...BODY, ticketPrice: 1001 }), ctx);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "invalid_settings", field: "ticketPrice" } });
    expect(saveLotterySettings).not.toHaveBeenCalled();
  });

  it("PUT 422 invalid_settings field drawInterval for 0 and 1441 minutes", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const intervalMinutes of [0, 1441]) {
      const r = await PUT(req("PUT", { ...BODY, intervalMinutes }), ctx);
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({
        error: { code: "invalid_settings", field: "drawInterval" },
      });
    }
    expect(saveLotterySettings).not.toHaveBeenCalled();
  });

  it("PUT 422 invalid_settings with the field for a prize of 10001", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const r = await PUT(req("PUT", { ...BODY, twoDigitPrize: 10001 }), ctx);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({
      error: { code: "invalid_settings", field: "twoDigitPrize" },
    });
    expect(saveLotterySettings).not.toHaveBeenCalled();
  });

  it("PUT 409 points_off when the service refuses; settleDue not called", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(saveLotterySettings).mockResolvedValue({ ok: false, code: "points_off" });
    const r = await PUT(req("PUT", BODY), ctx);
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "points_off" } });
    expect(settleDue).not.toHaveBeenCalled();
  });

  it("PUT success: save, then settleDue, then readLotteryAdmin; 200, no-store", async () => {
    fakeAuth(["simap:admin"]);
    const pool = {};
    vi.mocked(getPool).mockReturnValue(pool as never);
    const order: string[] = [];
    vi.mocked(saveLotterySettings).mockImplementation(async () => {
      order.push("save");
      return { ok: true };
    });
    vi.mocked(settleDue).mockImplementation(async () => {
      order.push("settle");
      return { settling: false };
    });
    vi.mocked(readLotteryAdmin).mockImplementation((async () => {
      order.push("read");
      return { marker: 1 };
    }) as never);
    const r = await PUT(req("PUT", BODY), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ marker: 1 });
    expect(order).toEqual(["save", "settle", "read"]);
    expect(vi.mocked(saveLotterySettings).mock.calls[0]![0]).toBe(pool);
    expect(vi.mocked(saveLotterySettings).mock.calls[0]![2]).toBe("s1");
    expect(vi.mocked(saveLotterySettings).mock.calls[0]![3]).toEqual(BODY);
    expect(vi.mocked(saveLotterySettings).mock.calls[0]![3]?.intervalMinutes).toBe(240);
  });

  it("PUT: settleDue throws after the save: logged, still 200 with the view", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(saveLotterySettings).mockResolvedValue({ ok: true });
    vi.mocked(settleDue).mockRejectedValue(new Error("boom"));
    vi.mocked(readLotteryAdmin).mockResolvedValue({ marker: 2 } as never);
    const r = await PUT(req("PUT", BODY), ctx);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ marker: 2 });
    expect(logSettleFailure).toHaveBeenCalledTimes(1);
  });

  it("GET: settleDue then readLotteryAdmin; a settleDue failure still gives 200", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(settleDue).mockRejectedValue(new Error("boom"));
    vi.mocked(readLotteryAdmin).mockResolvedValue({ marker: 3 } as never);
    const r = await GET(req(), ctx);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ marker: 3 });
    expect(logSettleFailure).toHaveBeenCalledTimes(1);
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
