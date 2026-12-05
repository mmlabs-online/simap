import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({
  createColour: vi.fn(),
  updateColour: vi.fn(),
  updateHairStyle: vi.fn(),
  reorderColours: vi.fn(),
  reorderHairStyles: vi.fn(),
}));
vi.mock("@/server/character-options/edit", () => svc);
const list = vi.hoisted(() => ({ listCharacterOptions: vi.fn() }));
vi.mock("@/server/character-options/character-options", () => list);
const pool = vi.hoisted(() => ({ getPool: vi.fn(() => ({})) }));
vi.mock("@/server/db/pool", () => pool);

import * as root from "./route";
import * as colours from "./colours/route";
import * as colour from "./colours/[id]/route";
import * as coloursOrder from "./colours/order/route";
import * as style from "./hair-styles/[id]/route";
import * as stylesOrder from "./hair-styles/order/route";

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
  new Request("http://x/api/character-options", {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: "Bearer t" } : {}),
    },
  });

const UUIDS = [ID, "44444444-4444-4444-8444-444444444444"];
const writes = (auth = true) => [
  () => colours.POST(req("POST", { kind: "skin", name: "x", hex: "#ffffff" }, auth), noParams),
  () => colour.PATCH(req("PATCH", { name: "x" }, auth), idRoute),
  () => coloursOrder.PUT(req("PUT", { kind: "skin", ids: UUIDS }, auth), noParams),
  () => style.PATCH(req("PATCH", { name: "x" }, auth), idRoute),
  () => stylesOrder.PUT(req("PUT", { ids: UUIDS }, auth), noParams),
];
const notCalled = () => {
  for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
  expect(pool.getPool).not.toHaveBeenCalled();
};

beforeEach(() => {
  for (const f of [...Object.values(svc), list.listCharacterOptions]) f.mockReset();
  pool.getPool.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("character-options routes", () => {
  it("GET as simap:user -> 200 dto, no-store", async () => {
    fakeAuth(["simap:user"]);
    const dto = { colours: { skin: [] }, hairStyles: [] };
    list.listCharacterOptions.mockResolvedValue(dto);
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
    svc.updateColour.mockResolvedValue({ ok: true, value: {} });
    const r = await colour.PATCH(req("PATCH", { hidden: true }), idRoute);
    expect(r.status).toBe(200);
    const [, scope, sub, id, value] = svc.updateColour.mock.calls[0]!;
    expect([(scope as { orgId: string }).orgId, sub, id, value]).toEqual([
      "o1",
      "s1",
      ID,
      { hidden: true },
    ]);
  });

  it("bad body -> 400 invalid_request; service not called", async () => {
    fakeAuth(["simap:admin"]);
    const badJson = new Request("http://x/api/character-options", {
      method: "POST",
      body: "{",
      headers: { "content-type": "application/json", authorization: "Bearer t" },
    });
    const notJson = new Request("http://x/api/character-options", {
      method: "POST",
      body: "x",
      headers: { "content-type": "text/plain", authorization: "Bearer t" },
    });
    for (const r of [
      await colours.POST(badJson, noParams),
      await colours.POST(notJson, noParams),
      await colours.POST(
        req("POST", { kind: "skin", name: "x", hex: "#ffffff", hidden: true }),
        noParams,
      ),
      await colour.PATCH(req("PATCH", { hex: "#ffffff" }), idRoute),
      await stylesOrder.PUT(req("PUT", { ids: UUIDS, kind: "skin" }), noParams),
    ]) {
      expect([r.status, (await r.json()).error.code]).toEqual([400, "invalid_request"]);
    }
    for (const f of Object.values(svc)) expect(f).not.toHaveBeenCalled();
  });

  it("validator field refusals -> 422", async () => {
    fakeAuth(["simap:admin"]);
    const a = await colours.POST(req("POST", { kind: "skin", name: "x", hex: "#fff" }), noParams);
    const b = await coloursOrder.PUT(req("PUT", { kind: "skin", ids: ["x"] }), noParams);
    expect([a.status, (await a.json()).error.code]).toEqual([422, "invalid_option"]);
    expect([b.status, (await b.json()).error.code]).toEqual([422, "invalid_order"]);
  });

  it("non-uuid [id] -> 404 not_found before getPool", async () => {
    fakeAuth(["simap:admin"]);
    const bad = { params: Promise.resolve({ id: "nope" }) };
    expect((await colour.PATCH(req("PATCH", { name: "x" }), bad)).status).toBe(404);
    expect((await style.PATCH(req("PATCH", { name: "x" }), bad)).status).toBe(404);
    expect(pool.getPool).not.toHaveBeenCalled();
  });

  it("service refusals map to their status and code", async () => {
    fakeAuth(["simap:admin"]);
    const cases = [
      [404, "not_found"],
      [409, "last_option"],
      [409, "option_name_taken"],
      [409, "option_limit"],
      [422, "invalid_option"],
      [422, "invalid_order"],
    ] as const;
    for (const [status, code] of cases) {
      svc.updateColour.mockResolvedValueOnce({ ok: false, status, code });
      const r = await colour.PATCH(req("PATCH", { hidden: true }), idRoute);
      expect([r.status, (await r.json()).error.code]).toEqual([status, code]);
      expect(r.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("POST -> 201; PATCH and PUT -> 200; all no-store", async () => {
    fakeAuth(["simap:admin"]);
    svc.createColour.mockResolvedValue({ ok: true, value: { id: ID } });
    svc.updateColour.mockResolvedValue({ ok: true, value: { id: ID } });
    svc.updateHairStyle.mockResolvedValue({ ok: true, value: { id: ID } });
    svc.reorderColours.mockResolvedValue({ ok: true, value: [] });
    svc.reorderHairStyles.mockResolvedValue({ ok: true, value: [] });
    const rs = [];
    for (const w of writes()) rs.push(await w());
    expect(rs.map((r) => r.status)).toEqual([201, 200, 200, 200, 200]);
    for (const r of rs) expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await rs[2]!.json()).toEqual({ colours: [] });
    expect(await rs[4]!.json()).toEqual({ hairStyles: [] });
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
