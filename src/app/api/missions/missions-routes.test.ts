import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import {
  claimMission,
  closeMission,
  createMission,
  decideClaims,
  editMission,
  listManagedMissions,
  listMissions,
  listOwnClaims,
  readMissionDetail,
  withdrawClaim,
} from "@/server/points/missions";
import { GET as LIST, POST as CREATE } from "./route";
import { GET as MANAGE } from "./manage/route";
import { GET as MY_CLAIMS } from "./my-claims/route";
import { GET as DETAIL, PATCH as EDIT } from "./[id]/route";
import { POST as CLOSE } from "./[id]/close/route";
import { POST as DECIDE } from "./[id]/claims/decide/route";
import { POST as CLAIM } from "./[id]/claims/route";
import { DELETE as WITHDRAW } from "./[id]/claims/mine/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/points/missions", () => ({
  claimMission: vi.fn(),
  closeMission: vi.fn(),
  createMission: vi.fn(),
  decideClaims: vi.fn(),
  editMission: vi.fn(),
  listManagedMissions: vi.fn(),
  listMissions: vi.fn(),
  listOwnClaims: vi.fn(),
  readMissionDetail: vi.fn(),
  withdrawClaim: vi.fn(),
}));

const ISSUER = "https://api.mmlabs.online";
const ID = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const idCtx = (id: string) => ({ params: Promise.resolve({ id }) });
const noCtx = { params: Promise.resolve({}) };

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
const USER = "simap:user";
const MANAGER = "simap:manager";

const req = (url: string, method = "GET", body?: unknown) =>
  new Request(`http://x${url}`, {
    method,
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

const DECIDE_BODY = { decision: "approve", claimIds: [ID] };
const GOOD = { title: "Survey", rewardPoints: 5 };

describe("missions routes", () => {
  it("every export goes through withAuth", () => {
    for (const h of [
      LIST,
      CREATE,
      MANAGE,
      MY_CLAIMS,
      DETAIL,
      EDIT,
      CLOSE,
      CLAIM,
      WITHDRAW,
      DECIDE,
    ]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("a User gets 403 forbidden on create, edit, close, decide and manage; services not called", async () => {
    fakeAuth([USER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const rs = [
      await CREATE(req("/api/missions", "POST", GOOD), noCtx),
      await EDIT(req(`/api/missions/${ID}`, "PATCH", { title: "x" }), idCtx(ID)),
      await CLOSE(req(`/api/missions/${ID}/close`, "POST"), idCtx(ID)),
      await MANAGE(req("/api/missions/manage"), noCtx),
      await DECIDE(req(`/api/missions/${ID}/claims/decide`, "POST", DECIDE_BODY), idCtx(ID)),
    ];
    for (const r of rs) {
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    }
    for (const f of [createMission, editMission, closeMission, decideClaims, listManagedMissions]) {
      expect(f).not.toHaveBeenCalled();
    }
  });

  it("a User may read, claim and withdraw; the service gets the ctx sub, tier and access", async () => {
    fakeAuth([USER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const page = { items: [], nextCursor: null };
    vi.mocked(listMissions).mockResolvedValue({ ok: true, value: { ...page, waiting: null } });
    vi.mocked(listOwnClaims).mockResolvedValue({ ok: true, value: page });
    vi.mocked(readMissionDetail).mockResolvedValue({ ok: true, status: 200, value: {} as never });
    vi.mocked(claimMission).mockResolvedValue({ ok: true, status: 201, value: {} as never });
    vi.mocked(withdrawClaim).mockResolvedValue({ ok: true, status: 200, value: {} as never });
    const rs = [
      await LIST(req("/api/missions"), noCtx),
      await MY_CLAIMS(req("/api/missions/my-claims"), noCtx),
      await DETAIL(req(`/api/missions/${ID}`), idCtx(ID)),
      await CLAIM(req(`/api/missions/${ID}/claims`, "POST"), idCtx(ID)),
      await WITHDRAW(req(`/api/missions/${ID}/claims/mine`, "DELETE"), idCtx(ID)),
    ];
    expect(rs.map((r) => r.status)).toEqual([200, 200, 200, 201, 200]);
    for (const r of rs) expect(r.headers.get("cache-control")).toBe("no-store");
    const who = expect.objectContaining({ sub: "s1", tier: "user", access: "member" });
    expect(claimMission).toHaveBeenCalledWith({}, expect.anything(), who, ID);
    expect(withdrawClaim).toHaveBeenCalledWith({}, expect.anything(), who, ID);
    expect(listMissions).toHaveBeenCalledWith({}, expect.anything(), who, {
      limit: 20,
      before: null,
      memberId: null,
    });
  });

  it("non-UUID [id] answers 404 without touching the pool; no pool answers 503", async () => {
    fakeAuth([MANAGER]);
    for (const r of [
      await DETAIL(req("/api/missions/x"), idCtx("x")),
      await EDIT(req("/api/missions/x", "PATCH", { title: "x" }), idCtx("x")),
      await CLOSE(req("/api/missions/x/close", "POST"), idCtx("x")),
      await CLAIM(req("/api/missions/x/claims", "POST"), idCtx("x")),
      await WITHDRAW(req("/api/missions/x/claims/mine", "DELETE"), idCtx("x")),
    ]) {
      expect(r.status).toBe(404);
      expect(await r.json()).toEqual({ error: { code: "not_found" } });
    }
    expect(getPool).not.toHaveBeenCalled();
    vi.mocked(getPool).mockReturnValue(null as never);
    expect((await DETAIL(req(`/api/missions/${ID}`), idCtx(ID))).status).toBe(503);
    expect((await CREATE(req("/api/missions", "POST", GOOD), noCtx)).status).toBe(503);
  });

  it("validator failures map to 400 or 422 with the field; the service is not called", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const post = (b: unknown) => CREATE(req("/api/missions", "POST", b), noCtx);
    expect((await post("{nope")).status).toBe(400);
    expect((await post({ ...GOOD, extra: 1 })).status).toBe(400);
    const t = await post({ ...GOOD, title: "" });
    expect(t.status).toBe(422);
    expect(await t.json()).toEqual({ error: { code: "invalid_mission", field: "title" } });
    const p = await post({ ...GOOD, rewardPoints: 0 });
    expect(p.status).toBe(422);
    expect(await p.json()).toEqual({ error: { code: "invalid_points" } });
    expect((await EDIT(req(`/api/missions/${ID}`, "PATCH", {}), idCtx(ID))).status).toBe(400);
    expect((await LIST(req("/api/missions?limit=0"), noCtx)).status).toBe(400);
    expect(createMission).not.toHaveBeenCalled();
    expect(editMission).not.toHaveBeenCalled();
  });

  it("each service refusal maps to its status and code", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const cases = [
      [409, "points_off"],
      [404, "not_found"],
      [409, "not_allowed"],
      [409, "mission_closed"],
      [409, "already_claimed"],
      [409, "claim_not_pending"],
      [422, "own_mission"],
      [422, "no_linked_member"],
      [422, "member_not_assignable"],
    ] as const;
    for (const [status, code] of cases) {
      const refusal = { ok: false, status, code } as never;
      vi.mocked(claimMission).mockResolvedValue(refusal);
      const r = await CLAIM(req(`/api/missions/${ID}/claims`, "POST"), idCtx(ID));
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error: { code } });
    }
    vi.mocked(createMission).mockResolvedValue({
      ok: false,
      status: 422,
      code: "grant_limit",
      limit: "per_grant",
      cap: 50,
      remaining: null,
    });
    const g = await CREATE(req("/api/missions", "POST", { ...GOOD, rewardPoints: 51 }), noCtx);
    expect(g.status).toBe(422);
    expect(await g.json()).toEqual({
      error: { code: "grant_limit", limit: "per_grant", cap: 50, remaining: null },
    });
  });

  it("create validates the due date against the UTC+7 day", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.useFakeTimers({ now: new Date("2026-12-09T17:00:00Z"), toFake: ["Date"] });
    const r = await CREATE(req("/api/missions", "POST", { ...GOOD, dueDate: "2026-12-09" }), noCtx);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "invalid_mission", field: "dueDate" } });
    expect(createMission).not.toHaveBeenCalled();
  });

  it("create answers 201, edit and close 200, all no-store", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const value = { mission: { id: ID } } as never;
    vi.mocked(createMission).mockResolvedValue({ ok: true, status: 201, value });
    vi.mocked(editMission).mockResolvedValue({ ok: true, status: 200, value });
    vi.mocked(closeMission).mockResolvedValue({ ok: true, status: 200, value });
    const rs = [
      await CREATE(req("/api/missions", "POST", GOOD), noCtx),
      await EDIT(req(`/api/missions/${ID}`, "PATCH", { title: "x" }), idCtx(ID)),
      await CLOSE(req(`/api/missions/${ID}/close`, "POST"), idCtx(ID)),
    ];
    expect(rs.map((r) => r.status)).toEqual([201, 200, 200]);
    for (const r of rs) {
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ mission: { id: ID } });
    }
    expect(createMission).toHaveBeenCalledWith(
      {},
      expect.anything(),
      { sub: "s1", tier: "manager", access: "member" },
      GOOD,
    );
  });

  it("decide: validator errors map to 400 / 422, success returns the report no-store", async () => {
    fakeAuth([MANAGER]);
    vi.mocked(getPool).mockReturnValue({} as never);
    const url = `/api/missions/${ID}/claims/decide`;
    const post = (b: unknown) => DECIDE(req(url, "POST", b), idCtx(ID));
    expect((await post({ decision: "x", claimIds: [ID] })).status).toBe(400);
    const empty = await post({ decision: "approve", claimIds: [] });
    expect(empty.status).toBe(422);
    expect(await empty.json()).toEqual({ error: { code: "invalid_request" } });
    const note = await post({ ...DECIDE_BODY, note: "a\nb" });
    expect(await note.json()).toEqual({ error: { code: "invalid_reason" } });
    expect((await DECIDE(req(url, "POST", DECIDE_BODY), idCtx("nope"))).status).toBe(404);
    expect(decideClaims).not.toHaveBeenCalled();
    const report = { decision: "approve", requested: 1, done: [], skipped: [], remaining: 5 };
    vi.mocked(decideClaims).mockResolvedValue({ ok: true, status: 200, value: report as never });
    const ok = await post(DECIDE_BODY);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(await ok.json()).toEqual(report);
    expect(decideClaims).toHaveBeenCalledWith(
      {},
      expect.anything(),
      { sub: "s1", tier: "manager", access: "member" },
      ID,
      { decision: "approve", claimIds: [ID], note: null },
    );
    vi.mocked(decideClaims).mockResolvedValue({ ok: false, status: 409, code: "not_allowed" });
    expect((await post(DECIDE_BODY)).status).toBe(409);
  });
});
