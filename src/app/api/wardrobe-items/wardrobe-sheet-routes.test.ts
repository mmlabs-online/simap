import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeRgba, filledSheet, sheetPixels } from "@/test/wardrobe-sheet-fixtures";

const svc = vi.hoisted(() => ({
  createWardrobeItem: vi.fn(),
  getWardrobeSheet: vi.fn(),
  replaceWardrobeSheet: vi.fn(),
}));
vi.mock("@/server/wardrobe/sheet", async () => ({
  ...(await vi.importActual<object>("@/server/wardrobe/sheet")),
  ...svc,
}));
const pool = vi.hoisted(() => ({ getPool: vi.fn(() => ({})) }));
vi.mock("@/server/db/pool", () => pool);
vi.mock("@/server/wardrobe/wardrobe", () => ({ listWardrobeItems: vi.fn() }));

import * as root from "./route";
import * as sheet from "./[id]/sheet/route";

const ISSUER = "https://api.mmlabs.online";
const ID = "33333333-3333-4333-8333-333333333333";
const idRoute = { params: Promise.resolve({ id: ID }) };
const noParams = { params: Promise.resolve({}) };

const fakeAuth = (orgRoles: string[], gate = "active") => {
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
      memberGate: async () => gate,
      log: () => {},
      superAdminRole: "simap:super-admin",
      accessAudit: async () => {},
    },
  } as never;
};

const QUERY = "slot=top&name=Polo&licence=confirmed";
const post = (
  body: BodyInit | null,
  o: { query?: string; type?: string | null; auth?: boolean } = {},
) =>
  new Request(`http://x/api/wardrobe-items?${o.query ?? QUERY}`, {
    method: "POST",
    body,
    headers: {
      ...(o.type === null ? {} : { "content-type": o.type ?? "image/png" }),
      ...(o.auth === false ? {} : { authorization: "Bearer t" }),
    },
  });
const get = (h: Record<string, string> = {}) =>
  new Request(`http://x/api/wardrobe-items/${ID}/sheet`, {
    headers: { authorization: "Bearer t", ...h },
  });
const PET = { query: "slot=pet&name=Cat&licence=confirmed" };
const png = (...a: Parameters<typeof filledSheet>) => new Uint8Array(filledSheet(...a));
const codeOf = async (r: Response) => [r.status, (await r.json()).error.code];
const notCalled = () => {
  expect(svc.createWardrobeItem).not.toHaveBeenCalled();
  expect(pool.getPool).not.toHaveBeenCalled();
};

beforeEach(() => {
  svc.createWardrobeItem.mockReset();
  svc.getWardrobeSheet.mockReset();
  svc.replaceWardrobeSheet.mockReset();
  pool.getPool.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("POST /api/wardrobe-items", () => {
  it("requires the admin tier; no token is 401, a deactivated member 403; nothing is called", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      expect(await codeOf(await root.POST(post(png("top")), noParams))).toEqual([403, "forbidden"]);
    }
    fakeAuth(["simap:admin"], "deactivated");
    expect((await root.POST(post(png("top")), noParams)).status).toBe(403);
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    globalThis.__simapAuth = undefined;
    expect((await root.POST(post(png("top"), { auth: false }), noParams)).status).toBe(401);
    notCalled();
  });

  it("refusals are decided before getPool and the service", async () => {
    fakeAuth(["simap:admin"]);
    const big = new Uint8Array(65537);
    const p = sheetPixels("top");
    const apng = encodeRgba(p.width, p.height, p.data, { extra: [["acTL", new Uint8Array(8)]] });
    const table: [Request, number, string][] = [
      [
        post(png("top"), { query: "slot=top&name=x&bad=1&licence=confirmed" }),
        400,
        "invalid_request",
      ],
      [post(png("top"), { query: "slot=cape&name=x&licence=confirmed" }), 422, "invalid_option"],
      [
        post(png("pet"), { query: "slot=pet&name=x&recolourable=true&licence=confirmed" }),
        422,
        "invalid_option",
      ],
      [
        post(png("pet"), { query: "slot=pet&name=x&hairMode=full&licence=confirmed" }),
        422,
        "invalid_option",
      ],
      [post(png("pet"), { query: "slot=pet&name=x" }), 422, "licence_not_confirmed"],
      [post(png("top"), { query: "slot=top&name=x" }), 422, "licence_not_confirmed"],
      [post(png("top"), { type: "image/jpeg" }), 422, "image_not_png"],
      [post(png("top"), { type: null }), 422, "image_not_png"],
      [post(new Uint8Array(0)), 422, "image_not_png"],
      [post(big), 422, "image_too_large"],
      [post(new Uint8Array([1, 2, 3])), 422, "image_not_png"],
      [post(new Uint8Array(apng)), 422, "image_not_png"],
      [post(png("face")), 422, "image_bad_size"],
      [post(png("top", { skip: ["stand.s"] })), 422, "missing_frame"],
      [post(png("top", { fill: ["stand.s"] })), 422, "background_not_transparent"],
      [
        post(png("top"), { query: "slot=top&name=x&recolourable=true&licence=confirmed" }),
        422,
        "no_index_colours",
      ],
      [post(png("top"), { query: "slot=pet&name=x&licence=confirmed" }), 422, "image_bad_size"],
      [post(png("pet", { skip: ["sleep"] }), PET), 422, "missing_frame"],
      [post(png("pet", { fill: ["walk.e.1"] }), PET), 422, "background_not_transparent"],
      [post(png("pet", { index: true }), PET), 422, "index_colours_not_allowed"],
      [post(new Uint8Array(65537), PET), 422, "image_too_large"],
    ];
    for (const [req, status, code] of table) {
      expect(await codeOf(await root.POST(req, noParams))).toEqual([status, code]);
    }
    notCalled();
  });

  it("index_colours_not_allowed carries the cells of a pet sheet", async () => {
    fakeAuth(["simap:admin"]);
    const r = await root.POST(post(png("pet", { index: true }), PET), noParams);
    expect(r.status).toBe(422);
    const body = await r.json();
    expect(body.error.code).toBe("index_colours_not_allowed");
    expect(body.error.cells).toHaveLength(16);
    notCalled();
  });

  it("slot=pet with a valid pet sheet reaches createWardrobeItem with slot pet", async () => {
    fakeAuth(["simap:admin"]);
    svc.createWardrobeItem.mockResolvedValue({ ok: true, value: { id: ID, slot: "pet" } });
    const r = await root.POST(post(png("pet"), PET), noParams);
    expect(r.status).toBe(201);
    const [, , , , v] = svc.createWardrobeItem.mock.calls[0]!;
    expect(v).toEqual({ slot: "pet", name: "Cat", recolourable: false, hairMode: null });
  });

  it("a missing licence does not read the body", async () => {
    fakeAuth(["simap:admin"]);
    let pulled = false;
    const body = new ReadableStream(
      {
        pull(c) {
          pulled = true;
          c.close();
        },
      },
      { highWaterMark: 0 },
    );
    const req = new Request("http://x/api/wardrobe-items?slot=top&name=x", {
      method: "POST",
      body,
      duplex: "half",
      headers: { "content-type": "image/png", authorization: "Bearer t" },
    } as RequestInit);
    expect(await codeOf(await root.POST(req, noParams))).toEqual([422, "licence_not_confirmed"]);
    expect(pulled).toBe(false);
  });

  it("missing_frame carries the cells, with no-store", async () => {
    fakeAuth(["simap:admin"]);
    const r = await root.POST(post(png("top", { skip: ["walk.e.2"] })), noParams);
    expect(r.status).toBe(422);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual({ error: { code: "missing_frame", cells: ["walk.e.2"] } });
  });

  it("success is 201 with the DTO; the service gets the parsed values and the bytes", async () => {
    fakeAuth(["simap:admin"]);
    const dto = { id: ID, slot: "top", name: "Polo" };
    svc.createWardrobeItem.mockResolvedValue({ ok: true, value: dto });
    const bytes = png("top");
    const r = await root.POST(post(bytes), noParams);
    expect(r.status).toBe(201);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual(dto);
    const [, , scope, sub, v, got] = svc.createWardrobeItem.mock.calls[0]!;
    expect([(scope as { orgId: string }).orgId, sub, v]).toEqual([
      "o1",
      "s1",
      { slot: "top", name: "Polo", recolourable: false, hairMode: null },
    ]);
    expect(Array.from(got as Uint8Array)).toEqual(Array.from(bytes));
  });

  it("a service refusal maps to its status and code; no pool is 503", async () => {
    fakeAuth(["simap:admin"]);
    svc.createWardrobeItem.mockResolvedValue({ ok: false, status: 409, code: "option_limit" });
    expect(await codeOf(await root.POST(post(png("top")), noParams))).toEqual([
      409,
      "option_limit",
    ]);
    pool.getPool.mockReturnValueOnce(null as never);
    expect(await codeOf(await root.POST(post(png("top")), noParams))).toEqual([503, "unavailable"]);
  });
});

describe("GET /api/wardrobe-items/[id]/sheet", () => {
  it("allows the user tier and answers 200 with the image headers", async () => {
    fakeAuth(["simap:user"]);
    const bytes = png("top");
    svc.getWardrobeSheet.mockResolvedValue({
      ok: true,
      value: { kind: "bytes", bytes, etag: '"e1"' },
    });
    const r = await sheet.GET(get(), idRoute);
    expect(r.status).toBe(200);
    expect(Object.fromEntries(r.headers)).toMatchObject({
      etag: '"e1"',
      "cache-control": "private, no-cache",
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "content-disposition": "inline",
      "content-length": String(bytes.byteLength),
    });
    expect(svc.getWardrobeSheet.mock.calls[0]![4]).toBeNull();
  });

  it("a matching If-None-Match is 304 with the ETag and cache headers", async () => {
    fakeAuth(["simap:user"]);
    svc.getWardrobeSheet.mockResolvedValue({
      ok: true,
      value: { kind: "not_modified", etag: '"e1"' },
    });
    const r = await sheet.GET(get({ "if-none-match": '"e1"' }), idRoute);
    expect(r.status).toBe(304);
    expect(r.headers.get("ETag")).toBe('"e1"');
    expect(r.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(svc.getWardrobeSheet.mock.calls[0]![4]).toBe('"e1"');
  });

  it("a non-UUID id is 404 and a service refusal maps through", async () => {
    fakeAuth(["simap:user"]);
    const bad = await sheet.GET(get(), { params: Promise.resolve({ id: "nope" }) });
    expect(await codeOf(bad)).toEqual([404, "not_found"]);
    expect(svc.getWardrobeSheet).not.toHaveBeenCalled();
    svc.getWardrobeSheet.mockResolvedValue({ ok: false, status: 502, code: "drive_error" });
    expect(await codeOf(await sheet.GET(get(), idRoute))).toEqual([502, "drive_error"]);
  });

  it("no token is 401", async () => {
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    const r = await sheet.GET(new Request(`http://x/api/wardrobe-items/${ID}/sheet`), idRoute);
    expect(r.status).toBe(401);
    expect(svc.getWardrobeSheet).not.toHaveBeenCalled();
  });
});

describe("PUT /api/wardrobe-items/[id]/sheet", () => {
  const put = (
    body: BodyInit | null,
    o: { query?: string; type?: string | null; auth?: boolean } = {},
  ) =>
    new Request(`http://x/api/wardrobe-items/${ID}/sheet?${o.query ?? "licence=confirmed"}`, {
      method: "PUT",
      body,
      headers: {
        ...(o.type === null ? {} : { "content-type": o.type ?? "image/png" }),
        ...(o.auth === false ? {} : { authorization: "Bearer t" }),
      },
    });
  const untouched = () => {
    expect(svc.replaceWardrobeSheet).not.toHaveBeenCalled();
    expect(pool.getPool).not.toHaveBeenCalled();
  };

  it("requires the admin tier; no token is 401, a deactivated member 403", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      expect(await codeOf(await sheet.PUT(put(png("top")), idRoute))).toEqual([403, "forbidden"]);
    }
    fakeAuth(["simap:admin"], "deactivated");
    expect((await sheet.PUT(put(png("top")), idRoute)).status).toBe(403);
    vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
    globalThis.__simapAuth = undefined;
    expect((await sheet.PUT(put(png("top"), { auth: false }), idRoute)).status).toBe(401);
    untouched();
  });

  it("a bad uuid is 404 before the pool", async () => {
    fakeAuth(["simap:admin"]);
    const r = await sheet.PUT(put(png("top")), { params: Promise.resolve({ id: "nope" }) });
    expect(await codeOf(r)).toEqual([404, "not_found"]);
    untouched();
  });

  it("query and body refusals never touch the pool or the service", async () => {
    fakeAuth(["simap:admin"]);
    const p = sheetPixels("top");
    const apng = encodeRgba(p.width, p.height, p.data, { extra: [["acTL", new Uint8Array(8)]] });
    const table: [Request, number, string][] = [
      [put(png("top"), { query: "licence=confirmed&slot=face" }), 400, "invalid_request"],
      [put(png("top"), { query: "licence=confirmed&licence=confirmed" }), 400, "invalid_request"],
      [put(png("top"), { query: "" }), 422, "licence_not_confirmed"],
      [put(png("top"), { query: "licence=yes" }), 422, "licence_not_confirmed"],
      [put(png("top"), { type: "image/jpeg" }), 422, "image_not_png"],
      [put(new Uint8Array(65537)), 422, "image_too_large"],
      [put(new Uint8Array([1, 2, 3])), 422, "image_not_png"],
      [put(new Uint8Array(apng)), 422, "image_not_png"],
      [put(new Uint8Array(encodeRgba(8, 8, new Uint8Array(8 * 8 * 4)))), 422, "image_bad_size"],
    ];
    for (const [req, status, code] of table) {
      expect(await codeOf(await sheet.PUT(req, idRoute))).toEqual([status, code]);
    }
    untouched();
  });

  it("a missing licence does not read the body", async () => {
    fakeAuth(["simap:admin"]);
    let pulled = false;
    const body = new ReadableStream(
      {
        pull(c) {
          pulled = true;
          c.close();
        },
      },
      { highWaterMark: 0 },
    );
    const req = new Request(`http://x/api/wardrobe-items/${ID}/sheet`, {
      method: "PUT",
      body,
      duplex: "half",
      headers: { "content-type": "image/png", authorization: "Bearer t" },
    } as RequestInit);
    expect(await codeOf(await sheet.PUT(req, idRoute))).toEqual([422, "licence_not_confirmed"]);
    expect(pulled).toBe(false);
  });

  it("maps service refusals to status and body, with cells when given", async () => {
    fakeAuth(["simap:admin"]);
    const cases: [object, number, string][] = [
      [{ status: 404, code: "not_found" }, 404, "not_found"],
      [{ status: 409, code: "image_changed" }, 409, "image_changed"],
      [{ status: 422, code: "not_allowed" }, 422, "not_allowed"],
    ];
    for (const [refusal, status, code] of cases) {
      svc.replaceWardrobeSheet.mockResolvedValueOnce({ ok: false, ...refusal });
      expect(await codeOf(await sheet.PUT(put(png("top")), idRoute))).toEqual([status, code]);
    }
    svc.replaceWardrobeSheet.mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "missing_frame",
      cells: ["walk.e.2"],
    });
    const r = await sheet.PUT(put(png("top")), idRoute);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "missing_frame", cells: ["walk.e.2"] } });
    pool.getPool.mockReturnValueOnce(null as never);
    expect(await codeOf(await sheet.PUT(put(png("top")), idRoute))).toEqual([503, "unavailable"]);
  });

  it("200 returns the DTO with no-store; the service gets id, sub and the bytes", async () => {
    fakeAuth(["simap:admin"]);
    const dto = { id: ID, slot: "top", name: "Polo" };
    svc.replaceWardrobeSheet.mockResolvedValue({ ok: true, value: dto });
    const bytes = png("top");
    const r = await sheet.PUT(put(bytes), idRoute);
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual(dto);
    const [, , scope, sub, id, got] = svc.replaceWardrobeSheet.mock.calls[0]!;
    expect([(scope as { orgId: string }).orgId, sub, id]).toEqual(["o1", "s1", ID]);
    expect(Array.from(got as Uint8Array)).toEqual(Array.from(bytes));
  });
});
