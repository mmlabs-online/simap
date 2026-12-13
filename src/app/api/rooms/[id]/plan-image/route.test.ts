import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jpegOf, pngChunk, pngOf } from "@/test/photo-fixtures";

const getPool = vi.fn<() => unknown>(() => ({}));
const setPlanImage = vi.fn();
const readPlanImage = vi.fn();
const setPlanOpacity = vi.fn();
const removePlanImage = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/layout/plan-image", () => ({
  setPlanImage: (...a: unknown[]) => setPlanImage(...a),
  readPlanImage: (...a: unknown[]) => readPlanImage(...a),
  setPlanOpacity: (...a: unknown[]) => setPlanOpacity(...a),
  removePlanImage: (...a: unknown[]) => removePlanImage(...a),
}));

const { PUT, GET, PATCH, DELETE } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const META = { width: 8, height: 8, opacity: 40, version: 1 };

const fakeAuth = (role = "simap:admin") => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles: [role] },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};

const req = (
  method: string,
  init: { body?: BodyInit | null; type?: string | null; headers?: Record<string, string> } = {},
  id = ID,
) => {
  const headers: Record<string, string> = { authorization: "Bearer t", ...init.headers };
  if (init.type !== null && init.type !== undefined) headers["content-type"] = init.type;
  return [
    new Request(`http://x/api/rooms/${id}/plan-image`, {
      ...({ duplex: "half" } as object),
      method,
      body: init.body ?? null,
      headers,
    }),
    { params: Promise.resolve({ id }) },
  ] as const;
};
const put = (b: Uint8Array | null, type: string | null = "image/png", id = ID) =>
  PUT(...req("PUT", { body: b as unknown as BodyInit, type }, id));
const code = async (r: Response) => ((await r.json()) as { error: { code: string } }).error.code;
const serverFns = () => [setPlanImage, readPlanImage, setPlanOpacity, removePlanImage];

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  for (const f of serverFns()) f.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("plan-image auth", () => {
  it("manager and user get 403 on all four verbs; body not read; server fns not called", async () => {
    for (const role of ["simap:manager", "simap:user"]) {
      fakeAuth(role);
      const png = pngOf(8, 8);
      const calls = [
        PUT(...req("PUT", { body: png as unknown as BodyInit, type: "image/png" })),
        GET(...req("GET")),
        PATCH(...req("PATCH", { body: '{"opacity":40}', type: "application/json" })),
        DELETE(...req("DELETE")),
      ];
      for (const r of await Promise.all(calls)) {
        expect(r.status).toBe(403);
        expect(await code(r)).toBe("forbidden");
      }
    }
    for (const f of serverFns()) expect(f).not.toHaveBeenCalled();
  });
});

describe("PUT", () => {
  it("bad room id is 404", async () => {
    expect((await put(pngOf(8, 8), "image/png", "nope")).status).toBe(404);
    expect(setPlanImage).not.toHaveBeenCalled();
  });

  it("refusals never reach the server function", async () => {
    const big = { maxBytes: 2_097_152 };
    const table: [string, () => Promise<Response>, number, string][] = [
      ["wrong type", () => put(pngOf(8, 8), "image/gif"), 422, "image_invalid"],
      ["no type", () => put(pngOf(8, 8), null), 422, "image_invalid"],
      ["empty body", () => put(new Uint8Array(0)), 422, "image_invalid"],
      [
        "content-length over cap",
        () =>
          PUT(
            ...req("PUT", {
              body: pngOf(8, 8) as unknown as BodyInit,
              type: "image/png",
              headers: { "content-length": String(big.maxBytes + 1) },
            }),
          ),
        422,
        "image_too_large",
      ],
      [
        "chunked over cap",
        () => {
          const chunk = new Uint8Array(1 << 20);
          let n = 0;
          const stream = new ReadableStream<Uint8Array>({
            pull(c) {
              if (n++ < 3) c.enqueue(chunk);
              else c.close();
            },
          });
          return PUT(...req("PUT", { body: stream as unknown as BodyInit, type: "image/png" }));
        },
        422,
        "image_too_large",
      ],
      ["2049 px", () => put(pngOf(2049, 1)), 422, "image_too_large"],
      ["corrupt header", () => put(new Uint8Array(32).fill(1)), 422, "image_invalid"],
      [
        "APNG",
        () => put(pngOf(8, 8, { before: [pngChunk("acTL", new Uint8Array(8))] })),
        422,
        "image_invalid",
      ],
      ["jpeg as png", () => put(jpegOf(8, 8), "image/png"), 422, "image_invalid"],
      ["png as jpeg", () => put(pngOf(8, 8), "image/jpeg"), 422, "image_invalid"],
    ];
    for (const [label, call, status, c] of table) {
      const r = await call();
      expect([label, r.status, await code(r)]).toEqual([label, status, c]);
    }
    expect(setPlanImage).not.toHaveBeenCalled();
  });

  it("200 with the metadata, no-store; passes stripped bytes as a Buffer, scope and sub", async () => {
    setPlanImage.mockResolvedValue({ ok: true, value: META });
    const r = await put(
      pngOf(8, 8, { before: [pngChunk("tEXt", new TextEncoder().encode("a\0b"))] }),
    );
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(META);
    const [, scope, sub, id, img] = setPlanImage.mock.calls[0]!;
    expect(scope).toMatchObject({ orgId: "o1" });
    expect(sub).toBe("s1");
    expect(id).toBe(ID);
    expect(img.mime).toBe("image/png");
    expect(img).toMatchObject({ width: 8, height: 8 });
    expect(Buffer.isBuffer(img.bytes)).toBe(true);
    expect(Buffer.from(img.bytes).includes(Buffer.from("tEXt"))).toBe(false);
  });

  it("passes a 404 through; no pool is 503", async () => {
    setPlanImage.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await put(pngOf(8, 8))).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await put(pngOf(8, 8))).status).toBe(503);
  });
});

describe("GET", () => {
  it("200 with the bytes and the image headers", async () => {
    const bytes = Buffer.from([1, 2, 3, 4]);
    readPlanImage.mockResolvedValue({
      ok: true,
      value: { kind: "bytes", bytes, mime: "image/jpeg", etag: '"abc"' },
    });
    const r = await GET(...req("GET", { headers: { "if-none-match": '"old"' } }));
    expect(r.status).toBe(200);
    expect(readPlanImage.mock.calls[0]![2]).toBe(ID);
    expect(readPlanImage.mock.calls[0]![3]).toBe('"old"');
    expect(
      Object.fromEntries(
        [
          "etag",
          "cache-control",
          "x-content-type-options",
          "content-security-policy",
          "content-length",
          "content-type",
          "content-disposition",
        ].map((h) => [h, r.headers.get(h)]),
      ),
    ).toEqual({
      etag: '"abc"',
      "cache-control": "private, no-cache",
      "x-content-type-options": "nosniff",
      "content-security-policy": "sandbox",
      "content-length": "4",
      "content-type": "image/jpeg",
      "content-disposition": "inline",
    });
    expect(Buffer.from(await r.arrayBuffer())).toEqual(bytes);
  });

  it("304 has the ETag and no body", async () => {
    readPlanImage.mockResolvedValue({ ok: true, value: { kind: "not_modified", etag: '"abc"' } });
    const r = await GET(...req("GET", { headers: { "if-none-match": '"abc"' } }));
    expect(r.status).toBe(304);
    expect(r.headers.get("etag")).toBe('"abc"');
    expect(r.headers.get("cache-control")).toBe("private, no-cache");
    expect(await r.text()).toBe("");
  });

  it("404 passthrough and bad uuid", async () => {
    readPlanImage.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await GET(...req("GET"))).status).toBe(404);
    expect((await GET(...req("GET", {}, "nope"))).status).toBe(404);
    expect(readPlanImage).toHaveBeenCalledTimes(1);
  });
});

describe("PATCH", () => {
  const patch = (body: string | null, type: string | null = "application/json") =>
    PATCH(...req("PATCH", { body, type }));

  it("400 invalid_request for bad JSON, wrong type and bad opacity; nothing called", async () => {
    const bad = [
      patch("nope"),
      patch('{"opacity":40}', "text/plain"),
      patch('{"opacity":45}'),
      patch('{"opacity":110}'),
      patch('{"opacity":"40"}'),
      patch('{"opacity":40,"x":1}'),
      patch("{}"),
    ];
    for (const r of await Promise.all(bad)) {
      expect(r.status).toBe(400);
      expect(await code(r)).toBe("invalid_request");
    }
    expect(setPlanOpacity).not.toHaveBeenCalled();
  });

  it("200 with the metadata; 404 passthrough", async () => {
    setPlanOpacity.mockResolvedValue({ ok: true, value: { ...META, opacity: 70 } });
    const r = await patch('{"opacity":70}');
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ ...META, opacity: 70 });
    expect(setPlanOpacity.mock.calls[0]!.slice(2)).toEqual([ID, 70]);
    setPlanOpacity.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await patch('{"opacity":70}')).status).toBe(404);
  });
});

describe("DELETE", () => {
  it("204 no-store; 404 passthrough; bad uuid 404", async () => {
    removePlanImage.mockResolvedValue({ ok: true, value: null });
    const r = await DELETE(...req("DELETE"));
    expect(r.status).toBe(204);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(removePlanImage.mock.calls[0]!.slice(2)).toEqual(["s1", ID]);
    removePlanImage.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await DELETE(...req("DELETE"))).status).toBe(404);
    expect((await DELETE(...req("DELETE", {}, "nope"))).status).toBe(404);
  });
});
