import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const listMessages = vi.fn();
const postMessage = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/chat", () => ({
  listMessages: (...a: unknown[]) => listMessages(...a),
  postMessage: (...a: unknown[]) => postMessage(...a),
}));

const { GET, POST } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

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

const authz = { authorization: "Bearer t" };
const get = (id: string, qs = "") =>
  GET(new Request(`http://x/api/rooms/${id}/chat${qs}`, { headers: authz }), {
    params: Promise.resolve({ id }),
  });
const post = (body: unknown, id = ID) =>
  POST(
    new Request(`http://x/api/rooms/${id}/chat`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...authz },
    }),
    { params: Promise.resolve({ id }) },
  );

const DTO = {
  id: "7",
  author: { memberId: ID, displayName: "A", pixelLook: null, hasPhoto: false, photoVersion: 0 },
  createdAt: "2026-12-01T05:00:00.000000Z",
  body: "hi",
  deleted: false,
};

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  listMessages.mockReset();
  postMessage.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/rooms/[id]/chat", () => {
  it("non-uuid id -> 404, bad query -> 400, service not called", async () => {
    expect((await get("nope")).status).toBe(404);
    expect((await get(ID, "?after=1&before=2")).status).toBe(400);
    expect((await get(ID, "?limit=51")).status).toBe(400);
    expect(listMessages).not.toHaveBeenCalled();
  });
  it("200 no-store, service called with ctx.scope, sub, access and the query", async () => {
    const value = {
      roomId: ID,
      messages: [DTO],
      hasMore: false,
      canPost: true,
      deletedIds: ["3"],
      deletedCursor: "9",
      unread: 2,
      lastReadId: "4",
    };
    listMessages.mockResolvedValue({ ok: true, value });
    const r = await get(ID, "?after=5&limit=10");
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(value);
    const a = listMessages.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 7)).toEqual(["s1", "member", "user", ID, { limit: 10, after: "5" }]);
  });
  it("deletedAfter=0 is passed to the service; a bad one -> 400", async () => {
    listMessages.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    await get(ID, "?deletedAfter=0");
    expect(listMessages.mock.calls[0]!.slice(6, 7)).toEqual([{ limit: 50, deletedAfter: "0" }]);
    expect((await get(ID, "?deletedAfter=-1")).status).toBe(400);
  });
  it("404 passes through; 503 without a pool", async () => {
    listMessages.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await get(ID)).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await get(ID)).status).toBe(503);
  });
});

describe("POST /api/rooms/[id]/chat", () => {
  it("bad JSON or shape -> 400 invalid_request, service not called", async () => {
    for (const b of ["{nope", {}, { body: 1 }, { body: "a", x: 1 }]) {
      const r = await post(b);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("refused body -> 422 invalid_message, service not called", async () => {
    for (const b of ["   ", "a".repeat(501), "a\u0000b"]) {
      const r = await post({ body: b });
      expect(r.status).toBe(422);
      expect(await r.json()).toEqual({ error: { code: "invalid_message" } });
    }
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("non-uuid id -> 404", async () => {
    expect((await post({ body: "hi" }, "nope")).status).toBe(404);
  });
  it("201 with the normalized body, no-store", async () => {
    postMessage.mockResolvedValue({ ok: true, value: DTO });
    const r = await post({ body: "  hi \r\n" });
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ message: DTO });
    expect(postMessage.mock.calls[0]!.slice(2, 6)).toEqual(["s1", "member", ID, "hi"]);
  });
  it("bad mentions shape -> 400 invalid_request, service not called", async () => {
    for (const mentions of [
      "x",
      [{ memberId: ID, start: 0 }],
      [{ memberId: "nope", start: 0, end: 3 }],
    ]) {
      const r = await post({ body: "@An", mentions });
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("6 distinct mentions -> 422 too_many_mentions; bad range -> 422 invalid_mention; service not called", async () => {
    const ids = [1, 2, 3, 4, 5, 6].map(
      (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-111111111111`,
    );
    const many = await post({
      body: "@a @a @a @a @a @a",
      mentions: ids.map((memberId, i) => ({ memberId, start: i * 3, end: i * 3 + 2 })),
    });
    expect(many.status).toBe(422);
    expect(await many.json()).toEqual({ error: { code: "too_many_mentions" } });
    const bad = await post({ body: "hi An", mentions: [{ memberId: ID, start: 3, end: 5 }] });
    expect(bad.status).toBe(422);
    expect(await bad.json()).toEqual({ error: { code: "invalid_mention" } });
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("passes the validated, sorted mentions to postMessage", async () => {
    postMessage.mockResolvedValue({ ok: true, value: DTO });
    const other = "22222222-2222-4222-8222-222222222222";
    const r = await post({
      body: "@An @Bo",
      mentions: [
        { memberId: other, start: 4, end: 7 },
        { memberId: ID, start: 0, end: 3 },
      ],
    });
    expect(r.status).toBe(201);
    expect(postMessage.mock.calls[0]![7]).toEqual([
      { memberId: ID, start: 0, end: 3 },
      { memberId: other, start: 4, end: 7 },
    ]);
  });
  it("maps the service's 422 invalid_mention", async () => {
    postMessage.mockResolvedValue({ ok: false, status: 422, code: "invalid_mention" });
    const r = await post({ body: "@An", mentions: [{ memberId: ID, start: 0, end: 3 }] });
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "invalid_mention" } });
  });
  it("maps refusals; 429 carries Retry-After; never 401/403 from the handler", async () => {
    postMessage.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await post({ body: "hi" })).status).toBe(404);
    postMessage.mockResolvedValue({ ok: false, status: 422, code: "not_allowed" });
    const n = await post({ body: "hi" });
    expect(n.status).toBe(422);
    expect(await n.json()).toEqual({ error: { code: "not_allowed" } });
    postMessage.mockResolvedValue({
      ok: false,
      status: 429,
      code: "too_many_messages",
      retryAfterS: 3,
    });
    const t = await post({ body: "hi" });
    expect(t.status).toBe(429);
    expect(t.headers.get("retry-after")).toBe("3");
    expect(await t.json()).toEqual({ error: { code: "too_many_messages" } });
  });
  it("401 without a token, service not called", async () => {
    globalThis.__simapAuth = undefined;
    const r = await POST(
      new Request(`http://x/api/rooms/${ID}/chat`, {
        method: "POST",
        body: "{}",
        headers: { "content-type": "application/json" },
      }),
      { params: Promise.resolve({ id: ID }) },
    );
    expect(r.status).toBe(401);
    expect(postMessage).not.toHaveBeenCalled();
  });
  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await post({ body: "hi" })).status).toBe(503);
  });
});
