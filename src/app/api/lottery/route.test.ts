import { afterEach, describe, expect, it, vi } from "vitest";
import { getPool } from "@/server/db/pool";
import { settleDue } from "@/server/lottery/settle";
import { readLotteryState } from "@/server/lottery/state";
import { GET } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/lottery/settle", () => ({ settleDue: vi.fn(), logSettleFailure: vi.fn() }));
vi.mock("@/server/lottery/state", () => ({ readLotteryState: vi.fn() }));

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
const req = () => new Request("http://x/api/lottery", { headers: { authorization: "Bearer t" } });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("GET /api/lottery", () => {
  it("503 unavailable without a pool", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null);
    const r = await GET(req(), ctx);
    expect(r.status).toBe(503);
    expect(settleDue).not.toHaveBeenCalled();
  });

  it("calls settleDue then readLotteryState with settling from settleDue; 200, no-store", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(settleDue).mockResolvedValue({ settling: true });
    vi.mocked(readLotteryState).mockResolvedValue({ marker: 1 } as never);
    const r = await GET(req(), ctx);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ marker: 1 });
    expect(vi.mocked(readLotteryState).mock.calls[0]![4]).toEqual({ settling: true });
  });

  it("settleDue throws: logs through logSettleFailure only and still answers 200 with the state", async () => {
    fakeAuth();
    const { logSettleFailure } = await import("@/server/lottery/settle");
    vi.mocked(getPool).mockReturnValue({} as never);
    const err = Object.assign(new Error("secret row"), { code: "23514" });
    vi.mocked(settleDue).mockRejectedValue(err);
    vi.mocked(readLotteryState).mockResolvedValue({ marker: 2 } as never);
    const r = await GET(req(), ctx);
    expect(r.status).toBe(200);
    expect(logSettleFailure).toHaveBeenCalledWith(err);
    expect(vi.mocked(readLotteryState).mock.calls[0]![4]).toEqual({ settling: false });
    expect(await r.text()).not.toContain("secret row");
  });
});
