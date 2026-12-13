import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";

const getPool = vi.fn<() => unknown>(() => ({}));
const unlockItem = vi.fn();
const listOwnUnlockedItemIds = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/points/unlock", () => ({
  unlockItem: (...a: unknown[]) => unlockItem(...a),
  listOwnUnlockedItemIds: (...a: unknown[]) => listOwnUnlockedItemIds(...a),
}));

const { POST } = await import("./[id]/unlock/route");
const { GET } = await import("../me/wardrobe-unlocks/route");

const ISSUER = "https://api.mmlabs.online";
const ITEM = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const RID = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";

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

const post = (id: string, body: unknown, type = "application/json") =>
  POST(
    new Request(`http://x/api/wardrobe-items/${id}/unlock`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { authorization: "Bearer t", "content-type": type },
    }),
    { params: Promise.resolve({ id }) },
  );
const get = () =>
  GET(new Request("http://x/api/me/wardrobe-unlocks", { headers: { authorization: "Bearer t" } }), {
    params: Promise.resolve({}),
  });

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  unlockItem.mockReset();
  listOwnUnlockedItemIds.mockReset();
  fakeAuth();
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

describe("wardrobe unlock routes", () => {
  it("both handlers are wrapped by withAuth", () => {
    for (const h of [POST, GET]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("no token -> 401 and the service is not called", async () => {
    globalThis.__simapAuth = undefined;
    expect((await post(ITEM, { requestId: RID })).status).toBe(401);
    expect((await get()).status).toBe(401);
    expect(unlockItem).not.toHaveBeenCalled();
    expect(listOwnUnlockedItemIds).not.toHaveBeenCalled();
  });

  it("POST: non-uuid id -> 404; bad body -> 400; the service is not called", async () => {
    expect((await post("nope", { requestId: RID })).status).toBe(404);
    for (const r of [
      await post(ITEM, { requestId: RID }, "text/plain"),
      await post(ITEM, "{nope"),
      await post(ITEM, {}),
      await post(ITEM, { requestId: RID, price: 1 }),
      await post(ITEM, { requestId: "nope" }),
      await post(ITEM, { requestId: RID, expectedPrice: 0 }),
      await post(ITEM, { requestId: RID, expectedPrice: 10001 }),
      await post(ITEM, { requestId: RID, expectedPrice: "5" }),
    ]) {
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(unlockItem).not.toHaveBeenCalled();
  });

  it("POST: 201 and 200 pass the body and status through, no-store; the service gets scope, sub, id, input", async () => {
    const value = {
      unlock: { itemId: ITEM, price: 5, unlockedAt: "2026-12-10T00:00:00.000000Z" },
      spend: 3,
    };
    for (const status of [201, 200]) {
      unlockItem.mockResolvedValue({ ok: true, status, value });
      const r = await post(ITEM, { requestId: RID });
      expect(r.status).toBe(status);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual(value);
    }
    const a = unlockItem.mock.calls.at(-1)!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a[2]).toEqual({ sub: "s1", access: "member" });
    expect(a.slice(3)).toEqual([ITEM, { requestId: RID, expectedPrice: null }]);
    await post(ITEM, { requestId: RID, expectedPrice: 5 });
    expect(unlockItem.mock.calls.at(-1)!.slice(3)).toEqual([
      ITEM,
      { requestId: RID, expectedPrice: 5 },
    ]);
  });

  it("POST: every service refusal keeps its status and code and is never 401/403", async () => {
    for (const [status, code] of [
      [409, "points_off"],
      [422, "no_linked_member"],
      [422, "member_not_assignable"],
      [404, "not_found"],
      [409, "not_allowed"],
      [422, "not_allowed"],
      [409, "already_unlocked"],
      [409, "price_changed"],
      [422, "not_enough_points"],
    ] as const) {
      unlockItem.mockResolvedValue({ ok: false, status, code });
      const r = await post(ITEM, { requestId: RID });
      expect(r.status).toBe(status);
      expect([401, 403]).not.toContain(r.status);
      expect(await r.json()).toEqual({ error: { code } });
    }
  });

  it("GET: 200 { itemIds }, no-store; no pool -> 503", async () => {
    listOwnUnlockedItemIds.mockResolvedValue({ itemIds: [ITEM] });
    const r = await get();
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ itemIds: [ITEM] });
    getPool.mockImplementation(() => null);
    expect((await get()).status).toBe(503);
  });
});
