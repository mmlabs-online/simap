import { describe, expect, it } from "vitest";
import { ApiAccessError, type ApiFetch } from "@/lib/api/fetch";
import { toPublicSettings } from "@/lib/points/history";
import { POINTS_DEFAULTS } from "@/lib/points/settings";
import { createPointsMemberApi, readPublicSettings } from "./points-member-api";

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
    const h = fake(() => jsonRes({ earnersHidden: true }));
    expect(await h.api.setEarnersHidden(ID, true)).toEqual({ ok: true, value: true, status: 200 });
    expect(h.calls[0][0]).toBe(`/api/admin/points/members/${ID}/earners-hidden`);
    expect(h.calls[0][1]).toMatchObject({ method: "PUT", body: JSON.stringify({ hidden: true }) });
    expect(await fake(() => jsonRes(BAL)).api.me()).toMatchObject({ ok: true, status: 200 });
    expect(await fake(() => jsonRes({ enabled: true, ...PRICES })).api.settings()).toMatchObject({
      ok: true,
    });
    expect(
      await fake(() =>
        jsonRes({ perGrantCap: 50, weeklyBudget: 300, used: 0, remaining: 300 }),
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
    const expected = {
      ok: false,
      code: "grant_limit",
      status: 422,
      limit: "weekly",
      cap: 50,
      remaining: 10,
    };
    // "monthly" (a previous server) and "weekly" both read as "weekly"
    expect(await a.api.grant({ memberId: ID, amount: 20, reason: "x", requestId: ID })).toEqual(
      expected,
    );
    const b = fake(() =>
      jsonRes({ error: { code: "grant_limit", limit: "weekly", cap: 50, remaining: 10 } }, 422),
    );
    expect(await b.api.grant({ memberId: ID, amount: 20, reason: "x", requestId: ID })).toEqual(
      expected,
    );
  });

  it("limits: the legacy monthlyBudget key reads as weeklyBudget", async () => {
    const a = fake(() => jsonRes({ perGrantCap: 50, monthlyBudget: 300, used: 5, remaining: 295 }));
    expect(await a.api.limits()).toMatchObject({
      ok: true,
      value: { perGrantCap: 50, weeklyBudget: 300, used: 5, remaining: 295 },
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

  it("ranking(board): GET ?board=earners; another board, an old monthly body or a bad weekStart is internal", async () => {
    const body = { board: "earners", weekStart: "2026-12-14", items: [], own: null };
    const a = fake(() => jsonRes(body));
    expect(await a.api.ranking("earners")).toEqual({ ok: true, value: body, status: 200 });
    expect(a.calls[0][0]).toBe("/api/points/ranking?board=earners");
    const internal = { ok: false, code: "internal", status: 200 };
    const bad = [
      { ...body, board: "spenders" },
      { which: "current", month: "2026-12", items: [], own: null },
      { ...body, weekStart: "Monday" },
      { ...body, weekStart: undefined },
    ];
    for (const b of bad)
      expect(await fake(() => jsonRes(b)).api.ranking("earners")).toEqual(internal);
    const rich = { board: "richest", weekStart: null, items: [], own: null };
    expect((await fake(() => jsonRes(rich)).api.ranking("richest")).ok).toBe(true);
    const event = { board: "eventRichest", weekStart: null, items: [], own: null };
    const e = fake(() => jsonRes(event));
    expect(await e.api.ranking("eventRichest")).toEqual({ ok: true, value: event, status: 200 });
    expect(e.calls[0][0]).toBe("/api/points/ranking?board=eventRichest");
  });
});

describe("gift (PTS-16)", () => {
  const GIFT = {
    gift: { id: ID, to: { id: ID, displayName: "An" }, amount: 20, message: null, createdAt: "x" },
    spend: 30,
  };
  const input = { memberId: ID, amount: 20, requestId: ID, message: "Hi" };

  it("posts the exact body to the gifts path; 201 and 200 are ok", async () => {
    for (const status of [201, 200]) {
      const a = fake(() => jsonRes(GIFT, status));
      expect(await a.api.gift(input)).toEqual({ ok: true, value: GIFT, status });
      expect(a.calls[0][0]).toBe("/api/points/gifts");
      expect(a.calls[0][1]?.method).toBe("POST");
      expect(JSON.parse(String(a.calls[0][1]?.body))).toEqual(input);
    }
  });

  it("keeps the code and status of a refusal; malformed 2xx is internal; network error has status null", async () => {
    const err = (code: string, status: number) => jsonRes({ error: { code } }, status);
    expect(await fake(() => err("not_enough_points", 422)).api.gift(input)).toEqual({
      ok: false,
      code: "not_enough_points",
      status: 422,
    });
    expect(await fake(() => jsonRes({ spend: 1 }, 201)).api.gift(input)).toEqual({
      ok: false,
      code: "internal",
      status: 201,
    });
    const down = createPointsMemberApi((async () => {
      throw new Error("x");
    }) as unknown as ApiFetch);
    expect(await down.gift(input)).toEqual({ ok: false, code: "unavailable", status: null });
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

  it("unlockItem posts expectedPrice when given", async () => {
    const a = fake(() => jsonRes(UNLOCK, 201));
    await a.api.unlockItem("x", ID, 250);
    expect(JSON.parse(String(a.calls[0][1]?.body))).toEqual({ requestId: ID, expectedPrice: 250 });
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

describe("publicSettings", () => {
  const PUBLIC = toPublicSettings(POINTS_DEFAULTS);

  it("publicSettings: valid body → the 17 keys only", async () => {
    const a = fake(() => jsonRes({ ...PUBLIC, managerGrantCap: 777, foo: 1 }));
    const r = await a.api.publicSettings();
    expect(a.calls[0]?.[0]).toBe("/api/points/settings");
    expect(r.ok && Object.keys(r.value).sort()).toEqual(Object.keys(PUBLIC).sort());
    expect(Object.keys(PUBLIC)).toHaveLength(17);
  });

  it("publicSettings: eventRankingOn is kept; a previous server's body without it reads false", () => {
    expect(readPublicSettings({ ...PUBLIC, eventRankingOn: true })?.eventRankingOn).toBe(true);
    const { eventRankingOn: _drop, ...previous } = PUBLIC;
    expect(readPublicSettings(previous)?.eventRankingOn).toBe(false);
  });

  it("publicSettings: accepts values above the old maximums (pair 50, sends 200)", () => {
    expect(
      readPublicSettings({ ...PUBLIC, kudosPairLimit: 50, kudosWeeklyBudget: 200 }),
    ).toMatchObject({
      kudosPairLimit: 50,
      kudosWeeklyBudget: 200,
    });
  });

  it("publicSettings: rejects a bad body", async () => {
    const bad: [string, Record<string, unknown>][] = [
      ["missing key", { ...PUBLIC, kudosPoints: undefined }],
      ["boolean as string", { ...PUBLIC, enabled: "true" }],
      ["non-integer points", { ...PUBLIC, checkinPoints: 1.5 }],
      ["points 1001", { ...PUBLIC, profileCompletePoints: 1001 }],
      ["cutoff 541", { ...PUBLIC, checkinCutoffMinutes: 541 }],
      ["cutoff -15", { ...PUBLIC, checkinCutoffMinutes: -15 }],
      ["cutoff 1440", { ...PUBLIC, checkinCutoffMinutes: 1440 }],
      ["price -1", { ...PUBLIC, musicSkipPrice: -1 }],
      ["price 1001", { ...PUBLIC, musicQueuePrice: 1001 }],
      ["budget -1", { ...PUBLIC, kudosWeeklyBudget: -1 }],
      ["budget above integer", { ...PUBLIC, kudosWeeklyBudget: 2147483648 }],
      ["pair limit 0", { ...PUBLIC, kudosPairLimit: 0 }],
    ];
    for (const [name, body] of bad) {
      const a = fake(() => jsonRes(body));
      expect(await a.api.publicSettings(), name).toMatchObject({ ok: false, code: "internal" });
      expect(readPublicSettings(body), name).toBeUndefined();
    }
  });

  it("settings() is unchanged (still accepts a body with only enabled + prices)", async () => {
    const a = fake(() => jsonRes({ enabled: true, ...PRICES }));
    expect((await a.api.settings()).ok).toBe(true);
  });
});

describe("lotteryRules", () => {
  const body = (o: Record<string, unknown> = {}) => ({
    enabled: true,
    pointsOn: true,
    settings: { intervalMinutes: 90, ticketPrice: 10, showWinnerNames: false },
    ...o,
  });
  it("reads GET /api/lottery: on only when enabled and points on", async () => {
    const a = fake(() => jsonRes(body()));
    expect(await a.api.lotteryRules()).toMatchObject({
      ok: true,
      value: { on: { intervalMinutes: 90, ticketPrice: 10 } },
    });
    expect(a.calls[0]![0]).toBe("/api/lottery");
    for (const o of [{ enabled: false }, { pointsOn: false }]) {
      const b = fake(() => jsonRes(body(o)));
      expect(await b.api.lotteryRules()).toMatchObject({ ok: true, value: { on: null } });
    }
  });
  it("readLotteryRule reads twoDigitPrize (absent or bad -> 0)", async () => {
    const withPrize = (v: unknown) =>
      fake(() =>
        jsonRes(body({ settings: { intervalMinutes: 90, ticketPrice: 10, twoDigitPrize: v } })),
      ).api.lotteryRules();
    expect(await withPrize(100)).toMatchObject({ value: { on: { twoDigitPrize: 100 } } });
    expect(await withPrize(0)).toMatchObject({ value: { on: { twoDigitPrize: 0 } } });
    expect(await withPrize("100")).toMatchObject({ value: { on: { twoDigitPrize: 0 } } });
    expect(await fake(() => jsonRes(body())).api.lotteryRules()).toMatchObject({
      value: { on: { twoDigitPrize: 0 } },
    });
  });
  it("a body with only intervalHours (no intervalMinutes) is not ok", async () => {
    const a = fake(() =>
      jsonRes(body({ settings: { intervalHours: 6, ticketPrice: 10, showWinnerNames: false } })),
    );
    expect((await a.api.lotteryRules()).ok).toBe(false);
  });
  it("bad body or an error is not ok", async () => {
    expect(
      (
        await fake(() =>
          jsonRes(body({ settings: { intervalMinutes: 1.5, ticketPrice: 10 } })),
        ).api.lotteryRules()
      ).ok,
    ).toBe(false);
    expect((await fake(() => jsonRes({}, 500)).api.lotteryRules()).ok).toBe(false);
  });
});

describe("bulk grant calls", () => {
  it("GET reads the preview, ownMemberId may be null", async () => {
    const a = fake(() => jsonRes({ recipients: 42, ownMemberId: null }));
    expect(await a.api.bulkGrantPreview()).toEqual({
      ok: true,
      status: 200,
      value: { recipients: 42, ownMemberId: null },
    });
    expect(a.calls[0][0]).toBe("/api/points/grants/bulk");
    expect(a.calls[0][1]).toBeUndefined();
    const bad = await fake(() =>
      jsonRes({ recipients: "x", ownMemberId: null }),
    ).api.bulkGrantPreview();
    expect(bad).toMatchObject({ ok: false, code: "internal" });
  });
  it("POST sends the body as given and reads the report", async () => {
    const body = { all: true as const, amount: 5, reason: "ok", requestId: "r1" };
    const a = fake(() => jsonRes({ granted: 2, skipped: [{ id: ID, code: "inactive" }] }));
    const r = await a.api.bulkGrant(body);
    expect(r).toMatchObject({ ok: true, value: { granted: 2 } });
    expect(a.calls[0][0]).toBe("/api/points/grants/bulk");
    expect(a.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(String(a.calls[0][1]?.body))).toEqual(body);
  });
  it("rejects a malformed report", async () => {
    const body = { all: true as const, amount: 5, reason: "ok", requestId: "r1" };
    for (const bad of [{ skipped: [] }, { granted: 1, skipped: [{ id: 3 }] }, { granted: 1 }]) {
      expect(await fake(() => jsonRes(bad)).api.bulkGrant(body)).toMatchObject({
        ok: false,
        code: "internal",
      });
    }
  });
  it("a 422 grant_limit keeps limit and cap", async () => {
    const a = fake(() =>
      jsonRes(
        { error: { code: "grant_limit", limit: "per_grant", cap: 500, remaining: null } },
        422,
      ),
    );
    expect(await a.api.bulkGrant({ all: true, amount: 9, reason: "x", requestId: "r" })).toEqual({
      ok: false,
      code: "grant_limit",
      status: 422,
      limit: "per_grant",
      cap: 500,
      remaining: null,
    });
  });
});
