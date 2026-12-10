import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({ updateWardrobeItem: vi.fn(), reorderWardrobeItems: vi.fn() }));
vi.mock("@/server/wardrobe/edit", () => svc);
const list = vi.hoisted(() => ({ listWardrobeItems: vi.fn() }));
vi.mock("@/server/wardrobe/wardrobe", () => list);
const pool = vi.hoisted(() => ({ getPool: vi.fn(() => ({})) }));
vi.mock("@/server/db/pool", () => pool);

import * as root from "./route";
import * as item from "./[id]/route";
import * as order from "./order/route";

const ISSUER = "https://api.mmlabs.online";
const SA_KEY = "simap:super-admin";
const ID = "33333333-3333-4333-8333-333333333333";
const idRoute = { params: Promise.resolve({ id: ID }) };
const noParams = { params: Promise.resolve({}) };

const fakeAuth = (orgRoles: string[], superAdmin = false, gate = "active") => {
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
      memberGate: async () => gate,
      log: () => {},
      superAdminRole: SA_KEY,
      accessAudit: async () => {},
    },
  } as never;
};

const req = (method: string, body?: unknown, auth = true) =>
  new Request("http://x/api/wardrobe-items", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: "Bearer t" } : {}),
    },
  });

const UUIDS = [ID, "44444444-4444-4444-8444-444444444444"];
const writes = (auth = true) => [
  () => item.PATCH(req("PATCH", { name: "x" }, auth), idRoute),
  () => order.PUT(req("PUT", { slot: "face", ids: UUIDS }, auth), noParams),
];
const notCalled = () => {
  for (const f of [...Object.values(svc), list.listWardrobeItems]) expect(f).not.toHaveBeenCalled();
  expect(pool.getPool).not.toHaveBeenCalled();
};

beforeEach(() => {
  for (const f of [...Object.values(svc), list.listWardrobeItems]) f.mockReset();
  pool.getPool.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("wardrobe-items routes", () => {
  it("GET as simap:user -> 200 dto, no-store", async () => {
    fakeAuth(["simap:user"]);
    const dto = { items: { top: [], outfit: [], headwear: [], face: [] } };
    list.listWardrobeItems.mockResolvedValue(dto);
    const r = await root.GET(req("GET"), noParams);
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual(dto);
  });

  it("every write as simap:user and simap:manager -> 403 forbidden; nothing called", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      for (const w of writes()) {
        const r = await w();
        expect(r.status).toBe(403);
        expect((await r.json()).error.code).toBe("forbidden");
      }
    }
    notCalled();
  });

  it("no token -> 401; deactivated member -> 403; nothing called", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    for (const w of writes(false)) expect((await w()).status).toBe(401);
    expect((await root.GET(req("GET", undefined, false), noParams)).status).toBe(401);
    fakeAuth(["simap:admin"], false, "deactivated");
    for (const w of writes()) {
      const r = await w();
      expect([r.status, (await r.json()).error.code]).toEqual([403, "member_deactivated"]);
    }
    notCalled();
  });

  it("super_admin grant: a write reaches the service with the token org scope", async () => {
    fakeAuth([], true);
    svc.updateWardrobeItem.mockResolvedValue({ ok: true, value: {} });
    const r = await item.PATCH(req("PATCH", { hidden: true }), idRoute);
    expect(r.status).toBe(200);
    const [, scope, sub, id, value] = svc.updateWardrobeItem.mock.calls[0]!;
    expect([(scope as { orgId: string }).orgId, sub, id, value]).toEqual([
      "o1",
      "s1",
      ID,
      { hidden: true },
    ]);
  });

  it("admin PATCH {price: 250} and {price: null} -> 200, service gets the value", async () => {
    fakeAuth(["simap:admin"]);
    svc.updateWardrobeItem.mockResolvedValue({ ok: true, value: {} });
    for (const price of [250, null]) {
      expect((await item.PATCH(req("PATCH", { price }), idRoute)).status).toBe(200);
    }
    expect(svc.updateWardrobeItem.mock.calls.map((c) => c[4])).toEqual([
      { price: 250 },
      { price: null },
    ]);
  });

  it("PATCH {price} as simap:user and simap:manager -> 403 forbidden from the wrapper; nothing called", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      const r = await item.PATCH(req("PATCH", { price: 5 }), idRoute);
      expect([r.status, (await r.json()).error.code]).toEqual([403, "forbidden"]);
    }
    notCalled();
  });

  it('admin PATCH {price: 0} -> 422, {price: "5"} -> 400; service not called', async () => {
    fakeAuth(["simap:admin"]);
    const a = await item.PATCH(req("PATCH", { price: 0 }), idRoute);
    expect([a.status, (await a.json()).error.code]).toEqual([422, "invalid_option"]);
    const b = await item.PATCH(req("PATCH", { price: "5" }), idRoute);
    expect([b.status, (await b.json()).error.code]).toEqual([400, "invalid_request"]);
    expect(svc.updateWardrobeItem).not.toHaveBeenCalled();
  });

  it("bad body -> 400 invalid_request; service not called", async () => {
    fakeAuth(["simap:admin"]);
    const badJson = new Request("http://x/api/wardrobe-items", {
      method: "PATCH",
      body: "{",
      headers: { "content-type": "application/json", authorization: "Bearer t" },
    });
    for (const r of [
      await item.PATCH(badJson, idRoute),
      await item.PATCH(req("PATCH", { orgId: "o2", name: "x" }), idRoute),
      await item.PATCH(req("PATCH", { name: 1 }), idRoute),
      await order.PUT(req("PUT", { slot: "face", ids: UUIDS, orgId: "o2" }), noParams),
      await order.PUT(req("PUT", { ids: UUIDS }), noParams),
    ]) {
      expect([r.status, (await r.json()).error.code]).toEqual([400, "invalid_request"]);
    }
    for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
  });

  it("validator field refusals -> 422; non-uuid [id] -> 404 before getPool", async () => {
    fakeAuth(["simap:admin"]);
    const a = await item.PATCH(req("PATCH", { name: "  " }), idRoute);
    const b = await order.PUT(req("PUT", { slot: "face", ids: ["x"] }), noParams);
    const c = await order.PUT(req("PUT", { slot: "hat", ids: UUIDS }), noParams);
    expect([a.status, (await a.json()).error.code]).toEqual([422, "invalid_option"]);
    expect([b.status, (await b.json()).error.code]).toEqual([422, "invalid_order"]);
    expect([c.status, (await c.json()).error.code]).toEqual([422, "invalid_option"]);
    pool.getPool.mockClear();
    const bad = { params: Promise.resolve({ id: "nope" }) };
    expect((await item.PATCH(req("PATCH", { name: "x" }), bad)).status).toBe(404);
    expect(pool.getPool).not.toHaveBeenCalled();
  });

  it("service refusals map to status and code; PATCH and PUT -> 200 no-store", async () => {
    fakeAuth(["simap:admin"]);
    for (const [status, code] of [
      [404, "not_found"],
      [422, "invalid_option"],
      [422, "invalid_order"],
    ] as const) {
      svc.updateWardrobeItem.mockResolvedValueOnce({ ok: false, status, code });
      const r = await item.PATCH(req("PATCH", { hidden: true }), idRoute);
      expect([r.status, (await r.json()).error.code]).toEqual([status, code]);
      expect(r.headers.get("Cache-Control")).toBe("no-store");
    }
    svc.updateWardrobeItem.mockResolvedValue({ ok: true, value: { id: ID } });
    svc.reorderWardrobeItems.mockResolvedValue({ ok: true, value: [] });
    const rs = [];
    for (const w of writes()) rs.push(await w());
    expect(rs.map((r) => r.status)).toEqual([200, 200]);
    for (const r of rs) expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await rs[1]!.json()).toEqual({ items: [] });
  });

  it("getPool null -> 503 unavailable on every route", async () => {
    fakeAuth(["simap:admin"]);
    for (const f of [() => root.GET(req("GET"), noParams), ...writes()]) {
      pool.getPool.mockReturnValueOnce(null as never);
      const r = await f();
      expect([r.status, (await r.json()).error.code]).toEqual([503, "unavailable"]);
    }
  });
});
