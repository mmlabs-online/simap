import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_FAILURE_CODES, aiFailureStatus } from "@/lib/ai/failure";
import { readAiGenerateResponse } from "@/lib/layout-ai/api";
import { compilePlan } from "@/lib/layout-ai/compile";
import { group, testCtx, testPlan } from "@/lib/layout-ai/test-catalog";
import { checkAiGenerate } from "@/server/ai/limits";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { generateRoomLayout } from "@/server/layout-ai/generate";
import { POST } from "./route";

vi.mock("@/server/ai/limits", async (orig) => ({
  ...(await orig<typeof import("@/server/ai/limits")>()),
  checkAiGenerate: vi.fn(),
}));
vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/layout-ai/generate", () => ({ generateRoomLayout: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const ID = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";
const RUN = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const route = (id = ID) => ({ params: Promise.resolve({ id }) });

const fakeAuth = (roles: string[] = ["simap:admin"]) => {
  vi.stubEnv("MM_IDENTITY_ISSUER", ISSUER);
  globalThis.__simapAuth = {
    issuer: ISSUER,
    deps: {
      verifier: {
        verify: async () => ({
          ok: true,
          identity: { sub: "s1", email: "a@example.com", org: "o1", orgRoles: roles },
        }),
      },
      memberGate: async () => "active" as const,
      log: () => {},
      superAdminRole: null,
      accessAudit: async () => {},
    },
  };
  vi.mocked(getPool).mockReturnValue({} as never);
  vi.mocked(checkAiGenerate).mockResolvedValue({ ok: true });
};
const req = (body: unknown, type = "application/json") =>
  new Request(`http://x/api/rooms/${ID}/layout/ai/generate`, {
    method: "POST",
    headers: { authorization: "Bearer t", "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("AI generate route", () => {
  it("POST goes through withAuth", () => {
    expect((POST as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
  });

  it("a Manager gets 403 forbidden from withAuth and the service is not called", async () => {
    fakeAuth(["simap:manager"]);
    const r = await POST(req({ runId: RUN }), route());
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    expect(generateRoomLayout).not.toHaveBeenCalled();
  });

  it("a non-uuid id is 404; bad JSON, non-JSON and an over-8 KB body are 400", async () => {
    fakeAuth();
    expect((await POST(req({ runId: RUN }), route("nope"))).status).toBe(404);
    for (const r of [
      await POST(req("{"), route()),
      await POST(req("{}", "text/plain"), route()),
      await POST(req(JSON.stringify({ runId: RUN, pad: "x".repeat(9000) })), route()),
    ]) {
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    expect(generateRoomLayout).not.toHaveBeenCalled();
  });

  it("body errors are 400 with the field", async () => {
    fakeAuth();
    const cases: [unknown, string][] = [
      [{ runId: RUN, extra: 1 }, "body"],
      [{ runId: "x" }, "runId"],
      [{ runId: RUN, tried: "a" }, "tried"],
    ];
    for (const [b, field] of cases) {
      const r = await POST(req(b), route());
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request", field } });
    }
    expect(generateRoomLayout).not.toHaveBeenCalled();
  });

  it("503 without a pool", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null as never);
    expect((await POST(req({ runId: RUN }), route())).status).toBe(503);
  });

  it("maps every service result; never 401/403; no-store; the 200 body passes the reader", async () => {
    fakeAuth();
    const layout = {
      ...compilePlan(testPlan({ deskGroups: [group("g1")] }), testCtx(12, 10)).result,
      warnings: [],
      summary: "s",
    };
    const value = {
      runId: RUN,
      baseVersion: 2,
      grid: { w: 12, h: 10 },
      repairRounds: 0,
      degraded: null,
      layout,
    };
    const min = { w: 3, h: 4 };
    const cases: [unknown, number, unknown][] = [
      [{ ok: true, value }, 200, value],
      [{ ok: false, status: 404, code: "not_found" }, 404, { error: { code: "not_found" } }],
      [
        { ok: false, status: 422, code: "ai_prompt_invalid" },
        422,
        { error: { code: "ai_prompt_invalid" } },
      ],
      [
        { ok: false, status: 409, code: "layout_out_of_bounds", min },
        409,
        { error: { code: "layout_out_of_bounds", min } },
      ],
      ...(
        [
          "room_occupied",
          "ai_run_in_progress",
          "ai_not_configured",
          "layout_stale",
          "plan_image_changed",
        ] as const
      ).map((code): [unknown, number, unknown] => [
        { ok: false, status: 409, code },
        409,
        { error: { code } },
      ]),
      ...AI_FAILURE_CODES.map((code): [unknown, number, unknown] => [
        { ok: false, status: aiFailureStatus(code), code },
        aiFailureStatus(code),
        { error: { code } },
      ]),
    ];
    for (const [result, status, body] of cases) {
      vi.mocked(generateRoomLayout).mockResolvedValueOnce(result as never);
      const r = await POST(req({ runId: RUN, tried: [" a "] }), route());
      expect(r.status).toBe(status);
      expect([401, 403]).not.toContain(r.status);
      expect(r.headers.get("cache-control")).toBe("no-store");
      const json = await r.json();
      expect(json).toEqual(body);
      if (status === 200) expect(readAiGenerateResponse(json)).toEqual(value);
    }
    const call = vi.mocked(generateRoomLayout).mock.calls[0]!;
    expect(call.slice(2, 5)).toEqual([
      { sub: "s1" },
      ID,
      { runId: RUN, tried: ["a"], imageVersion: null },
    ]);
    expect(call[5]).toBeInstanceOf(AbortSignal);
  });

  it("imageVersion is passed through; a bad one is 400 with the field", async () => {
    fakeAuth();
    vi.mocked(generateRoomLayout).mockClear();
    const bad = await POST(req({ runId: RUN, imageVersion: 0 }), route());
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: { code: "invalid_request", field: "imageVersion" } });
    vi.mocked(generateRoomLayout).mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "plan_image_changed",
    });
    const r = await POST(req({ runId: RUN, imageVersion: 3 }), route());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "plan_image_changed" } });
    expect(vi.mocked(generateRoomLayout).mock.calls[0]![4]).toEqual({
      runId: RUN,
      tried: [],
      imageVersion: 3,
    });
  });

  it("limiter refused -> 429 ai_rate_limited with Retry-After and no service call; a bad body is 400 first", async () => {
    fakeAuth();
    vi.mocked(checkAiGenerate).mockResolvedValue({ ok: false, retryAfterS: 9 });
    const bad = await POST(req({}), route());
    expect(bad.status).toBe(400);
    expect(checkAiGenerate).not.toHaveBeenCalled();
    const r = await POST(req({ runId: RUN }), route());
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("9");
    expect(await r.json()).toEqual({ error: { code: "ai_rate_limited" } });
    expect(generateRoomLayout).not.toHaveBeenCalled();
  });
});
