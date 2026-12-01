import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const markRead = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/chat", () => ({ markRead: (...a: unknown[]) => markRead(...a) }));

const { POST } = await import("./route");

const getPool = vi.fn<() => unknown>(() => ({}));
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

const post = (body: unknown, id = ID, headers: Record<string, string> = authz) =>
  POST(
    new Request(`http://x/api/rooms/${id}/chat/read`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { "content-type": "application/json", ...headers },
    }),
    { params: Promise.resolve({ id }) },
  );

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  markRead.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("POST /api/rooms/[id]/chat/read", () => {
  it("non-uuid id -> 404; bad JSON, shape or id -> 400 invalid_request, service not called", async () => {
    expect((await post({ lastReadId: "5" }, "nope")).status).toBe(404);
    for (const b of [
      "{nope",
      {},
      { lastReadId: 5 },
      { lastReadId: "0" },
      { lastReadId: "1", x: 1 },
    ]) {
      const r = await post(b);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(markRead).not.toHaveBeenCalled();
  });
  it("200 no-store; service called with scope, sub, access, room id, lastReadId", async () => {
    markRead.mockResolvedValue({ ok: true, value: { lastReadId: "5", unread: 2 } });
    const r = await post({ lastReadId: "5" });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ lastReadId: "5", unread: 2 });
    const a = markRead.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 7)).toEqual(["s1", "member", "user", ID, "5"]);
  });
  it("404 passes through", async () => {
    markRead.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await post({ lastReadId: "5" })).status).toBe(404);
  });
  it("401 without a token, service not called", async () => {
    globalThis.__simapAuth = undefined;
    expect((await post({ lastReadId: "5" }, ID, {})).status).toBe(401);
    expect(markRead).not.toHaveBeenCalled();
  });
  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await post({ lastReadId: "5" })).status).toBe(503);
  });
});
