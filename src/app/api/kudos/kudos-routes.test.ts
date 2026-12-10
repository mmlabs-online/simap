import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { readKudosBudget, listSentKudos, sendKudos } from "@/server/points/kudos";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { POST as SEND } from "./route";
import { GET as BUDGET } from "./budget/route";
import { GET as SENT } from "./sent/route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/points/kudos", () => ({
  sendKudos: vi.fn(),
  readKudosBudget: vi.fn(),
  listSentKudos: vi.fn(),
}));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };
const U1 = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const U2 = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";

const fakeAuth = (gate: "active" | "deactivated" = "active") => {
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
      memberGate: async () => gate,
      log: () => {},
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
};

const req = (url: string, body?: unknown) =>
  new Request(`http://x${url}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
const good = { memberId: U1, reason: "Thanks", requestId: U2 };
const budget = {
  weeklyBudget: 3,
  used: 1,
  remaining: 2,
  points: 5,
  weekStart: "2026-12-07",
  resetsAt: "2026-12-13T17:00:00.000Z",
};
const kudos = {
  id: U2,
  to: { id: U1, displayName: "Lan" },
  reason: "Thanks",
  points: 5,
  createdAt: "2026-12-09T10:00:00.000000Z",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("kudos routes", () => {
  it("every export goes through withAuth", () => {
    for (const h of [SEND, BUDGET, SENT]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("a deactivated caller gets 403 member_deactivated and no server function runs", async () => {
    fakeAuth("deactivated");
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const r of [
      await SEND(req("/api/kudos", good), ctx),
      await BUDGET(req("/api/kudos/budget"), ctx),
      await SENT(req("/api/kudos/sent"), ctx),
    ]) {
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "member_deactivated" } });
    }
    expect(sendKudos).not.toHaveBeenCalled();
    expect(readKudosBudget).not.toHaveBeenCalled();
    expect(listSentKudos).not.toHaveBeenCalled();
  });

  it("POST: bad JSON, bad keys and bad UUIDs -> 400; bad reason -> 422; the server is not called", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const body of ["{", { ...good, points: 5 }, { ...good, memberId: "x" }]) {
      const r = await SEND(req("/api/kudos", body), ctx);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    const r = await SEND(req("/api/kudos", { ...good, reason: "  " }), ctx);
    expect(r.status).toBe(422);
    expect(await r.json()).toEqual({ error: { code: "invalid_reason" } });
    expect(sendKudos).not.toHaveBeenCalled();
  });

  it("POST: 201 on a new send, 200 on a replay, with {kudos, budget} and no-store; the sender is the token sub", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const status of [201, 200] as const) {
      vi.mocked(sendKudos).mockResolvedValueOnce({ ok: true, status, value: { kudos, budget } });
      const r = await SEND(req("/api/kudos", good), ctx);
      expect(r.status).toBe(status);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual({ kudos, budget });
    }
    expect(vi.mocked(sendKudos).mock.calls[0][2]).toEqual({ sub: "s1", access: "member" });
    expect(vi.mocked(sendKudos).mock.calls[0][3]).toEqual(good);
  });

  it("POST: kudos_budget and kudos_pair_limit bodies carry cap (and remaining 0); no reason or ids", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(sendKudos)
      .mockResolvedValueOnce({ ok: false, status: 422, code: "kudos_budget", cap: 3, remaining: 0 })
      .mockResolvedValueOnce({ ok: false, status: 422, code: "kudos_pair_limit", cap: 2 });
    const a = await SEND(req("/api/kudos", good), ctx);
    expect(a.status).toBe(422);
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect(await a.json()).toEqual({ error: { code: "kudos_budget", cap: 3, remaining: 0 } });
    const b = await SEND(req("/api/kudos", good), ctx);
    expect(b.status).toBe(422);
    expect(await b.json()).toEqual({ error: { code: "kudos_pair_limit", cap: 2 } });
  });

  it("POST: other refusals map through apiError", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    const cases = [
      [{ ok: false, status: 409, code: "points_off" }],
      [{ ok: false, status: 404, code: "not_found" }],
      [{ ok: false, status: 422, code: "self_kudos" }],
      [{ ok: false, status: 422, code: "member_not_assignable" }],
      [{ ok: false, status: 422, code: "no_linked_member" }],
      [{ ok: false, status: 409, code: "not_allowed" }],
    ] as const;
    for (const [c] of cases) {
      vi.mocked(sendKudos).mockResolvedValueOnce(c);
      const r = await SEND(req("/api/kudos", good), ctx);
      expect(r.status).toBe(c.status);
      expect(await r.json()).toEqual({ error: { code: c.code } });
    }
  });

  it("POST and GETs: no pool -> 503", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null as never);
    for (const r of [
      await SEND(req("/api/kudos", good), ctx),
      await BUDGET(req("/api/kudos/budget"), ctx),
      await SENT(req("/api/kudos/sent"), ctx),
    ]) {
      expect(r.status).toBe(503);
    }
  });

  it("GET budget: 200 no-store; 409 points_off; 422 no_linked_member", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(readKudosBudget)
      .mockResolvedValueOnce({ ok: true, value: budget })
      .mockResolvedValueOnce({ ok: false, status: 409, code: "points_off" })
      .mockResolvedValueOnce({ ok: false, status: 422, code: "no_linked_member" });
    const a = await BUDGET(req("/api/kudos/budget"), ctx);
    expect(a.status).toBe(200);
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect(await a.json()).toEqual(budget);
    expect((await BUDGET(req("/api/kudos/budget"), ctx)).status).toBe(409);
    const c = await BUDGET(req("/api/kudos/budget"), ctx);
    expect(c.status).toBe(422);
    expect(await c.json()).toEqual({ error: { code: "no_linked_member" } });
  });

  it("GET sent: bad limit or before -> 400; 200 page; 409 points_off", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const qs of ["limit=0", "limit=51", "limit=x", "before=nope", "limit=1&limit=2"]) {
      const r = await SENT(req(`/api/kudos/sent?${qs}`), ctx);
      expect(r.status).toBe(400);
    }
    expect(listSentKudos).not.toHaveBeenCalled();
    vi.mocked(listSentKudos)
      .mockResolvedValueOnce({ ok: true, value: { items: [kudos], nextCursor: null } })
      .mockResolvedValueOnce({ ok: false, status: 409, code: "points_off" });
    const a = await SENT(req(`/api/kudos/sent?limit=5&before=${U1}`), ctx);
    expect(a.status).toBe(200);
    expect(a.headers.get("cache-control")).toBe("no-store");
    expect(await a.json()).toEqual({ items: [kudos], nextCursor: null });
    expect(vi.mocked(listSentKudos).mock.calls[0][3]).toMatchObject({ limit: 5, before: U1 });
    expect((await SENT(req("/api/kudos/sent"), ctx)).status).toBe(409);
  });
});
