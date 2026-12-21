import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { sendGift } from "@/server/points/gifts";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { POST } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/points/gifts", () => ({ sendGift: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };
const U1 = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const U2 = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";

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
  new Request("http://x/api/points/gifts", {
    method: "POST",
    headers: { authorization: "Bearer t", "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const good = { memberId: U1, amount: 5, requestId: U2, message: "Thanks" };
const value = {
  gift: {
    id: U2,
    to: { id: U1, displayName: "Lan" },
    amount: 5,
    message: "Thanks",
    createdAt: "2026-12-21T10:00:00.000000Z",
  },
  spend: 5,
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("POST /api/points/gifts", () => {
  it("goes through withAuth", () => {
    expect((POST as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
  });

  it("201 and 200 pass the service value through with no-store; the service gets sub and access from the token", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const status of [201, 200] as const) {
      vi.mocked(sendGift).mockResolvedValueOnce({ ok: true, status, value });
      const res = await POST(req(good), ctx);
      expect(res.status).toBe(status);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual(value);
    }
    expect(vi.mocked(sendGift).mock.calls[0][2]).toEqual({ sub: "s1", access: "member" });
    expect(vi.mocked(sendGift).mock.calls[0][3]).toEqual(good);
  });

  it("400 for bad JSON and wrong shape; 422 for amount and message; the service never runs", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const body of ["{", { ...good, extra: 1 }, { ...good, amount: "5" }]) {
      const res = await POST(req(body), ctx);
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("invalid_request");
    }
    const a = await POST(req({ ...good, amount: 0 }), ctx);
    expect(a.status).toBe(422);
    expect((await a.json()).error.code).toBe("invalid_points");
    const m = await POST(req({ ...good, message: "x".repeat(201) }), ctx);
    expect(m.status).toBe(422);
    expect((await m.json()).error.code).toBe("invalid_gift_message");
    expect(sendGift).not.toHaveBeenCalled();
  });

  it("503 without a pool", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null as never);
    const res = await POST(req(good), ctx);
    expect(res.status).toBe(503);
    expect(sendGift).not.toHaveBeenCalled();
  });

  it("service refusals map to their status and code", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    const cases = [
      { status: 409, code: "points_off" },
      { status: 409, code: "not_allowed" },
      { status: 422, code: "self_gift" },
      { status: 422, code: "not_found" },
      { status: 422, code: "not_enough_points" },
      { status: 422, code: "no_linked_member" },
      { status: 422, code: "member_not_assignable" },
    ] as const;
    for (const c of cases) {
      vi.mocked(sendGift).mockResolvedValueOnce({ ok: false, ...c } as never);
      const res = await POST(req(good), ctx);
      expect(res.status).toBe(c.status);
      expect((await res.json()).error.code).toBe(c.code);
    }
  });
});
