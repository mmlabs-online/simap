import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const sendEmote = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/emotes/emotes", () => ({
  sendEmote: (...a: unknown[]) => sendEmote(...a),
}));

const { POST } = await import("./route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";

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
    },
  };
};

const post = (id: string, body: unknown, raw = false) =>
  POST(
    new Request(`http://x/api/rooms/${id}/emote`, {
      method: "POST",
      headers: { authorization: "Bearer t", "content-type": "application/json" },
      body: raw ? (body as string) : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );

const OK = { ok: true, value: { memberId: "m1", emote: "wave", seq: 1, remainingMs: 5000 } };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  getPool.mockImplementation(() => ({}));
  sendEmote.mockReset();
  sendEmote.mockResolvedValue(OK);
  globalThis.__simapEmotes = undefined;
  fakeAuth();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
  globalThis.__simapEmotes = undefined;
});

describe("POST /api/rooms/[id]/emote", () => {
  it("non-uuid id is 404; malformed JSON and extra keys are 400; no service call", async () => {
    expect((await post("nope", { emote: "wave" })).status).toBe(404);
    expect((await post(ID, "{", true)).status).toBe(400);
    expect((await post(ID, { emote: "wave", memberId: "m" })).status).toBe(400);
    expect(sendEmote).not.toHaveBeenCalled();
  });

  it("unknown emote is 422 invalid_emote without a service call and without using the rate budget", async () => {
    const r = await post(ID, { emote: "party" });
    expect(r.status).toBe(422);
    expect((await r.json()).error.code).toBe("invalid_emote");
    expect(sendEmote).not.toHaveBeenCalled();
    expect((await post(ID, { emote: "wave" })).status).toBe(200);
  });

  it("200 no-store; the service gets the token org, sub, access, tier, id and emote", async () => {
    const r = await post(ID, { emote: "heart" });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual(OK.value);
    const a = sendEmote.mock.calls[0]!;
    expect(a[1]).toEqual(expect.objectContaining({ orgId: "o1" }));
    expect(a.slice(2, 7)).toEqual(["s1", "member", "user", ID, "heart"]);
  });

  it("maps service refusals to 404/409/422, never 401/403", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [409, "not_checked_in"],
      [422, "not_checked_in_here"],
    ] as const) {
      globalThis.__simapEmotes = undefined;
      sendEmote.mockResolvedValueOnce({ ok: false, status, code });
      const r = await post(ID, { emote: "wave" });
      expect(r.status).toBe(status);
      expect((await r.json()).error.code).toBe(code);
    }
  });

  it("a second emote within 2 s is 429 too_many_emotes with Retry-After; the service is not called", async () => {
    expect((await post(ID, { emote: "wave" })).status).toBe(200);
    const r = await post(ID, { emote: "wave" });
    expect(r.status).toBe(429);
    expect((await r.json()).error.code).toBe("too_many_emotes");
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(sendEmote).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect((await post(ID, { emote: "wave" })).status).toBe(200);
  });

  it("503 without a pool", async () => {
    getPool.mockImplementation(() => null);
    expect((await post(ID, { emote: "wave" })).status).toBe(503);
  });
});
