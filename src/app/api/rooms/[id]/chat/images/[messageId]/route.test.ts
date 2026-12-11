import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const readChatImage = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/images", () => ({
  readChatImage: (...a: unknown[]) => readChatImage(...a),
}));

const { GET } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const ETAG = `"${"ab".repeat(32)}"`;

const fakeAuth = () => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles: ["simap:user"] },
        }),
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
};

const get = (id: string, messageId: string, headers: Record<string, string> = {}) =>
  GET(
    new Request(`http://x/api/rooms/${id}/chat/images/${messageId}`, {
      headers: { authorization: "Bearer t", ...headers },
    }),
    { params: Promise.resolve({ id, messageId }) },
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  readChatImage.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/rooms/[id]/chat/images/[messageId]", () => {
  it("bad room id or bad message id is 404 without a pool", async () => {
    expect((await get("nope", "1")).status).toBe(404);
    expect((await get(ID, "x")).status).toBe(404);
    expect((await get(ID, "9223372036854775808")).status).toBe(404);
    expect(getPool).not.toHaveBeenCalled();
    expect(readChatImage).not.toHaveBeenCalled();
  });

  it("200 with the stored mime, the photo headers, Cache-Control and the ETag", async () => {
    const bytes = Buffer.from([1, 2, 3, 4]);
    readChatImage.mockResolvedValueOnce({
      ok: true,
      value: { kind: "bytes", bytes, mime: "image/jpeg", etag: ETAG },
    });
    const r = await get(ID, "7");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("content-disposition")).toBe("inline");
    expect(r.headers.get("content-security-policy")).toBe("sandbox");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-length")).toBe("4");
    expect(r.headers.get("cache-control")).toBe("private, max-age=604800, immutable");
    expect(r.headers.get("etag")).toBe(ETAG);
    expect(Buffer.from(await r.arrayBuffer())).toEqual(bytes);
    expect(readChatImage.mock.calls[0]!.slice(2, 6)).toEqual(["user", ID, "7", null]);
  });

  it("304 with no body, ETag and Cache-Control; If-None-Match is passed on", async () => {
    readChatImage.mockResolvedValueOnce({ ok: true, value: { kind: "not_modified", etag: ETAG } });
    const r = await get(ID, "7", { "if-none-match": ETAG });
    expect(r.status).toBe(304);
    expect(await r.text()).toBe("");
    expect(r.headers.get("etag")).toBe(ETAG);
    expect(r.headers.get("cache-control")).toBe("private, max-age=604800, immutable");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(readChatImage.mock.calls[0]![5]).toBe(ETAG);
  });

  it("404 passes through", async () => {
    readChatImage.mockResolvedValueOnce({ ok: false, status: 404, code: "not_found" });
    const r = await get(ID, "7");
    expect(r.status).toBe(404);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("not_found");
  });

  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await get(ID, "7")).status).toBe(503);
  });
});
