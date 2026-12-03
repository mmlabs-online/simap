import { deflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const svc = vi.hoisted(() => ({
  setSeatSetImage: vi.fn(),
  removeSeatSetImage: vi.fn(),
  getSeatSetImage: vi.fn(),
}));
vi.mock("@/server/seat-sets/art", () => svc);
vi.mock("@/server/map-items/image", () => ({ IMAGE_VARY: "Authorization" }));
const pool = vi.hoisted(() => ({ getPool: vi.fn(() => ({})) }));
vi.mock("@/server/db/pool", () => pool);
const drive = vi.hoisted(() => ({ getDrive: vi.fn(() => null) }));
vi.mock("@/server/drive/drive", () => drive);

import { MAP_ITEM_LIMITS } from "@/lib/map-items/types";
import { DELETE, GET, PUT } from "./[id]/art/[role]/[dir]/image/route";

const ISSUER = "https://api.mmlabs.online";
const SET = "33333333-3333-4333-8333-333333333333";
const route = (id = SET, role = "desk", dir = "n") => ({
  params: Promise.resolve({ id, role, dir }),
});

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
    },
  };
};

function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngOf(w: number, h: number, o: { padTo?: number; apng?: boolean } = {}): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const v = new DataView(out.buffer);
    v.setUint32(0, data.length);
    out.set(
      [...type].map((c) => c.charCodeAt(0)),
      4,
    );
    out.set(data, 8);
    v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
  };
  const hd = new Uint8Array(13);
  new DataView(hd.buffer).setUint32(0, w);
  new DataView(hd.buffer).setUint32(4, h);
  hd.set([8, 6, 0, 0, 0], 8);
  const build = (pad: Uint8Array[]) => [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", hd),
    ...pad,
    chunk("IDAT", new Uint8Array(deflateSync(Buffer.alloc(97 * 24)))),
    chunk("IEND", new Uint8Array(0)),
  ];
  const base = build([]).reduce((n, p) => n + p.length, 0);
  const parts = o.apng
    ? build([chunk("acTL", new Uint8Array(8))])
    : o.padTo
      ? build([chunk("tEXt", new Uint8Array(o.padTo - base - 12))])
      : build([]);
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all;
}
const PNG = pngOf(64, 32);

const URL_ = `http://x/api/seat-sets/${SET}/art/desk/n/image`;
const put = (body: Uint8Array | null, headers: Record<string, string> = {}) =>
  new Request(URL_, {
    method: "PUT",
    body: body as BodyInit | null,
    headers: { "content-type": "image/png", authorization: "Bearer t", ...headers },
  });
const plain = (method: string, headers: Record<string, string> = {}) =>
  new Request(URL_, { method, headers: { authorization: "Bearer t", ...headers } });

beforeEach(() => {
  for (const f of Object.values(svc)) f.mockReset();
  pool.getPool.mockClear();
  drive.getDrive.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("seat set art routes", () => {
  it("bad id, role or dir gives 404 before the pool", async () => {
    fakeAuth(["simap:admin"]);
    for (const bad of [
      route("nope"),
      route("AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"),
      route(SET, "Desk"),
      route(SET, "seat"),
      route(SET, "desk", "x"),
      route(SET, "chair", "up"),
    ]) {
      expect((await PUT(put(PNG), bad)).status).toBe(404);
      expect((await DELETE(plain("DELETE"), bad)).status).toBe(404);
      expect((await GET(plain("GET"), bad)).status).toBe(404);
    }
    expect(pool.getPool).not.toHaveBeenCalled();
  });

  it("no pool gives 503 unavailable", async () => {
    fakeAuth(["simap:admin"]);
    pool.getPool.mockReturnValueOnce(null as never);
    expect((await PUT(put(PNG), route())).status).toBe(503);
  });

  it("PUT 422: too large (Content-Length and streamed), wrong type, garbage, APNG; the service is not called", async () => {
    fakeAuth(["simap:admin"]);
    const max = MAP_ITEM_LIMITS.imageBytes;
    const cases: [Request, string][] = [
      [put(PNG, { "content-length": String(max + 1) }), "image_too_large"],
      [put(new Uint8Array(max + 1)), "image_too_large"],
      [put(PNG, { "content-type": "image/jpeg" }), "image_not_png"],
      [put(new Uint8Array(0)), "image_not_png"],
      [put(new TextEncoder().encode("<html>x</html>")), "image_not_png"],
      [put(pngOf(64, 32, { apng: true })), "image_not_png"],
    ];
    for (const [r, code] of cases) {
      const res = await PUT(r, route());
      expect([res.status, (await res.json()).error.code]).toEqual([422, code]);
    }
    expect(svc.setSeatSetImage).not.toHaveBeenCalled();
    expect(drive.getDrive).not.toHaveBeenCalled();
  });

  it("PUT 422 image_bad_size: desk n 32x32, desk e 64x32, chair s 64x32; the service is not called", async () => {
    fakeAuth(["simap:admin"]);
    for (const [img, r] of [
      [pngOf(32, 32), route(SET, "desk", "n")],
      [pngOf(64, 32), route(SET, "desk", "e")],
      [pngOf(64, 32), route(SET, "chair", "s")],
    ] as const) {
      const res = await PUT(put(img), r);
      expect([res.status, (await res.json()).error.code]).toEqual([422, "image_bad_size"]);
    }
    expect(svc.setSeatSetImage).not.toHaveBeenCalled();
    expect(drive.getDrive).not.toHaveBeenCalled();
  });

  it("PUT ok gives 200 DTO, no-store; the service gets id, role, dir and bytes", async () => {
    fakeAuth(["simap:admin"]);
    svc.setSeatSetImage.mockResolvedValue({ ok: true, value: { id: SET } });
    const r = await PUT(put(PNG), route());
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual({ id: SET });
    const a = svc.setSeatSetImage.mock.calls[0]!;
    expect(a.slice(3, 7)).toEqual(["s1", SET, "desk", "n"]);
    expect(a[7]).toEqual(PNG);
  });

  it("a valid PNG of exactly 64 KB and the right size reaches the service with the bytes", async () => {
    fakeAuth(["simap:admin"]);
    svc.setSeatSetImage.mockResolvedValue({ ok: true, value: {} });
    const big = pngOf(64, 32, { padTo: MAP_ITEM_LIMITS.imageBytes });
    expect(big.length).toBe(65536);
    expect((await PUT(put(big), route())).status).toBe(200);
    expect(svc.setSeatSetImage.mock.calls[0]![7]).toEqual(big);
  });

  it("PUT and DELETE with a user or manager token give 403 and never call the service; a user may GET", async () => {
    for (const role of ["simap:user", "simap:manager"]) {
      fakeAuth([role]);
      expect((await PUT(put(PNG), route())).status).toBe(403);
      expect((await DELETE(plain("DELETE"), route())).status).toBe(403);
    }
    expect(svc.setSeatSetImage).not.toHaveBeenCalled();
    expect(svc.removeSeatSetImage).not.toHaveBeenCalled();
    fakeAuth(["simap:user"]);
    svc.getSeatSetImage.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await GET(plain("GET"), route())).status).toBe(404);
    expect(svc.getSeatSetImage).toHaveBeenCalledTimes(1);
  });

  it("service refusals map to their status and code (404, 409 image_changed, 422 not_allowed, 502, 503); DELETE ok gives 204 no-store", async () => {
    fakeAuth(["simap:admin"]);
    for (const [status, code] of [
      [404, "not_found"],
      [409, "image_changed"],
      [422, "not_allowed"],
      [502, "drive_error"],
      [503, "images_unavailable"],
    ] as const) {
      svc.setSeatSetImage.mockResolvedValueOnce({ ok: false, status, code });
      const p = await PUT(put(PNG), route());
      expect([p.status, await p.json()]).toEqual([status, { error: { code } }]);
    }
    svc.removeSeatSetImage.mockResolvedValueOnce({ ok: false, status: 404, code: "not_found" });
    expect((await DELETE(plain("DELETE"), route())).status).toBe(404);
    svc.removeSeatSetImage.mockResolvedValueOnce({ ok: true, value: null });
    const r = await DELETE(plain("DELETE"), route());
    expect([r.status, r.headers.get("Cache-Control"), await r.text()]).toEqual([
      204,
      "no-store",
      "",
    ]);
  });

  it("GET 200 headers: image/png, nosniff, private no-cache, Vary, ETag, inline, sandbox, length", async () => {
    fakeAuth(["simap:user"]);
    svc.getSeatSetImage.mockResolvedValue({
      ok: true,
      value: { kind: "bytes", bytes: PNG, etag: '"set-1"' },
    });
    const r = await GET(plain("GET", { "if-none-match": '"old"' }), route());
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/png");
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(r.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(r.headers.get("ETag")).toBe('"set-1"');
    expect(r.headers.get("Vary")).toBe("Authorization");
    expect(r.headers.get("Content-Disposition")).toBe("inline");
    expect(r.headers.get("Content-Security-Policy")).toBe("sandbox");
    expect(r.headers.get("Content-Length")).toBe(String(PNG.length));
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(PNG);
    const a = svc.getSeatSetImage.mock.calls[0]!;
    expect(a.slice(3)).toEqual([SET, "desk", "n", '"old"']);
  });

  it("GET 304 keeps the ETag and cache headers, with an empty body", async () => {
    fakeAuth(["simap:user"]);
    svc.getSeatSetImage.mockResolvedValue({
      ok: true,
      value: { kind: "not_modified", etag: '"set-1"' },
    });
    const r = await GET(plain("GET"), route());
    expect(r.status).toBe(304);
    expect(await r.text()).toBe("");
    expect(r.headers.get("ETag")).toBe('"set-1"');
    expect(r.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(r.headers.get("Vary")).toBe("Authorization");
  });
});
