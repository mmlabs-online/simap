import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const list = vi.fn();
const count = vi.fn();
const markOne = vi.fn();
const markAll = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/notifications/read", () => ({
  listMyNotifications: (...a: unknown[]) => list(...a),
  countMyUnreadByKind: (...a: unknown[]) => count(...a),
  markMyNotificationRead: (...a: unknown[]) => markOne(...a),
  markAllMyNotificationsRead: (...a: unknown[]) => markAll(...a),
}));

const listRoute = await import("./route");
const countRoute = await import("./unread-count/route");
const readRoute = await import("./[id]/read/route");
const allRoute = await import("./read-all/route");

const ISSUER = "https://api.mmlabs.online";
const authz = { authorization: "Bearer t" };
const ID = "55555555-5555-4555-8555-555555555555";
const ctxFor = <P extends Record<string, string> = Record<string, never>>(params: P = {} as P) => ({
  params: Promise.resolve(params),
});

beforeEach(() => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async (header: string | null) =>
          header === null
            ? { ok: false as const, code: "missing" as const }
            : {
                ok: true,
                identity: {
                  sub: "s1",
                  email: "a@example.com",
                  org: "o1",
                  orgRoles: ["simap:user"],
                },
              },
      },
      memberGate: async () => "active",
      log: () => {},
    },
  };
  getPool.mockImplementation(() => ({}));
  for (const f of [list, count, markOne, markAll]) f.mockReset();
  list.mockResolvedValue({ items: [], nextCursor: null });
  count.mockResolvedValue({ unread: 3, chatMention: 1 });
  markOne.mockResolvedValue({ ok: true, value: { id: ID } });
  markAll.mockResolvedValue(2);
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

const get = (path: string, h: Record<string, string> = authz) =>
  new Request(`http://x/api/me/notifications${path}`, { headers: h });
const post = (path: string) =>
  new Request(`http://x/api/me/notifications${path}`, { method: "POST", headers: authz });

describe("GET /api/me/notifications", () => {
  it("200 no-store; passes scope, sub, access and the parsed query", async () => {
    const r = await listRoute.GET(get("?limit=5"), ctxFor());
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ items: [], nextCursor: null });
    expect(list).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ orgId: "o1" }),
      "s1",
      "member",
      { limit: 5, before: null },
    );
  });
  it("400 on a bad limit or cursor before the service; 503 without a pool; 401 from the wrapper", async () => {
    expect((await listRoute.GET(get("?limit=0"), ctxFor())).status).toBe(400);
    expect((await listRoute.GET(get("?before=nope"), ctxFor())).status).toBe(400);
    expect(list).not.toHaveBeenCalled();
    expect((await listRoute.GET(get("", {}), ctxFor())).status).toBe(401);
    getPool.mockImplementation(() => null);
    expect((await listRoute.GET(get(""), ctxFor())).status).toBe(503);
  });
});

describe("GET /api/me/notifications/unread-count", () => {
  it("200 {unread, chatMention} no-store; 503 without a pool", async () => {
    const r = await countRoute.GET(get("/unread-count"), ctxFor());
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ unread: 3, chatMention: 1 });
    expect(count).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ orgId: "o1" }),
      "s1",
      "member",
    );
    getPool.mockImplementation(() => null);
    expect((await countRoute.GET(get("/unread-count"), ctxFor())).status).toBe(503);
  });
});

describe("POST /api/me/notifications/[id]/read", () => {
  it("200 {notification}; passes the id", async () => {
    const r = await readRoute.POST(post(`/${ID}/read`), ctxFor({ id: ID }));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ notification: { id: ID } });
    expect(markOne).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ orgId: "o1" }),
      "s1",
      "member",
      ID,
    );
  });
  it("404 on a non-uuid id without calling the service; service not_found -> 404; 503", async () => {
    expect((await readRoute.POST(post("/abc/read"), ctxFor({ id: "abc" }))).status).toBe(404);
    expect(markOne).not.toHaveBeenCalled();
    markOne.mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    const r = await readRoute.POST(post(`/${ID}/read`), ctxFor({ id: ID }));
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({ error: { code: "not_found" } });
    getPool.mockImplementation(() => null);
    expect((await readRoute.POST(post(`/${ID}/read`), ctxFor({ id: ID }))).status).toBe(503);
  });
});

describe("POST /api/me/notifications/read-all", () => {
  it("200 {updated}; 503 without a pool", async () => {
    const r = await allRoute.POST(post("/read-all"), ctxFor());
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ updated: 2 });
    getPool.mockImplementation(() => null);
    expect((await allRoute.POST(post("/read-all"), ctxFor())).status).toBe(503);
  });
});
