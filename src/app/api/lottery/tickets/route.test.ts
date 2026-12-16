import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { buyTickets } from "@/server/lottery/buy";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { POST } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/lottery/buy", () => ({ buyTickets: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };
const R = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const D = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const good = { requestId: R, drawId: D, numbers: ["007"] };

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
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
};
const req = (body: unknown) =>
  new Request("http://x/api/lottery/tickets", {
    method: "POST",
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("POST /api/lottery/tickets", () => {
  it("goes through withAuth", () => {
    expect((POST as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
  });

  it("400 invalid_request on bad JSON and on a validator refusal; nothing is called", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const b of ["{", { ...good, extra: 1 }, { ...good, numbers: [] }]) {
      const r = await POST(req(b), ctx);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(buyTickets).not.toHaveBeenCalled();
  });

  it("accepts a 500-number body (readJson size limit)", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    const numbers = Array.from({ length: 500 }, (_, i) => String(i).padStart(3, "0"));
    vi.mocked(buyTickets).mockResolvedValue({ ok: false, status: 422, code: "number_taken" });
    const r = await POST(req({ ...good, numbers }), ctx);
    expect(r.status).toBe(422);
    expect(buyTickets).toHaveBeenCalledOnce();
  });

  it("503 unavailable without a pool", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null as never);
    const r = await POST(req(good), ctx);
    expect(r.status).toBe(503);
    expect(buyTickets).not.toHaveBeenCalled();
  });

  it("201 on a first buy, 200 on a replay, with no-store; the caller comes from the token", async () => {
    fakeAuth();
    const pool = {};
    vi.mocked(getPool).mockReturnValue(pool as never);
    const value = { drawId: D, drawNo: 1, tickets: [], charged: 10, balance: 5 };
    for (const replay of [false, true]) {
      vi.mocked(buyTickets).mockResolvedValueOnce({ ok: true, replay, value });
      const r = await POST(req(good), ctx);
      expect(r.status).toBe(replay ? 200 : 201);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual(value);
    }
    const [p, scope, caller, input] = vi.mocked(buyTickets).mock.calls[0]!;
    expect(p).toBe(pool);
    expect(scope).toMatchObject({ orgId: "o1" });
    expect(caller).toEqual({ sub: "s1", access: "member", tier: "user" });
    expect(input).toEqual({ ...good, expectedPrice: null });
  });

  it("extras for ticket_cap and draw_closed; other refusals carry the code only, never 401/403", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    const next = { id: D, drawNo: 2, salesCloseAt: "a", drawAt: "b", ticketPrice: 10 };
    const cases = [
      [
        { ok: false, status: 422, code: "ticket_cap", cap: 500, remaining: 1 },
        422,
        { code: "ticket_cap", cap: 500, remaining: 1 },
      ],
      [{ ok: false, status: 409, code: "draw_closed", next }, 409, { code: "draw_closed", next }],
      [
        { ok: false, status: 409, code: "draw_closed", next: null },
        409,
        { code: "draw_closed", next: null },
      ],
      [{ ok: false, status: 409, code: "no_kiosk" }, 409, { code: "no_kiosk" }],
      [{ ok: false, status: 422, code: "too_far" }, 422, { code: "too_far" }],
      [{ ok: false, status: 404, code: "not_found" }, 404, { code: "not_found" }],
    ] as const;
    for (const [result, status, error] of cases) {
      vi.mocked(buyTickets).mockResolvedValueOnce(result as never);
      const r = await POST(req(good), ctx);
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error });
    }
  });
});
