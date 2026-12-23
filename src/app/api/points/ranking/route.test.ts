import { afterEach, describe, expect, it, vi } from "vitest";
import type { RankingDto } from "@/lib/points/ranking";
import { getPool } from "@/server/db/pool";
import { readRanking } from "@/server/points/ranking";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { GET } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/points/ranking", () => ({ readRanking: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ctx = { params: Promise.resolve({}) };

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
const req = (qs = "") =>
  new Request(`http://x/api/points/ranking${qs}`, { headers: { authorization: "Bearer t" } });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/points/ranking", () => {
  it("goes through withAuth", () => {
    expect((GET as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
  });

  it("missing, unknown, repeated board and old ?month= are 400 and the service is not called", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    for (const qs of ["", "?board=x", "?board=richest&board=earners", "?month=current"]) {
      const res = await GET(req(qs), ctx);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(readRanking).not.toHaveBeenCalled();
  });

  it("points_off is 409", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(readRanking).mockResolvedValue({ ok: false, status: 409, code: "points_off" });
    const res = await GET(req("?board=richest"), ctx);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: "points_off" } });
  });

  it("an event board is passed to the service; not_allowed is 409", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(readRanking).mockResolvedValue({ ok: false, status: 409, code: "not_allowed" });
    const res = await GET(req("?board=eventRichest"), ctx);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: { code: "not_allowed" } });
    expect(vi.mocked(readRanking).mock.calls[0][4]).toBe("eventRichest");
  });

  it("200 with no-store; the verified sub and access and the board are passed", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    const value: RankingDto = {
      board: "earners",
      weekStart: "2026-12-14",
      items: [],
      own: null,
    };
    vi.mocked(readRanking).mockResolvedValue({ ok: true, value });
    const res = await GET(req("?board=earners"), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(value);
    const args = vi.mocked(readRanking).mock.calls[0];
    expect(args[2]).toBe("s1");
    expect(args[3]).toBe("member");
    expect(args[4]).toBe("earners");
  });
});
