import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({ createSeatSet: vi.fn(), updateSeatSet: vi.fn() }));
vi.mock("@/server/seat-sets/edit", () => svc);
const list = vi.hoisted(() => ({ listSeatSets: vi.fn() }));
vi.mock("@/server/seat-sets/seat-sets", () => list);
const pool = vi.hoisted(() => ({ getPool: vi.fn(() => ({})) }));
vi.mock("@/server/db/pool", () => pool);

import * as collection from "./route";
import * as item from "./[id]/route";

const ISSUER = "https://api.mmlabs.online";
const SA_KEY = "simap:super-admin";
const ID = "33333333-3333-4333-8333-333333333333";
const idRoute = { params: Promise.resolve({ id: ID }) };
const noParams = { params: Promise.resolve({}) };

const fakeAuth = (orgRoles: string[], superAdmin = false) => {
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
      accessAudit: async () => {},
    },
  };
};

const req = (method: string, body?: unknown, auth = true) =>
  new Request("http://x/api/seat-sets", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: "Bearer t" } : {}),
    },
  });
const dto = { id: ID, name: "Open", mode: "desk" };
const valid = { name: " Open ", mode: "desk", deskKey: "desk.single" };

beforeEach(() => {
  for (const f of [...Object.values(svc), list.listSeatSets]) f.mockReset();
  pool.getPool.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("seat-sets routes", () => {
  it("GET as simap:user -> 200 {sets}, no-store", async () => {
    fakeAuth(["simap:user"]);
    list.listSeatSets.mockResolvedValue({ ok: true, value: { sets: [dto] } });
    const r = await collection.GET(req("GET"), noParams);
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual({ sets: [dto] });
  });

  it("POST and PATCH as simap:user -> 403 forbidden; service not called", async () => {
    fakeAuth(["simap:user"]);
    const rs = [
      await collection.POST(req("POST", valid), noParams),
      await item.PATCH(req("PATCH", { name: "x" }), idRoute),
    ];
    expect(rs.map((r) => r.status)).toEqual([403, 403]);
    expect((await rs[0]!.json()).error.code).toBe("forbidden");
    for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
  });

  it("POST and PATCH without a token -> 401; service not called", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    const rs = [
      await collection.POST(req("POST", valid, false), noParams),
      await item.PATCH(req("PATCH", { name: "x" }, false), idRoute),
    ];
    expect(rs.map((r) => r.status)).toEqual([401, 401]);
    for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
  });

  it("admin POST -> 201 and PATCH -> 200; service gets scope, sub, validated value", async () => {
    fakeAuth(["simap:admin"]);
    svc.createSeatSet.mockResolvedValue({ ok: true, value: dto });
    svc.updateSeatSet.mockResolvedValue({ ok: true, value: dto });
    const a = await collection.POST(req("POST", valid), noParams);
    const b = await item.PATCH(req("PATCH", { name: " X " }), idRoute);
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(a.headers.get("Cache-Control")).toBe("no-store");
    expect(await b.json()).toEqual(dto);
    expect(svc.createSeatSet.mock.calls[0]!.slice(2)).toEqual([
      "s1",
      { name: "Open", mode: "desk", deskKey: "desk.single", chairKey: null, hidden: false },
    ]);
    expect(svc.updateSeatSet.mock.calls[0]!.slice(2)).toEqual(["s1", ID, { name: "X" }]);
  });

  it("super_admin grant -> POST 201 and PATCH 200", async () => {
    fakeAuth([], true);
    svc.createSeatSet.mockResolvedValue({ ok: true, value: dto });
    svc.updateSeatSet.mockResolvedValue({ ok: true, value: dto });
    expect((await collection.POST(req("POST", valid), noParams)).status).toBe(201);
    expect((await item.PATCH(req("PATCH", { hidden: true }), idRoute)).status).toBe(200);
  });

  it("non-uuid id -> 404 before the pool and body; bad body -> 400; no pool -> 503", async () => {
    fakeAuth(["simap:admin"]);
    const bad = { params: Promise.resolve({ id: "nope" }) };
    expect((await item.PATCH(req("PATCH", { name: "x" }), bad)).status).toBe(404);
    expect(pool.getPool).not.toHaveBeenCalled();
    expect((await item.PATCH(req("PATCH", {}), idRoute)).status).toBe(400);
    expect((await item.PATCH(req("PATCH", { isDefault: true }), idRoute)).status).toBe(400);
    expect((await collection.POST(req("POST", { name: "x" }), noParams)).status).toBe(400);
    const badJson = new Request("http://x/api/seat-sets", {
      method: "POST",
      body: "{",
      headers: { "content-type": "application/json", authorization: "Bearer t" },
    });
    expect((await collection.POST(badJson, noParams)).status).toBe(400);
    for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
    pool.getPool.mockReturnValueOnce(null as never);
    expect((await item.PATCH(req("PATCH", { name: "x" }), idRoute)).status).toBe(503);
  });

  it("service refusals map to status and code; item_in_use body carries rooms", async () => {
    fakeAuth(["simap:admin"]);
    svc.updateSeatSet.mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "item_in_use",
      rooms: 2,
    });
    const a = await item.PATCH(req("PATCH", { mode: "chair" }), idRoute);
    expect([a.status, await a.json()]).toEqual([409, { error: { code: "item_in_use", rooms: 2 } }]);
    expect(a.headers.get("Cache-Control")).toBe("no-store");
    svc.createSeatSet.mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "seat_set_name_taken",
    });
    const b = await collection.POST(req("POST", valid), noParams);
    expect([b.status, await b.json()]).toEqual([409, { error: { code: "seat_set_name_taken" } }]);
  });

  it("no DELETE export in either route module", () => {
    expect("DELETE" in collection).toBe(false);
    expect("DELETE" in item).toBe(false);
    for (const f of ["route.ts", "[id]/route.ts"]) {
      expect(readFileSync(new URL(f, import.meta.url), "utf8")).not.toMatch(/export .*DELETE/);
    }
  });
});
