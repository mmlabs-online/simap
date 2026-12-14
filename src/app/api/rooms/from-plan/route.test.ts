import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ROOM_FROM_PLAN_BODY_MAX } from "@/lib/validate/room-from-plan";
import { getPool } from "@/server/db/pool";
import { WITH_AUTH_MARK } from "@/server/http/with-auth";
import { createRoomFromPlan } from "@/server/rooms/from-plan";
import { pngOf } from "@/test/photo-fixtures";
import { POST } from "./route";

vi.mock("@/server/db/pool", () => ({ getPool: vi.fn() }));
vi.mock("@/server/rooms/from-plan", () => ({ createRoomFromPlan: vi.fn() }));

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
  runId: RUN,
  roomId: ROOM,
  code: "c1",
  name: "Room",
  w: 8,
  h: 6,
  image: { type: "image/png", data: b64(png) },
  ...over,
});
const req = (body: unknown, type = "application/json", headers: HeadersInit = {}) =>
  new Request("http://x/api/rooms/from-plan", {
    method: "POST",
    headers: { authorization: "Bearer t", "content-type": type, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const post = (r: Request) => POST(r, { params: Promise.resolve({}) } as never);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  globalThis.__simapAuth = undefined;
});

const value = { room: { id: ROOM }, grid: { w: 8, h: 6 }, planImage: { version: 1 } };

describe("POST /api/rooms/from-plan", () => {
  it("goes through withAuth; a Manager gets 403 and nothing runs", async () => {
    expect((POST as unknown as Record<symbol, unknown>)[WITH_AUTH_MARK]).toBe(true);
    fakeAuth(["simap:manager"]);
    const r = await post(req(payload()));
    expect(r.status).toBe(403);
    expect(getPool).not.toHaveBeenCalled();
    expect(createRoomFromPlan).not.toHaveBeenCalled();
  });

  it("bad JSON, wrong content type, bad or extra field -> 400; nothing called", async () => {
    fakeAuth();
    for (const r of [
      await post(req("{")),
      await post(req(payload(), "text/plain")),
      await post(req(payload({ code: "" }))),
      await post(req(payload({ w: 2 }))),
      await post(req(payload({ extra: 1 }))),
    ]) {
      expect(r.status).toBe(400);
      expect((await r.json()).error.code).toBe("invalid_request");
    }
    expect(createRoomFromPlan).not.toHaveBeenCalled();
  });

  it("oversize, gif, bad base64, truncated PNG, 2049 px PNG -> 422; nothing called", async () => {
    fakeAuth();
    const big = req(payload(), "application/json", {
      "content-length": String(ROOM_FROM_PLAN_BODY_MAX + 1),
    });
    const cases: [Response, string][] = [
      [await post(big), "image_too_large"],
      [await post(req(payload({ image: { type: "image/gif", data: "AAAA" } }))), "image_invalid"],
      [await post(req(payload({ image: { type: "image/png", data: "@@@@" } }))), "image_invalid"],
      [
        await post(req(payload({ image: { type: "image/png", data: b64(png.slice(0, 30)) } }))),
        "image_invalid",
      ],
      [
        await post(req(payload({ image: { type: "image/png", data: b64(pngOf(2049, 1)) } }))),
        "image_too_large",
      ],
    ];
    for (const [r, code] of cases) {
      expect(r.status).toBe(422);
      expect((await r.json()).error.code).toBe(code);
    }
    expect(getPool).not.toHaveBeenCalled();
    expect(createRoomFromPlan).not.toHaveBeenCalled();
  });

  it("passes the stripped bytes, mime, size and their sha256; 201 on create, 200 on repeat; no-store", async () => {
    fakeAuth();
    vi.mocked(createRoomFromPlan).mockResolvedValueOnce({
      ok: true,
      created: true,
      value,
    } as never);
    const r = await post(req(payload()));
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(value);
    const [, , sub, v, img] = vi.mocked(createRoomFromPlan).mock.calls[0]!;
    expect(sub).toBe("s1");
    expect(v).toMatchObject({
      runId: RUN,
      roomId: ROOM,
      room: { code: "C1", name: "Room" },
      w: 8,
      h: 6,
    });
    expect(img).toMatchObject({ mime: "image/png", width: 40, height: 30 });
    expect(Buffer.isBuffer(img.bytes)).toBe(true);
    expect(img.sha256).toEqual(createHash("sha256").update(img.bytes).digest());
    vi.mocked(createRoomFromPlan).mockResolvedValueOnce({
      ok: true,
      created: false,
      value,
    } as never);
    const again = await post(req(payload()));
    expect(again.status).toBe(200);
    expect(again.headers.get("cache-control")).toBe("no-store");
  });

  it("maps 422 ai_run_invalid, 409 plan_image_changed, 409 room_code_taken", async () => {
    fakeAuth();
    for (const [status, code] of [
      [422, "ai_run_invalid"],
      [409, "plan_image_changed"],
      [409, "room_code_taken"],
    ] as const) {
      vi.mocked(createRoomFromPlan).mockResolvedValueOnce({ ok: false, status, code } as never);
      const r = await post(req(payload()));
      expect(r.status).toBe(status);
      expect(await r.json()).toEqual({ error: { code } });
    }
  });

  it("503 without a pool; no console call on any path", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    fakeAuth();
    vi.mocked(getPool).mockReturnValue(null as never);
    expect((await post(req(payload()))).status).toBe(503);
    vi.mocked(getPool).mockReturnValue({} as never);
    vi.mocked(createRoomFromPlan).mockResolvedValueOnce({
      ok: true,
      created: true,
      value,
    } as never);
    await post(req(payload()));
    await post(req("{"));
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});
