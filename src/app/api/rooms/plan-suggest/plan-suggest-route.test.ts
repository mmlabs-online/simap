import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_FAILURE_CODES, aiFailureStatus } from "@/lib/ai/failure";
import { PLAN_SUGGEST_BODY_MAX } from "@/lib/validate/plan-suggest";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { suggestNewRoom } from "@/server/layout-ai/plan-suggest";
import { jpegOf, pngOf } from "@/test/photo-fixtures";
import { POST } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/layout-ai/plan-suggest", () => ({ suggestNewRoom: vi.fn() }));

const ISSUER = "https://api.mmlabs.online";
const RUN = "7a1d9e2f-3c4b-4a5d-8e6f-0a1b2c3d4e5f";
const ROOM = "0b3f2c1e-5d4a-4b8e-9c7a-1f2e3d4c5b6a";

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
};
const b64 = (b: Uint8Array) => Buffer.from(b).toString("base64");
const png = pngOf(40, 30);
const payload = (over: Record<string, unknown> = {}) => ({
  prompt: "Phòng họp",
  image: { type: "image/png", data: b64(png) },
  ...over,
});
const req = (body: unknown, type = "application/json", headers: HeadersInit = {}) =>
  new Request("http://x/api/rooms/plan-suggest", {
    method: "POST",
    headers: { authorization: "Bearer t", "content-type": type, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const ctx = { params: Promise.resolve({}) };
const post = (r: Request) => POST(r, ctx as never);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  globalThis.__simapAuth = undefined;
});

const value = {
  runId: RUN,
  roomId: ROOM,
  imageSha256: "ab".repeat(32),
  code: "C1",
  name: "Room",
  codeTaken: false,
  w: 8,
  h: 6,
  adjusted: false,
  reason: "r",
  sizeReason: "s",
};

describe("POST /api/rooms/plan-suggest", () => {
  it("goes through withAuth; a Manager gets 403 and nothing runs", async () => {
    expect((POST as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    fakeAuth(["simap:manager"]);
    const r = await post(req(payload()));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: { code: "forbidden" } });
    expect(getPool).not.toHaveBeenCalled();
    expect(suggestNewRoom).not.toHaveBeenCalled();
  });

  it("bad JSON, wrong content type, wrong keys -> 400 body; bad prompt -> 400 prompt; nothing called", async () => {
    fakeAuth();
    for (const r of [
      await post(req("{")),
      await post(req(payload(), "text/plain")),
      await post(req(payload({ extra: 1 }))),
    ]) {
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: { code: "invalid_request", field: "body" } });
    }
    const p = await post(req(payload({ prompt: " " })));
    expect(p.status).toBe(400);
    expect(await p.json()).toEqual({ error: { code: "invalid_request", field: "prompt" } });
    expect(getPool).not.toHaveBeenCalled();
    expect(suggestNewRoom).not.toHaveBeenCalled();
  });

  it("image 422s come before the pool and the service", async () => {
    fakeAuth();
    const big = {
      prompt: "x",
      image: { type: "image/png", data: "A".repeat(PLAN_SUGGEST_BODY_MAX) },
    };
    const cases: [Request, string][] = [
      [
        req(payload(), "application/json", { "content-length": String(PLAN_SUGGEST_BODY_MAX + 1) }),
        "image_too_large",
      ],
      [req(big), "image_too_large"],
      [req(payload({ image: { type: "image/gif", data: b64(png) } })), "image_invalid"],
      [req(payload({ image: { type: "image/png", data: "not base64!" } })), "image_invalid"],
      [
        req(payload({ image: { type: "image/png", data: b64(png.subarray(0, 20)) } })),
        "image_invalid",
      ],
      [
        req(payload({ image: { type: "image/png", data: b64(pngOf(2049, 1)) } })),
        "image_too_large",
      ],
    ];
    for (const [r, code] of cases) {
      const res = await post(r);
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: { code } });
    }
    expect(getPool).not.toHaveBeenCalled();
    expect(suggestNewRoom).not.toHaveBeenCalled();
  });

  it("503 without a pool", async () => {
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null as never);
    expect((await post(req(payload()))).status).toBe(503);
    expect(suggestNewRoom).not.toHaveBeenCalled();
  });

  it("the service gets the stripped bytes, size and the sha256 of exactly those bytes", async () => {
    fakeAuth();
    vi.mocked(suggestNewRoom).mockResolvedValue({ ok: true, value });
    const jpg = jpegOf(16, 12, { app0: true, exif: "GPS 10.8N", com: "camera" });
    const r = await post(req(payload({ image: { type: "image/jpeg", data: b64(jpg) } })));
    expect(r.status).toBe(200);
    const [, scope, actor, input] = vi.mocked(suggestNewRoom).mock.calls[0]!;
    expect(actor).toEqual({ sub: "s1" });
    expect(scope).toMatchObject({ orgId: "o1" });
    expect(input.prompt).toBe("Phòng họp");
    expect(input.image).toMatchObject({ mediaType: "image/jpeg", width: 16, height: 12 });
    expect(Buffer.from(input.image.bytes).includes(Buffer.from("GPS 10.8N"))).toBe(false);
    expect(input.image.sha256).toHaveLength(32);
    expect(input.image.sha256.equals(createHash("sha256").update(input.image.bytes).digest())).toBe(
      true,
    );
  });

  it("200 body with no-store; 429 sets Retry-After; 409; prompt_invalid body; failure codes", async () => {
    fakeAuth();
    const svc = vi.mocked(suggestNewRoom);
    svc.mockResolvedValueOnce({ ok: true, value });
    const ok = await post(req(payload()));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("no-store");
    expect(await ok.json()).toEqual(value);

    svc.mockResolvedValueOnce({ ok: false, status: 429, code: "ai_rate_limited", retryAfterS: 17 });
    const lim = await post(req(payload()));
    expect(lim.status).toBe(429);
    expect(lim.headers.get("retry-after")).toBe("17");

    svc.mockResolvedValueOnce({ ok: false, status: 409, code: "ai_not_configured" });
    const nc = await post(req(payload()));
    expect(nc.status).toBe(409);
    expect(await nc.json()).toEqual({ error: { code: "ai_not_configured" } });

    svc.mockResolvedValueOnce({
      ok: false,
      status: 422,
      code: "ai_prompt_invalid",
      reason: "poem",
      runId: RUN,
    });
    const pi = await post(req(payload()));
    expect(pi.status).toBe(422);
    expect(await pi.json()).toEqual({
      error: { code: "ai_prompt_invalid", reason: "poem", runId: RUN },
    });

    for (const code of AI_FAILURE_CODES) {
      svc.mockResolvedValueOnce({ ok: false, status: aiFailureStatus(code), code });
      const r = await post(req(payload()));
      expect(r.status).toBe(aiFailureStatus(code));
      expect(await r.json()).toEqual({ error: { code } });
    }
  });
});
