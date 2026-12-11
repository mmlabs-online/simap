import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { createPointsMemberApi } from "./points-member-api";

type Call = [string, RequestInit | undefined];
const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function fake(respond: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher = (async (path: string, init?: RequestInit) => {
    calls.push([path, init]);
    return respond();
  }) as unknown as ApiFetch;
  return { api: createPointsMemberApi(fetcher), calls };
}

const PAGE = { items: [], nextCursor: null };
const PRICES = { musicUploadPrice: 1, musicQueuePrice: 1, musicSkipPrice: 2 };
const BAL = { month: "2026-12", spend: 5, earnedThisMonth: 5, earnedAllTime: 9 };
const ID = "11111111-1111-4111-8111-111111111111";

describe("myHistory limit", () => {
  it("sends the given limit and keeps 20 by default", async () => {
    const a = fake(() => jsonRes(PAGE));
    await a.api.myHistory(undefined, 50);
    await a.api.myHistory("c1", 50);
    await a.api.myHistory();
    expect(a.calls.map((c) => c[0])).toEqual([
      "/api/points/me/history?limit=50",
      "/api/points/me/history?limit=50&before=c1",
      "/api/points/me/history?limit=20",
    ]);
  });
});

describe("paths", () => {
  it("builds paths and query strings", async () => {
    const a = fake(() => jsonRes(PAGE));
    await a.api.myHistory();
    await a.api.myHistory("c/1");
    await a.api.granted(ID, "x y");
    await a.api.adminHistory(ID);
    expect(a.calls.map((c) => c[0])).toEqual([
      "/api/points/me/history?limit=20",
      "/api/points/me/history?limit=20&before=c%2F1",
      `/api/points/granted?memberId=${ID}&limit=20&before=x%20y`,
      `/api/admin/points/members/${ID}/history?limit=20`,
    ]);
    const b = fake(() => jsonRes({ ...BAL, member: { id: ID, displayName: "L", active: true } }));
    expect((await b.api.adminMember(ID)).ok).toBe(true);
    expect(b.calls[0][0]).toBe(`/api/admin/points/members/${ID}`);
    expect(await fake(() => jsonRes(BAL)).api.me()).toMatchObject({ ok: true, status: 200 });
    expect(await fake(() => jsonRes({ enabled: true, ...PRICES })).api.settings()).toMatchObject({
      ok: true,
    });
    expect(
      await fake(() =>
        jsonRes({ perGrantCap: 50, monthlyBudget: 300, used: 0, remaining: 300 }),
      ).api.limits(),
    ).toMatchObject({ ok: true });
  });
});

describe("posts", () => {
  it("settings(): a body with a missing, fractional or out-of-range price is rejected as unreadable", async () => {
    for (const patch of [
      { musicSkipPrice: undefined },
      { musicQueuePrice: 1.5 },
      { musicUploadPrice: -1 },
      { musicSkipPrice: 1001 },
      { musicUploadPrice: "1" },
    ]) {
      const r = await fake(() => jsonRes({ enabled: true, ...PRICES, ...patch })).api.settings();
      expect(r).toEqual({ ok: false, code: "internal", status: 200 });
    }
    const zero = await fake(() =>
      jsonRes({ enabled: true, ...PRICES, musicSkipPrice: 0 }),
    ).api.settings();
    expect(zero.ok).toBe(true);
  });

  it("grant and reverse send exactly the input keys; 201 and 200 are both ok", async () => {
    const entry = { id: ID, amount: 20 };
    for (const status of [201, 200]) {
      const a = fake(() => jsonRes({ entry }, status));
      const r = await a.api.grant({ memberId: ID, amount: 20, reason: "x", requestId: ID });
      expect(r).toEqual({ ok: true, value: { entry }, status });
      const [path, init] = a.calls[0];
      expect(path).toBe("/api/points/grants");
      expect(init?.method).toBe("POST");
      expect(Object.keys(JSON.parse(String(init?.body))).sort()).toEqual(
        ["amount", "memberId", "reason", "requestId"].sort(),
      );
    }
    const b = fake(() => jsonRes({ entry: { id: ID, amount: -20 } }, 201));
    await b.api.reverse({ ledgerId: ID, reason: "x", requestId: ID });
    expect(b.calls[0][0]).toBe("/api/admin/points/reversals");
    expect(Object.keys(JSON.parse(String(b.calls[0][1]?.body))).sort()).toEqual([
      "ledgerId",
      "reason",
      "requestId",
    ]);
  });
});

describe("errors", () => {
  it("grant_limit keeps limit, cap and remaining", async () => {
    const a = fake(() =>
      jsonRes({ error: { code: "grant_limit", limit: "monthly", cap: 50, remaining: 10 } }, 422),
    );
    expect(await a.api.grant({ memberId: ID, amount: 20, reason: "x", requestId: ID })).toEqual({
      ok: false,
      code: "grant_limit",
      status: 422,
      limit: "monthly",
      cap: 50,
      remaining: 10,
    });
  });

  it("malformed 2xx is internal; access errors and throws have status null", async () => {
    expect(await fake(() => jsonRes({ nope: 1 })).api.me()).toEqual({
      ok: false,
      code: "internal",
      status: 200,
    });
    const signedOut = createPointsMemberApi((async () => {
      throw new ApiAccessError("signed_out");
    }) as unknown as ApiFetch);
    expect(await signedOut.me()).toEqual({ ok: false, code: "unauthenticated", status: null });
    const down = createPointsMemberApi((async () => {
      throw new Error("x");
    }) as unknown as ApiFetch);
    expect(await down.me()).toEqual({ ok: false, code: "unavailable", status: null });
    await expect(down.profileCheck()).resolves.toBeUndefined();
  });

  it("profileCheck posts without a body", async () => {
    const a = fake(() => new Response(null, { status: 204 }));
    await a.api.profileCheck();
    expect(a.calls[0][0]).toBe("/api/points/profile-check");
    expect(a.calls[0][1]?.method).toBe("POST");
  });

  it("ranking: GET with the month; a malformed body is internal", async () => {
    const body = { which: "previous", month: "2026-11", items: [], own: null };
    const a = fake(() => jsonRes(body));
    expect(await a.api.ranking("previous")).toEqual({ ok: true, value: body, status: 200 });
    expect(a.calls[0][0]).toBe("/api/points/ranking?month=previous");
    expect(await fake(() => jsonRes({ items: [] })).api.ranking("current")).toEqual({
      ok: false,
      code: "internal",
      status: 200,
    });
  });
});

describe("wardrobe shop", () => {
  const UNLOCK = {
    unlock: { itemId: "a/b", price: 250, unlockedAt: "2026-12-10T00:00:00Z" },
    spend: 50,
  };

  it("unlockItem posts exactly { requestId } to the encoded item path; 201 and 200 are ok", async () => {
    for (const status of [201, 200]) {
      const a = fake(() => jsonRes(UNLOCK, status));
      expect(await a.api.unlockItem("a/b", ID)).toEqual({ ok: true, value: UNLOCK, status });
      expect(a.calls[0][0]).toBe("/api/wardrobe-items/a%2Fb/unlock");
      expect(a.calls[0][1]?.method).toBe("POST");
      expect(JSON.parse(String(a.calls[0][1]?.body))).toEqual({ requestId: ID });
    }
  });

  it("unlockItem keeps code and status of a refusal; malformed 2xx is internal; network error has status null", async () => {
    const err = (code: string, status: number) => jsonRes({ error: { code } }, status);
    expect(await fake(() => err("not_enough_points", 422)).api.unlockItem("x", ID)).toEqual({
      ok: false,
      code: "not_enough_points",
      status: 422,
    });
    expect(await fake(() => err("already_unlocked", 409)).api.unlockItem("x", ID)).toEqual({
      ok: false,
      code: "already_unlocked",
      status: 409,
    });
    expect(await fake(() => jsonRes({ spend: 1 }, 201)).api.unlockItem("x", ID)).toEqual({
      ok: false,
      code: "internal",
      status: 201,
    });
    const down = createPointsMemberApi((async () => {
      throw new Error("x");
    }) as unknown as ApiFetch);
    expect(await down.unlockItem("x", ID)).toEqual({
      ok: false,
      code: "unavailable",
      status: null,
    });
  });

  it("ownedItems: GET the unlocks path and read itemIds; a non-array is internal", async () => {
    const a = fake(() => jsonRes({ itemIds: ["a", "b"] }));
    expect(await a.api.ownedItems()).toMatchObject({ ok: true, value: { itemIds: ["a", "b"] } });
    expect(a.calls[0][0]).toBe("/api/me/wardrobe-unlocks");
    expect(await fake(() => jsonRes({ itemIds: "a" })).api.ownedItems()).toMatchObject({
      ok: false,
      code: "internal",
    });
  });
});
