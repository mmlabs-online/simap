import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const mentions = vi.fn();
const notifications = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/unread-mentions", () => ({
  countMyUnreadMentions: (...a: unknown[]) => mentions(...a),
}));
vi.mock("@/server/notifications/read", () => ({
  countMyUnreadByKind: (...a: unknown[]) => notifications(...a),
}));

const route = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const authz = { authorization: "Bearer t" };
const ID = "55555555-5555-4555-8555-555555555555";
const ctx = { params: Promise.resolve({}) };
const get = (qs = "", h: Record<string, string> = authz) =>
  new Request(`http://x/api/me/unread-summary${qs}`, { headers: h });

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
  mentions.mockReset().mockResolvedValue(2);
  notifications.mockReset().mockResolvedValue({ unread: 3, chatMention: 0 });
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/me/unread-summary", () => {
  it("200 {mentions, notifications} no-store; passes scope, sub, access, tier, excludeRoom", async () => {
    const r = await route.GET(get(`?excludeRoom=${ID}`), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ mentions: 2, notifications: 3 });
    expect(mentions).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ orgId: "o1" }),
      "s1",
      "member",
      "user",
      ID,
    );
    await route.GET(get(), ctx);
    expect(mentions).toHaveBeenLastCalledWith(
      {},
      expect.objectContaining({ orgId: "o1" }),
      "s1",
      "member",
      "user",
      null,
    );
  });
  it("notifications excludes chat_mention rows (unread 3, chatMention 1 -> 2)", async () => {
    notifications.mockResolvedValue({ unread: 3, chatMention: 1 });
    const r = await route.GET(get(), ctx);
    expect(await r.json()).toEqual({ mentions: 2, notifications: 2 });
  });
  it("400 on a bad excludeRoom before any service call; 503 without a pool; 401 from the wrapper", async () => {
    expect((await route.GET(get("?excludeRoom=nope"), ctx)).status).toBe(400);
    expect(mentions).not.toHaveBeenCalled();
    expect(notifications).not.toHaveBeenCalled();
    expect((await route.GET(get("", {}), ctx)).status).toBe(401);
    getPool.mockImplementation(() => null);
    expect((await route.GET(get(), ctx)).status).toBe(503);
  });
});
