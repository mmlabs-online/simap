import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";

const getPool = vi.fn<() => unknown>(() => ({}));
const bulkGrantPoints = vi.fn();
const readBulkGrantPreview = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/points/bulk-grants", () => ({
  bulkGrantPoints: (...a: unknown[]) => bulkGrantPoints(...a),
  readBulkGrantPreview: (...a: unknown[]) => readBulkGrantPreview(...a),
}));

const { POST, GET } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const SUB = "11111111-1111-4111-8111-111111111111";
const M1 = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const RID = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const SA_KEY = "simap:super-admin";

type Who = "user" | "manager" | "admin" | "super";
const fakeAuth = (who: Who) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  const identity =
    who === "super"
      ? {
          sub: SUB,
          email: "a@example.com",
          org: "o1",
          orgRoles: [],
          appRoles: [SA_KEY],
          orgAccess: "super_admin",
          lifetimeS: 3600,
        }
      : { sub: SUB, email: "a@example.com", org: "o1", orgRoles: [`simap:${who}`] };
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: { verify: async () => ({ ok: true, identity }) },
      memberGate: async () => "active",
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit: async () => {},
    },
  } as never;
};

const post = (body: unknown, type = "application/json") =>
  POST(
    new Request("http://x/api/points/grants/bulk", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { authorization: "Bearer t", "content-type": type },
    }),
    { params: Promise.resolve({}) },
  );
const get = () =>
  GET(new Request("http://x/api/points/grants/bulk", { headers: { authorization: "Bearer t" } }), {
    params: Promise.resolve({}),
  });
const good = { memberIds: [M1], amount: 5, reason: "Thanks", requestId: RID };

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  bulkGrantPoints.mockReset();
  readBulkGrantPreview.mockReset();
  fakeAuth("admin");
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("bulk grant route", () => {
  it("every export goes through withAuth", () => {
    for (const h of [POST, GET]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("Manager and User get 422 not_allowed on POST and GET; getPool and the service not called", async () => {
    for (const who of ["manager", "user"] as const) {
      fakeAuth(who);
      for (const r of [await post(good), await get()]) {
        expect(r.status).toBe(422);
        expect(await r.json()).toEqual({ error: { code: "not_allowed" } });
      }
    }
    expect(getPool).not.toHaveBeenCalled();
    expect(bulkGrantPoints).not.toHaveBeenCalled();
    expect(readBulkGrantPreview).not.toHaveBeenCalled();
  });

  it("Admin and super-admin reach the service with ctx.sub and the validated input", async () => {
    bulkGrantPoints.mockResolvedValue({ ok: true, value: { granted: 1, skipped: [] } });
    for (const who of ["admin", "super"] as const) {
      fakeAuth(who);
      const r = await post({ all: true, amount: 5, reason: " Thanks ", requestId: RID });
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ granted: 1, skipped: [] });
      expect(bulkGrantPoints).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.anything(),
        { sub: SUB },
        { target: { kind: "all" }, amount: 5, reason: "Thanks", requestId: RID },
      );
    }
  });

  it("invalid JSON / wrong content type -> 400; 1,001 ids -> 422 bulk_too_many; bad reason -> 422 invalid_reason; service not called", async () => {
    for (const r of [await post("{nope"), await post(good, "text/plain"), await post({})]) {
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    const many = Array.from(
      { length: 1001 },
      (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    );
    const tooMany = await post({ ...good, memberIds: many });
    expect(tooMany.status).toBe(422);
    expect(await tooMany.json()).toEqual({ error: { code: "bulk_too_many" } });
    const reason = await post({ ...good, reason: "" });
    expect(reason.status).toBe(422);
    expect(await reason.json()).toEqual({ error: { code: "invalid_reason" } });
    expect(bulkGrantPoints).not.toHaveBeenCalled();
  });

  it("service results map to 200 report, 409 points_off, 422 grant_limit {limit, cap, remaining}", async () => {
    const report = { granted: 2, skipped: [{ id: M1, code: "inactive" }] };
    bulkGrantPoints.mockResolvedValueOnce({ ok: true, value: report });
    expect(await (await post(good)).json()).toEqual(report);
    bulkGrantPoints.mockResolvedValueOnce({ ok: false, status: 409, code: "points_off" });
    const off = await post(good);
    expect(off.status).toBe(409);
    expect(await off.json()).toEqual({ error: { code: "points_off" } });
    bulkGrantPoints.mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "per_grant",
      cap: 500,
      remaining: null,
    });
    const lim = await post(good);
    expect(lim.status).toBe(422);
    expect(await lim.json()).toEqual({
      error: { code: "grant_limit", limit: "per_grant", cap: 500, remaining: null },
    });
  });

  it("no pool -> 503 after validation", async () => {
    getPool.mockImplementation(() => null);
    expect((await post(good)).status).toBe(503);
    expect((await get()).status).toBe(503);
  });

  it("GET returns {recipients, ownMemberId}; points_off -> 409", async () => {
    readBulkGrantPreview.mockResolvedValueOnce({
      ok: true,
      value: { recipients: 7, ownMemberId: M1 },
    });
    const r = await get();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ recipients: 7, ownMemberId: M1 });
    readBulkGrantPreview.mockResolvedValueOnce({ ok: false, status: 409, code: "points_off" });
    expect((await get()).status).toBe(409);
  });
});
