import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_FAILURE_CODES, aiFailureStatus } from "@/lib/ai/failure";
import { takeAiCall } from "@/server/ai/limits";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { saveRoomSize } from "@/server/layout/resize";
import { suggestRoomSize } from "@/server/layout-ai/size";
import { POST, PUT } from "./route";

vi.mock("@/server/ai/limits", async (orig) => ({
  ...(await orig<typeof import("@/server/ai/limits")>()),
  takeAiCall: vi.fn(),
}));
vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/layout/resize", () => ({ saveRoomSize: vi.fn() }));
vi.mock("@/server/layout-ai/size", () => ({ suggestRoomSize: vi.fn() }));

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
  vi.mocked(takeAiCall).mockResolvedValue({ ok: true });
};
const req = (method: string, body: unknown, type = "application/json") =>
  new Request(`http://x/api/rooms/${ID}/layout/ai/size`, {
    method,
    headers: { authorization: "Bearer t", "content-type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

describe("AI size routes", () => {
  it("POST and PUT go through withAuth", () => {
    for (const h of [POST, PUT]) {
      expect((h as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    }
  });

  it("a Manager gets 403 forbidden from withAuth and no service runs", async () => {
    fakeAuth(["simap:manager"]);
    const save = { w: 8, h: 6, baseVersion: 1 };
    for (const r of [
      await POST(req("POST", { prompt: "x" }), route()),
      await PUT(req("PUT", save), route()),
    ]) {
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    }
    expect(suggestRoomSize).not.toHaveBeenCalled();
    expect(saveRoomSize).not.toHaveBeenCalled();
  });

  it("a non-uuid id is 404; bad JSON, wrong keys and an over-8 KB body are 400 with the field", async () => {
    fakeAuth();
    expect((await POST(req("POST", { prompt: "x" }), route("nope"))).status).toBe(404);
    for (const body of ["{", "x".repeat(9000)]) {
      const r = await POST(req("POST", body), route());
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
    }
    const p = await POST(req("POST", { prompt: "x", extra: 1 }), route());
    expect(await p.json()).toEqual({ error: { code: "invalid_request", field: "body" } });
    expect((await POST(req("POST", "{}", "text/plain"), route())).status).toBe(400);
    expect(suggestRoomSize).not.toHaveBeenCalled();
  });

  it("a 2,000-emoji prompt passes the body cap", async () => {
    fakeAuth();
    const r = await POST(req("POST", { prompt: "😀".repeat(2000) }), route());
    expect(r.status).not.toBe(400);
    expect(suggestRoomSize).toHaveBeenCalled();
  });

  it("503 without a pool", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null as never);
    expect((await POST(req("POST", { prompt: "x" }), route())).status).toBe(503);
  });

  it("POST: success, prompt_invalid body, and every refusal map to their status; never 401/403; no-store", async () => {
    fakeAuth();
    const size = {
      runId: RUN,
      w: 8,
      h: 6,
      adjusted: false,
      reason: "r",
      sizeReason: "s",
      room: { w: 5, h: 5, saved: false, minW: 1, minH: 1, layoutVersion: 0 },
    };
    const cases: [unknown, number, unknown][] = [
      [{ ok: true, value: size }, 200, size],
      [
        { ok: false, status: 422, code: "ai_prompt_invalid", reason: "poem", runId: RUN },
        422,
        { error: { code: "ai_prompt_invalid", reason: "poem", runId: RUN } },
      ],
      [
        { ok: false, status: 409, code: "room_occupied" },
        409,
        { error: { code: "room_occupied" } },
      ],
      [
        { ok: false, status: 409, code: "plan_image_changed" },
        409,
        { error: { code: "plan_image_changed" } },
      ],
      [
        { ok: false, status: 409, code: "ai_run_in_progress" },
        409,
        { error: { code: "ai_run_in_progress" } },
      ],
      [
        { ok: false, status: 409, code: "ai_not_configured" },
        409,
        { error: { code: "ai_not_configured" } },
      ],
      [{ ok: false, status: 404, code: "not_found" }, 404, { error: { code: "not_found" } }],
      ...AI_FAILURE_CODES.map((code): [unknown, number, unknown] => [
        { ok: false, status: aiFailureStatus(code), code },
        aiFailureStatus(code),
        { error: { code } },
      ]),
    ];
    for (const [result, status, body] of cases) {
      vi.mocked(suggestRoomSize).mockResolvedValueOnce(result as never);
      const r = await POST(req("POST", { prompt: " hello " }), route());
      expect(r.status).toBe(status);
      expect([401, 403]).not.toContain(r.status);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect(await r.json()).toEqual(body);
    }
    const call = vi.mocked(suggestRoomSize).mock.calls[0];
    expect(call.slice(2, 5)).toEqual([{ sub: "s1" }, ID, { prompt: "hello", imageVersion: null }]);
  });

  it("imageVersion is passed through; a bad one is 400 with the field before the limiter", async () => {
    fakeAuth();
    vi.mocked(suggestRoomSize).mockClear();
    vi.mocked(takeAiCall).mockClear();
    const bad = await POST(req("POST", { prompt: "hi", imageVersion: "x" }), route());
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: { code: "invalid_request", field: "imageVersion" } });
    expect(takeAiCall).not.toHaveBeenCalled();
    expect(suggestRoomSize).not.toHaveBeenCalled();
    vi.mocked(suggestRoomSize).mockResolvedValueOnce({
      ok: false,
      status: 409,
      code: "plan_image_changed",
    });
    const r = await POST(req("POST", { prompt: "hi", imageVersion: 3 }), route());
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: { code: "plan_image_changed" } });
    expect(vi.mocked(suggestRoomSize).mock.calls[0]![4]).toEqual({
      prompt: "hi",
      imageVersion: 3,
    });
  });

  describe("PUT", () => {
    const body = { w: 8, h: 6, baseVersion: 2 };

    it("a non-uuid id is 404; bad JSON, non-JSON and a 1,025-byte body are 400; the service is not called", async () => {
      fakeAuth();
      expect((await PUT(req("PUT", body), route("nope"))).status).toBe(404);
      for (const r of [
        await PUT(req("PUT", "{"), route()),
        await PUT(req("PUT", "{}", "text/plain"), route()),
        await PUT(req("PUT", JSON.stringify({ ...body, pad: "x".repeat(1025) })), route()),
      ]) {
        expect(r.status).toBe(400);
        expect(await r.json()).toEqual({ error: { code: "invalid_request" } });
      }
      expect(saveRoomSize).not.toHaveBeenCalled();
    });

    it("a validation failure is 400 with the field", async () => {
      fakeAuth();
      const w = await PUT(req("PUT", { ...body, w: 0 }), route());
      expect(w.status).toBe(400);
      expect(await w.json()).toEqual({ error: { code: "invalid_request", field: "w" } });
      const x = await PUT(req("PUT", { ...body, extra: 1 }), route());
      expect(await x.json()).toEqual({ error: { code: "invalid_request", field: "body" } });
      expect(saveRoomSize).not.toHaveBeenCalled();
    });

    it("503 without a pool", async () => {
      fakeAuth();
      vi.mocked(getPool).mockReturnValue(null as never);
      expect((await PUT(req("PUT", body), route())).status).toBe(503);
    });

    it("maps every saveRoomSize result; never 401/403; no-store", async () => {
      fakeAuth();
      const value = { w: 8, h: 6, layoutVersion: 3, changed: true };
      const min = { w: 5, h: 4 };
      const cases: [unknown, number, unknown][] = [
        [{ ok: true, value }, 200, value],
        [{ ok: false, status: 404, code: "not_found" }, 404, { error: { code: "not_found" } }],
        [
          { ok: false, status: 409, code: "layout_stale" },
          409,
          { error: { code: "layout_stale" } },
        ],
        [
          { ok: false, status: 409, code: "layout_out_of_bounds", min },
          409,
          { error: { code: "layout_out_of_bounds", min } },
        ],
        [
          { ok: false, status: 409, code: "layout_out_of_bounds" },
          409,
          { error: { code: "layout_out_of_bounds" } },
        ],
      ];
      for (const [result, status, expected] of cases) {
        vi.mocked(saveRoomSize).mockResolvedValueOnce(result as never);
        const r = await PUT(req("PUT", body), route());
        expect(r.status).toBe(status);
        expect([401, 403]).not.toContain(r.status);
        expect(r.headers.get("cache-control")).toBe("no-store");
        expect(await r.json()).toEqual(expected);
      }
      expect(vi.mocked(saveRoomSize).mock.calls[0].slice(2)).toEqual(["s1", ID, body]);
    });
  });

  it("limiter refused -> 429 ai_rate_limited with Retry-After and no service call; PUT never consults it", async () => {
    fakeAuth();
    vi.mocked(takeAiCall).mockResolvedValue({ ok: false, retryAfterS: 42 });
    const r = await POST(req("POST", { prompt: "a room" }), route());
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("42");
    expect(await r.json()).toEqual({ error: { code: "ai_rate_limited" } });
    expect(takeAiCall).toHaveBeenCalledWith(expect.anything(), expect.anything(), "size");
    expect(suggestRoomSize).not.toHaveBeenCalled();
    expect((await POST(req("POST", { prompt: "a room" }), route("nope"))).status).toBe(404);
    vi.mocked(takeAiCall).mockClear();
    vi.mocked(saveRoomSize).mockResolvedValue({
      ok: false,
      status: 404,
      code: "not_found",
    } as never);
    await PUT(req("PUT", { w: 8, h: 6, baseVersion: 1 }), route());
    expect(takeAiCall).not.toHaveBeenCalled();
  });
});
