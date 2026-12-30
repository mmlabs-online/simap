import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getPool = vi.fn<() => unknown>(() => ({}));
const startMuteVote = vi.fn();
const agreeMuteVote = vi.fn();
const declineMuteVote = vi.fn();
vi.mock("@/server/db/pool", () => ({ getPool: () => getPool() }));
vi.mock("@/server/chat/mute-vote", () => ({
  startMuteVote: (...a: unknown[]) => startMuteVote(...a),
  agreeMuteVote: (...a: unknown[]) => agreeMuteVote(...a),
  declineMuteVote: (...a: unknown[]) => declineMuteVote(...a),
}));

const { POST: start } = await import("./route");
const { POST: agree } = await import("./[voteId]/agree/route");
const { POST: decline } = await import("./[voteId]/decline/route");

const ISSUER = "https://api.mmlabs.online";
const ID = "5b0c9a4e-1f3d-4c6a-9d2e-7a8b1c2d3e4f";
const VOTE = "7c1f4b2a-3d5e-4f60-8a7b-9c0d1e2f3a4b";
const STATE = { votes: [], muted: [], mine: null };

beforeEach(() => {
  getPool.mockImplementation(() => ({}));
  startMuteVote.mockReset();
  agreeMuteVote.mockReset();
  declineMuteVote.mockReset();
  globalThis.__simapMuteVoteLimiter = undefined;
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
});
afterEach(() => {
  vi.unstubAllEnvs();
  globalThis.__simapAuth = undefined;
});

const request = (body?: string) =>
  new Request("http://x/api", {
    method: "POST",
    body,
    headers: { "content-type": "application/json", authorization: "Bearer t" },
  });
const postStart = (body: unknown, id = ID) =>
  start(request(typeof body === "string" ? body : JSON.stringify(body)), {
    params: Promise.resolve({ id }),
  });
const postAgree = (voteId = VOTE, id = ID) =>
  agree(request(), { params: Promise.resolve({ id, voteId }) });
const postDecline = (voteId = VOTE, id = ID) =>
  decline(request(), { params: Promise.resolve({ id, voteId }) });

describe("mute vote routes", () => {
  it("are guarded: 401 without a token, service not called", async () => {
    globalThis.__simapAuth = undefined;
    expect((await postStart({ messageId: "7" })).status).toBe(401);
    expect((await postAgree()).status).toBe(401);
    expect((await postDecline()).status).toBe(401);
    expect(startMuteVote).not.toHaveBeenCalled();
    expect(agreeMuteVote).not.toHaveBeenCalled();
    expect(declineMuteVote).not.toHaveBeenCalled();
  });

  it("400 bad body, 404 bad ids, 503 without a pool", async () => {
    for (const b of ["{nope", {}, { messageId: 7 }, { messageId: "7", x: 1 }]) {
      expect((await postStart(b)).status).toBe(400);
    }
    expect((await postStart({ messageId: "7" }, "nope")).status).toBe(404);
    expect((await postAgree("nope")).status).toBe(404);
    expect((await postAgree(VOTE, "nope")).status).toBe(404);
    expect((await postDecline("nope")).status).toBe(404);
    expect((await postDecline(VOTE, "nope")).status).toBe(404);
    getPool.mockImplementation(() => null);
    expect((await postStart({ messageId: "7" })).status).toBe(503);
    expect((await postAgree()).status).toBe(503);
    expect((await postDecline()).status).toBe(503);
    expect(startMuteVote).not.toHaveBeenCalled();
    expect(agreeMuteVote).not.toHaveBeenCalled();
    expect(declineMuteVote).not.toHaveBeenCalled();
  });

  it("200 {mute}, no-store, service called with the verified caller", async () => {
    startMuteVote.mockResolvedValue({ ok: true, value: STATE });
    agreeMuteVote.mockResolvedValue({ ok: true, value: STATE });
    declineMuteVote.mockResolvedValue({ ok: true, value: STATE });
    for (const res of [
      await postStart({ messageId: "7" }),
      await postAgree(),
      await postDecline(),
    ]) {
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({ mute: STATE });
    }
    expect(startMuteVote.mock.calls[0]!.slice(2)).toEqual(["s1", "member", "user", ID, "7"]);
    expect(agreeMuteVote.mock.calls[0]!.slice(2)).toEqual(["s1", "member", "user", ID, VOTE]);
    expect(declineMuteVote.mock.calls[0]!.slice(2)).toEqual(["s1", "member", "user", ID, VOTE]);
  });

  it("maps the service's refusals, never 401/403", async () => {
    for (const [status, code] of [
      [404, "not_found"],
      [422, "not_allowed"],
      [422, "room_disabled"],
      [422, "chat_muted"],
      [409, "already_muted"],
      [409, "mute_vote_recent"],
      [409, "mute_vote_closed"],
    ] as const) {
      startMuteVote.mockResolvedValue({ ok: false, status, code });
      agreeMuteVote.mockResolvedValue({ ok: false, status, code });
      declineMuteVote.mockResolvedValue({ ok: false, status, code });
      for (const res of [
        await postStart({ messageId: "7" }),
        await postAgree(),
        await postDecline(),
      ]) {
        expect(res.status).toBe(status);
        expect(await res.json()).toEqual({ error: { code } });
      }
    }
  });

  it("30 requests a minute per member, shared by all three: then 429 with Retry-After, service not called", async () => {
    startMuteVote.mockResolvedValue({ ok: true, value: STATE });
    agreeMuteVote.mockResolvedValue({ ok: true, value: STATE });
    declineMuteVote.mockResolvedValue({ ok: true, value: STATE });
    const all = [() => postStart({ messageId: "7" }), () => postAgree(), () => postDecline()];
    vi.useFakeTimers();
    try {
      for (let i = 0; i < 10; i++) {
        for (const post of all) expect((await post()).status).toBe(200);
      }
      for (const post of all) {
        const res = await post();
        expect(res.status).toBe(429);
        expect(res.headers.get("retry-after")).toBe("60");
        expect(await res.json()).toEqual({ error: { code: "too_many_mute_requests" } });
      }
      expect(startMuteVote).toHaveBeenCalledTimes(10);
      expect(agreeMuteVote).toHaveBeenCalledTimes(10);
      expect(declineMuteVote).toHaveBeenCalledTimes(10);
      // The security check of chat posts keeps its own budget.
      expect(globalThis.__simapChatCheckLimiter).toBeUndefined();
      vi.advanceTimersByTime(60_000);
      expect((await postDecline()).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });
});
