import { afterEach, describe, expect, it, vi } from "vitest";
import { POINTS_DEFAULTS, withLegacyBudgetKey } from "@/lib/points/settings";
import { getPool } from "@/server/db/pool";
import { settleXidachQuietly } from "@/server/xidach/settle";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { listMemberHistory, readMemberPoints } from "@/server/points/history";
import { holdAllCookies, readEventHold, returnHeldCookies } from "@/server/points/event-hold";
import { setEarnersHidden } from "@/server/points/earners-hidden";
import { reversePoints } from "@/server/points/reversals";
import { readPointsSettingsAdmin, savePointsSettings } from "@/server/points/settings-write";
import { POST as RETURN } from "./event-hold/return/route";
import { GET as HOLD_GET, POST as HOLD } from "./event-hold/route";
import { GET as MEMBER } from "./members/[id]/route";
import { PUT as EARNERS_HIDDEN } from "./members/[id]/earners-hidden/route";
import { GET as MEMBER_HISTORY } from "./members/[id]/history/route";
import { POST as REVERSE } from "./reversals/route";
import { GET as SETTINGS_GET, PUT as SETTINGS_PUT } from "./settings/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/points/history", () => ({
  readMemberPoints: vi.fn(),
  listMemberHistory: vi.fn(),
}));
vi.mock("@/server/points/reversals", () => ({ reversePoints: vi.fn() }));
vi.mock("@/server/points/earners-hidden", () => ({ setEarnersHidden: vi.fn() }));
vi.mock("@/server/points/event-hold", () => ({
  holdAllCookies: vi.fn(),
  readEventHold: vi.fn(),
  returnHeldCookies: vi.fn(),
}));
vi.mock("@/server/xidach/settle", () => ({ settleXidachQuietly: vi.fn() }));
vi.mock("@/server/points/settings-write", () => ({
  readPointsSettingsAdmin: vi.fn(),
  savePointsSettings: vi.fn(),
}));

const ISSUER = "https://api.mmlabs.online";
const U1 = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const U2 = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const ctx = { params: Promise.resolve({}) };
const idCtx = (id: string) => ({ params: Promise.resolve({ id }) });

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
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
};

const req = (url: string, method = "GET", body?: unknown) =>
  new Request(`http://x${url}`, {
    method,
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("admin points routes", () => {
  it("every export goes through withAuth", () => {
    for (const h of [
      MEMBER,
      MEMBER_HISTORY,
      EARNERS_HIDDEN,
      REVERSE,
      SETTINGS_GET,
      SETTINGS_PUT,
      HOLD_GET,
      HOLD,
      RETURN,
    ]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("a Manager gets 403 forbidden on every admin route before the service mocks", async () => {
    fakeAuth(["simap:manager"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const rs = [
      await SETTINGS_GET(req("/x"), ctx),
      await SETTINGS_PUT(req("/x", "PUT", POINTS_DEFAULTS), ctx),
      await REVERSE(req("/x", "POST", { ledgerId: U1, reason: "r", requestId: U2 }), ctx),
      await MEMBER(req("/x"), idCtx(U1)),
      await MEMBER_HISTORY(req("/x"), idCtx(U1)),
      await EARNERS_HIDDEN(req("/x", "PUT", { hidden: true }), idCtx(U1)),
      await HOLD_GET(req("/x"), ctx),
      await HOLD(req("/x", "POST", { requestId: U1 }), ctx),
      await RETURN(req("/x", "POST", { holdId: U1 }), ctx),
    ];
    for (const r of rs) {
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    }
    for (const m of [
      readPointsSettingsAdmin,
      savePointsSettings,
      reversePoints,
      readMemberPoints,
      listMemberHistory,
      setEarnersHidden,
      readEventHold,
      holdAllCookies,
      returnHeldCookies,
    ]) {
      expect(m).not.toHaveBeenCalled();
    }
  });

  it("non-uuid [id] -> 404; bad list query -> 400; points_off -> 409", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    expect((await MEMBER(req("/x"), idCtx("nope"))).status).toBe(404);
    expect((await MEMBER_HISTORY(req("/x"), idCtx("nope"))).status).toBe(404);
    expect((await MEMBER_HISTORY(req("/x?limit=99"), idCtx(U1))).status).toBe(400);
    vi.mocked(readMemberPoints).mockResolvedValue({ ok: false, status: 409, code: "points_off" });
    const r = await MEMBER(req("/x"), idCtx(U1));
    expect([r.status, await r.json()]).toEqual([409, { error: { code: "points_off" } }]);
    vi.mocked(listMemberHistory).mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await MEMBER_HISTORY(req("/x"), idCtx(U1))).status).toBe(404);
  });

  it("PUT earners-hidden: 404 non-uuid id, 400 bad body, 409/404 from the service, 200 with the verified sub", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const put = (id: string, body: unknown) => EARNERS_HIDDEN(req("/x", "PUT", body), idCtx(id));
    expect((await put("nope", { hidden: true })).status).toBe(404);
    for (const body of ["{nope", {}, { hidden: "true" }, { hidden: true, orgId: U2 }]) {
      expect((await put(U1, body)).status).toBe(400);
    }
    expect(setEarnersHidden).not.toHaveBeenCalled();
    vi.mocked(setEarnersHidden).mockResolvedValue({ ok: false, status: 409, code: "points_off" });
    expect((await put(U1, { hidden: true })).status).toBe(409);
    vi.mocked(setEarnersHidden).mockResolvedValue({ ok: false, status: 404, code: "not_found" });
    expect((await put(U1, { hidden: true })).status).toBe(404);
    vi.mocked(setEarnersHidden).mockResolvedValue({ ok: true, earnersHidden: true });
    const ok = await put(U1, { hidden: true });
    expect([ok.status, await ok.json()]).toEqual([200, { earnersHidden: true }]);
    expect(setEarnersHidden).toHaveBeenLastCalledWith({}, expect.anything(), "s1", U1, true);
  });

  it("PUT settings: 400 bad body, 422 invalid_points, 200 saved with the verified sub", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    expect((await SETTINGS_PUT(req("/x", "PUT", "{nope"), ctx)).status).toBe(400);
    expect((await SETTINGS_PUT(req("/x", "PUT", { enabled: true }), ctx)).status).toBe(400);
    const bad = await SETTINGS_PUT(req("/x", "PUT", { ...POINTS_DEFAULTS, kudosPoints: 0 }), ctx);
    expect([bad.status, await bad.json()]).toEqual([422, { error: { code: "invalid_points" } }]);
    expect(savePointsSettings).not.toHaveBeenCalled();
    const view = { settings: POINTS_DEFAULTS, updatedAt: null, updatedBy: null };
    vi.mocked(savePointsSettings).mockResolvedValue(view);
    const ok = await SETTINGS_PUT(req("/x", "PUT", POINTS_DEFAULTS), ctx);
    // the deprecated alias rides along (D209)
    expect([ok.status, await ok.json()]).toEqual([
      200,
      { ...view, settings: withLegacyBudgetKey(POINTS_DEFAULTS) },
    ]);
    // a body with the legacy key saves the weekly field
    const { managerWeeklyBudget, ...rest } = POINTS_DEFAULTS;
    const legacyKey = await SETTINGS_PUT(
      req("/x", "PUT", { ...rest, managerMonthlyBudget: managerWeeklyBudget }),
      ctx,
    );
    expect(legacyKey.status).toBe(200);
    expect(vi.mocked(savePointsSettings).mock.calls.at(-1)?.[3]).toEqual(POINTS_DEFAULTS);
    const both = await SETTINGS_PUT(
      req("/x", "PUT", { ...POINTS_DEFAULTS, managerMonthlyBudget: 1 }),
      ctx,
    );
    expect(both.status).toBe(400);
    expect(savePointsSettings).toHaveBeenCalledWith({}, expect.anything(), "s1", POINTS_DEFAULTS);
    // SIM-191: the 14 legacy keys are accepted, exactly one new key is not, checkinPoints is range checked.
    const { checkinOn: _o, checkinPoints: _p, ...legacy } = POINTS_DEFAULTS;
    expect((await SETTINGS_PUT(req("/x", "PUT", legacy), ctx)).status).toBe(200);
    expect(savePointsSettings).toHaveBeenLastCalledWith({}, expect.anything(), "s1", legacy);
    expect((await SETTINGS_PUT(req("/x", "PUT", { ...legacy, checkinOn: true }), ctx)).status).toBe(
      400,
    );
    const zero = await SETTINGS_PUT(
      req("/x", "PUT", { ...POINTS_DEFAULTS, checkinPoints: 0 }),
      ctx,
    );
    expect([zero.status, await zero.json()]).toEqual([422, { error: { code: "invalid_points" } }]);
    // SIM-197: the three price keys are optional as a group and range checked (0-1000).
    const {
      musicUploadPrice: _u,
      musicQueuePrice: _q,
      musicSkipPrice: _s,
      ...noPrices
    } = POINTS_DEFAULTS;
    expect((await SETTINGS_PUT(req("/x", "PUT", noPrices), ctx)).status).toBe(200);
    expect(savePointsSettings).toHaveBeenLastCalledWith({}, expect.anything(), "s1", noPrices);
    expect(
      (await SETTINGS_PUT(req("/x", "PUT", { ...noPrices, musicUploadPrice: 1 }), ctx)).status,
    ).toBe(400);
    for (const bad of [1001, -1, 1.5]) {
      const r = await SETTINGS_PUT(
        req("/x", "PUT", { ...POINTS_DEFAULTS, musicSkipPrice: bad }),
        ctx,
      );
      expect([r.status, await r.json()]).toEqual([422, { error: { code: "invalid_points" } }]);
    }
    const free = { ...POINTS_DEFAULTS, musicUploadPrice: 0 };
    expect((await SETTINGS_PUT(req("/x", "PUT", free), ctx)).status).toBe(200);
  });

  it("reversal: 201 / replay 200 / 404 / 409 / 422 mapping; invalid reason -> 422; extra key -> 400", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const body = { ledgerId: U1, reason: "Mistake", requestId: U2 };
    const entry = { id: "e" } as never;
    vi.mocked(reversePoints)
      .mockResolvedValueOnce({ ok: true, status: 201, entry })
      .mockResolvedValueOnce({ ok: true, status: 200, entry })
      .mockResolvedValueOnce({ ok: false, status: 404, code: "not_found" })
      .mockResolvedValueOnce({ ok: false, status: 409, code: "already_reversed" })
      .mockResolvedValueOnce({ ok: false, status: 422, code: "not_reversible" });
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await REVERSE(req("/x", "POST", body), ctx)).status);
    expect(statuses).toEqual([201, 200, 404, 409, 422]);
    expect(reversePoints).toHaveBeenCalledWith({}, expect.anything(), { sub: "s1" }, body);
    const r = await REVERSE(req("/x", "POST", { ...body, reason: " " }), ctx);
    expect([r.status, await r.json()]).toEqual([422, { error: { code: "invalid_reason" } }]);
    expect((await REVERSE(req("/x", "POST", { ...body, amount: 5 }), ctx)).status).toBe(400);
    expect(reversePoints).toHaveBeenCalledTimes(5);
  });

  it("event hold: status mapping, no-store, sub from the token; extra key or non-uuid -> 400", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const hold = { id: U1, heldAt: "2026-12-24T00:00:00.000Z", members: 2 };
    vi.mocked(readEventHold).mockResolvedValue(hold);
    const got = await HOLD_GET(req("/x"), ctx);
    expect([got.status, got.headers.get("cache-control"), await got.json()]).toEqual([
      200,
      "no-store",
      { hold },
    ]);

    vi.mocked(holdAllCookies)
      .mockResolvedValueOnce({ ok: true, status: 201, hold })
      .mockResolvedValueOnce({ ok: true, status: 200, hold: null })
      .mockResolvedValueOnce({ ok: false, status: 409, code: "points_off" })
      .mockResolvedValueOnce({ ok: false, status: 409, code: "not_allowed" });
    const statuses = [];
    for (let i = 0; i < 4; i++) {
      statuses.push((await HOLD(req("/x", "POST", { requestId: U2 }), ctx)).status);
    }
    expect(statuses).toEqual([201, 200, 409, 409]);
    expect(holdAllCookies).toHaveBeenCalledWith({}, expect.anything(), { sub: "s1" }, U2);

    vi.mocked(returnHeldCookies)
      .mockResolvedValueOnce({ ok: true, status: 200, hold: null })
      .mockResolvedValueOnce({ ok: false, status: 404, code: "not_found" })
      .mockResolvedValueOnce({ ok: false, status: 409, code: "points_off" });
    const back = [];
    for (let i = 0; i < 3; i++) {
      back.push((await RETURN(req("/x", "POST", { holdId: U1 }), ctx)).status);
    }
    expect(back).toEqual([200, 404, 409]);
    expect(returnHeldCookies).toHaveBeenCalledWith({}, expect.anything(), { sub: "s1" }, U1);

    for (const bad of ["{nope", {}, { requestId: "x" }, { requestId: U1, sub: "other" }]) {
      expect((await HOLD(req("/x", "POST", bad), ctx)).status).toBe(400);
    }
    for (const bad of ["{nope", {}, { holdId: "x" }, { holdId: U1, sub: "other" }]) {
      expect((await RETURN(req("/x", "POST", bad), ctx)).status).toBe(400);
    }
    expect(holdAllCookies).toHaveBeenCalledTimes(4);
    expect(returnHeldCookies).toHaveBeenCalledTimes(3);
  });

  it("event hold: the xì dách resolver runs before the hold, not on the return; 409 xidach_running", async () => {
    fakeAuth(["simap:admin"]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const order: string[] = [];
    vi.mocked(settleXidachQuietly).mockImplementation(async () => void order.push("settle"));
    vi.mocked(holdAllCookies).mockImplementation(async () => {
      order.push("hold");
      return { ok: false, status: 409, code: "xidach_running" };
    });
    const r = await HOLD(req("/x", "POST", { requestId: U2 }), ctx);
    expect([r.status, await r.json()]).toEqual([409, { error: { code: "xidach_running" } }]);
    expect(order).toEqual(["settle", "hold"]);
    expect(vi.mocked(settleXidachQuietly).mock.lastCall!.slice(1)).toEqual([
      expect.objectContaining({ orgId: "o1" }),
      "all",
    ]);
    vi.mocked(returnHeldCookies).mockResolvedValue({ ok: true, status: 200, hold: null });
    await RETURN(req("/x", "POST", { holdId: U1 }), ctx);
    expect(settleXidachQuietly).toHaveBeenCalledTimes(1);
  });
});
